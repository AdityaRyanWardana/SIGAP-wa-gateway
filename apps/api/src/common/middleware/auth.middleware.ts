import { ERROR_CODES, SUPER_ADMIN_ROLE_NAME, type AuthUser } from '@wa-gateway/shared';
import { prisma } from '../../plugins/database.ts';
import { AppError } from '../utils/phone.ts';

interface CachedUserEntry {
  user: AuthUser;
  isActive: boolean;
  expiresAt: number;
}

const USER_CACHE_TTL_MS = 30_000; // 30 detik (SRS 3.5)
const userActiveCache = new Map<string, CachedUserEntry>();

export function invalidateUserActiveCache(userId?: string) {
  if (userId) {
    userActiveCache.delete(userId);
  } else {
    userActiveCache.clear();
  }
}

export function invalidateUsersCache(userIds: string[]) {
  for (const id of userIds) {
    userActiveCache.delete(id);
  }
}

export async function resolveAuthUser(userId: string, tokenVersion: number): Promise<AuthUser> {
  const now = Date.now();
  const cached = userActiveCache.get(userId);

  if (cached && cached.expiresAt > now) {
    if (!cached.isActive || cached.user.tokenVersion !== tokenVersion) {
      throw new AppError(
        'Sesi Anda telah berakhir atau hak akses diperbarui. Silakan login kembali.',
        401,
        ERROR_CODES.SESSION_INVALIDATED
      );
    }
    return cached.user;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: {
        include: {
          permissions: {
            include: {
              permission: true
            }
          }
        }
      }
    }
  });

  if (!dbUser || !dbUser.isActive) {
    userActiveCache.delete(userId);
    throw new AppError('Akun tidak ditemukan atau dinonaktifkan.', 401, ERROR_CODES.ACCOUNT_INACTIVE);
  }

  if (dbUser.tokenVersion !== tokenVersion) {
    throw new AppError(
      'Sesi Anda telah tidak berlaku karena perubahan hak akses atau kata sandi.',
      401,
      ERROR_CODES.SESSION_INVALIDATED
    );
  }

  const roleName = dbUser.role?.nama ?? null;
  const isSuperAdmin = roleName === SUPER_ADMIN_ROLE_NAME;
  const permissions = dbUser.role?.permissions.map((rp) => rp.permission.kode) ?? [];

  const authUser: AuthUser = {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    roleId: dbUser.roleId,
    roleName,
    isSuperAdmin,
    permissions,
    tokenVersion: dbUser.tokenVersion
  };

  userActiveCache.set(userId, {
    user: authUser,
    isActive: dbUser.isActive,
    expiresAt: now + USER_CACHE_TTL_MS
  });

  return authUser;
}

export function hasPermission(user: AuthUser, permissionCode: string): boolean {
  if (user.isSuperAdmin) return true;
  return user.permissions.includes(permissionCode);
}

export function assertPermission(user: AuthUser, permissionCode: string): void {
  if (!hasPermission(user, permissionCode)) {
    throw new AppError(
      `Anda tidak memiliki izin (${permissionCode}) untuk mengakses fitur ini.`,
      403,
      ERROR_CODES.FORBIDDEN
    );
  }
}

export function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)sigap_token=([^;]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  return null;
}

export async function authenticateRequest(
  request: Request,
  verifyJwt: (token: string) => Promise<Record<string, unknown> | false>
): Promise<AuthUser> {
  const token = extractBearerToken(request);
  if (!token) {
    throw new AppError('Token autentikasi diperlukan.', 401, ERROR_CODES.UNAUTHORIZED);
  }

  const payload = await verifyJwt(token);
  if (!payload || typeof payload.sub !== 'string' || typeof payload.tokenVersion !== 'number') {
    throw new AppError('Token autentikasi tidak valid atau kedaluwarsa.', 401, ERROR_CODES.UNAUTHORIZED);
  }

  return resolveAuthUser(payload.sub, payload.tokenVersion);
}

