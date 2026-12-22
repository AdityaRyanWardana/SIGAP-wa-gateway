import { ERROR_CODES } from '@wa-gateway/shared';
import { prisma } from '../../plugins/database.ts';
import { sha256Hex } from '../utils/crypto.ts';
import { AppError } from '../utils/phone.ts';
import { checkRateLimit } from './rate-limit.middleware.ts';

export interface AuthenticatedApiClient {
  id: string;
  nama: string;
  defaultDeviceId: string | null;
  rateLimitPerMinute: number;
}

export async function authenticateApiKey(
  request: Request,
  clientIp: string | null
): Promise<{ client: AuthenticatedApiClient; retryAfter?: number }> {
  const rawKey = request.headers.get('x-api-key')?.trim();
  if (!rawKey) {
    throw new AppError('Header X-API-Key wajib disertakan.', 401, ERROR_CODES.INVALID_API_KEY);
  }

  const keyHash = sha256Hex(rawKey);
  const client = await prisma.apiClient.findFirst({
    where: {
      apiKeyHash: keyHash,
      isActive: true
    }
  });

  if (!client) {
    throw new AppError('API Key tidak valid atau klien telah dinonaktifkan.', 401, ERROR_CODES.INVALID_API_KEY);
  }

  // Validasi whitelist IP jika allowedIps diisi (SRS 6.5)
  if (client.allowedIps && client.allowedIps.trim().length > 0) {
    const allowedList = client.allowedIps
      .split(/[\s,]+/)
      .map((ip) => ip.trim())
      .filter(Boolean);

    const normalizedIp = (clientIp ?? '').replace(/^::ffff:/, '');
    if (allowedList.length > 0 && !allowedList.includes(normalizedIp) && !allowedList.includes('*')) {
      throw new AppError(
        `Alamat IP (${normalizedIp || 'unknown'}) tidak diizinkan untuk API Key ini.`,
        403,
        ERROR_CODES.IP_NOT_ALLOWED
      );
    }
  }

  // Rate limit per menit milik klien (SRS 6.5)
  const limit = checkRateLimit(`api-client:${client.id}`, client.rateLimitPerMinute, 60_000);
  if (!limit.allowed) {
    throw new AppError(
      `Batas rate limit (${client.rateLimitPerMinute} permintaan/menit) terlampaui.`,
      429,
      ERROR_CODES.RATE_LIMIT_EXCEEDED,
      { retryAfter: limit.retryAfterSeconds }
    );
  }

  // Update lastUsedAt secara non-blocking (FR-14)
  prisma.apiClient
    .update({
      where: { id: client.id },
      data: { lastUsedAt: new Date() }
    })
    .catch(() => {});

  return {
    client: {
      id: client.id,
      nama: client.nama,
      defaultDeviceId: client.defaultDeviceId,
      rateLimitPerMinute: client.rateLimitPerMinute
    }
  };
}

