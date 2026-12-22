import { ERROR_CODES } from '@wa-gateway/shared';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, code: string = ERROR_CODES.VALIDATION_ERROR, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Normalisasi nomor telepon tujuan sesuai SRS 6.1:
 * 1. Hapus seluruh karakter non-digit (spasi, '-', '+', tanda kurung).
 * 2. Jika diawali '0', ganti '0' dengan kode negara default '62'.
 * 3. Jika diawali '8' tanpa '0' atau '62', tambahkan awalan '62'.
 * 4. Validasi panjang 10-15 digit. Jika tidak valid -> HTTP 400 INVALID_PHONE_NUMBER.
 */
export function normalizePhoneNumber(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }

  if (digits.length < 10 || digits.length > 15) {
    throw new AppError(
      `Nomor telepon tidak valid (${raw}). Panjang nomor harus 10 hingga 15 digit dalam format E.164.`,
      400,
      ERROR_CODES.INVALID_PHONE_NUMBER
    );
  }

  return digits;
}

export function toWhatsAppJid(normalizedPhone: string): string {
  return `${normalizedPhone}@s.whatsapp.net`;
}

