import { Elysia, t } from 'elysia';
import bcrypt from 'bcryptjs';
import { ERROR_CODES, SUPER_ADMIN_ROLE_NAME } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { appConfig } from '../config/app.ts';
import { AppError } from '../common/utils/phone.ts';
import { ok } from '../common/utils/response.ts';
import { checkRateLimit } from '../common/middleware/rate-limit.middleware.ts';
import { authenticateRequest, invalidateUserActiveCache } from '../common/middleware/auth.middleware.ts';

const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 menit (FR-01)

export const authRoutes = new Elysia({ prefix: '/api/v1/auth', tags: ['Auth'] })
  .use(jwtPlugin)
  .post(
    '/login',
    async ({ body, request, server, jwt, set }) => {
      const ip = server?.requestIP(request)?.address ?? request.headers.get('x-forwarded-for') ?? 'unknown';
      const rate = checkRateLimit(`login:${ip}`, 5, 60_000);
      if (!rate.allowed) {
        set.headers['Retry-After'] = String(rate.retryAfterSeconds);
        throw new AppError(
          'Terlalu banyak percobaan login. Silakan coba lagi dalam 1 menit.',
          429,
          ERROR_CODES.RATE_LIMIT_EXCEEDED
        );
      }

      const email = body.email.trim().toLowerCase();
      const user = await prisma.user.findUnique({
        where: { email },
        include: {
          role: {
            include: {
              permissions: {
                include: { permission: true }
              }
            }
          }
        }
      });

      if (!user) {
        throw new AppError('Email atau kata sandi tidak valid.', 401, ERROR_CODES.INVALID_CREDENTIALS);
      }

      if (!user.isActive) {
        throw new AppError(
          'Akun Anda telah dinonaktifkan. Hubungi Administrator Utama.',
          403,
          ERROR_CODES.ACCOUNT_INACTIVE
        );
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        const remainingMin = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
        throw new AppError(
          `Akun terkunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam ${remainingMin} menit.`,
          423,
          ERROR_CODES.ACCOUNT_LOCKED
        );
      }

      const passwordValid = await bcrypt.compare(body.password, user.password);
      if (!passwordValid) {
        const nextAttempts = user.failedAttempts + 1;
        const lockedUntil =
          nextAttempts >= LOCKOUT_MAX_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedAttempts: nextAttempts,
            lockedUntil
          }
        });

        throw new AppError('Email atau kata sandi tidak valid.', 401, ERROR_CODES.INVALID_CREDENTIALS);
      }

      // Reset failedAttempts saat login berhasil
      if (user.failedAttempts > 0 || user.lockedUntil) {
        await prisma.user.update({
          where: { id: user.id },
          data: { failedAttempts: 0, lockedUntil: null }
        });
      }

      const roleName = user.role?.nama ?? null;
      const isSuperAdmin = roleName === SUPER_ADMIN_ROLE_NAME;
      const permissions = user.role?.permissions.map((rp) => rp.permission.kode) ?? [];

      const token = await jwt.sign({
        sub: user.id,
        email: user.email,
        name: user.name,
        roleId: user.roleId,
        roleName,
        isSuperAdmin,
        tokenVersion: user.tokenVersion
      });

      return ok(
        {
          token,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            roleId: user.roleId,
            roleName,
            isSuperAdmin,
            permissions,
            tokenVersion: user.tokenVersion
          }
        },
        'Login berhasil'
      );
    },
    {
      body: t.Object({
        email: t.String({ format: 'email' }),
        password: t.String({ minLength: 1 })
      })
    }
  )
  .post(
    '/google',
    async ({ body, jwt }) => {
      if (!appConfig.googleClientId || !appConfig.googleClientSecret) {
        throw new AppError(
          'Google OAuth 2.0 belum dikonfigurasi pada server.',
          503,
          ERROR_CODES.INTERNAL_ERROR
        );
      }

      // Exchange OAuth authorization code with Google token endpoint
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: body.code,
          client_id: appConfig.googleClientId,
          client_secret: appConfig.googleClientSecret,
          redirect_uri: body.redirectUri ?? appConfig.googleRedirectUri,
          grant_type: 'authorization_code'
        })
      });

      if (!tokenRes.ok) {
        throw new AppError('Gagal memverifikasi kode otorisasi Google.', 401, ERROR_CODES.UNAUTHORIZED);
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        throw new AppError('Token akses Google tidak diterima.', 401, ERROR_CODES.UNAUTHORIZED);
      }

      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });

      if (!userInfoRes.ok) {
        throw new AppError('Gagal mengambil profil pengguna Google.', 401, ERROR_CODES.UNAUTHORIZED);
      }

      const profile = (await userInfoRes.json()) as { email?: string; email_verified?: boolean };
      if (!profile.email || !profile.email_verified) {
        throw new AppError('Email Google belum terverifikasi.', 401, ERROR_CODES.UNAUTHORIZED);
      }

      // FR-02: Hanya izinkan email yang sudah terdaftar dan aktif di tabel users
      const user = await prisma.user.findUnique({
        where: { email: profile.email.toLowerCase() },
        include: {
          role: {
            include: { permissions: { include: { permission: true } } }
          }
        }
      });

      if (!user || !user.isActive) {
        throw new AppError(
          'Email Google Anda belum terdaftar atau tidak aktif di SIGAP.',
          403,
          ERROR_CODES.GOOGLE_EMAIL_NOT_REGISTERED
        );
      }

      const roleName = user.role?.nama ?? null;
      const isSuperAdmin = roleName === SUPER_ADMIN_ROLE_NAME;
      const permissions = user.role?.permissions.map((rp) => rp.permission.kode) ?? [];

      const token = await jwt.sign({
        sub: user.id,
        email: user.email,
        name: user.name,
        roleId: user.roleId,
        roleName,
        isSuperAdmin,
        tokenVersion: user.tokenVersion
      });

      return ok(
        {
          token,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            roleId: user.roleId,
            roleName,
            isSuperAdmin,
            permissions,
            tokenVersion: user.tokenVersion
          }
        },
        'Login Google berhasil'
      );
    },
    {
      body: t.Object({
        code: t.String({ minLength: 1 }),
        redirectUri: t.Optional(t.String())
      })
    }
  )
  .get('/me', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    return ok(authUser, 'Sesi aktif');
  })
  .put(
    '/profile',
    async ({ request, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));

      const updateData: { name: string; password?: string; tokenVersion?: { increment: number } } = {
        name: body.name.trim()
      };

      if (body.newPassword && body.newPassword.trim().length > 0) {
        if (body.newPassword.trim().length < 8) {
          throw new AppError('Kata sandi baru minimal 8 karakter.', 400, ERROR_CODES.VALIDATION_ERROR);
        }
        updateData.password = await bcrypt.hash(body.newPassword.trim(), appConfig.bcryptSaltRounds);
      }

      const updated = await prisma.user.update({
        where: { id: authUser.id },
        data: updateData
      });

      invalidateUserActiveCache(authUser.id);

      return ok(
        {
          id: updated.id,
          email: updated.email,
          name: updated.name
        },
        'Profil berhasil diperbarui'
      );
    },
    {
      body: t.Object({
        name: t.String({ minLength: 2, maxLength: 120 }),
        newPassword: t.Optional(t.String())
      })
    }
  )
  .post('/logout', async () => {
    return ok({ loggedOut: true }, 'Berhasil keluar dari sistem');
  });

