import { describe, expect, test } from 'bun:test';
import { ERROR_CODES } from '@wa-gateway/shared';
import { AppError, normalizePhoneNumber, toWhatsAppJid } from '../src/common/utils/phone.ts';
import { extractTemplateVariables, renderTemplateMessage } from '../src/common/utils/template.ts';
import {
  generateApiKey,
  generateStrongPassword,
  hmacSha256Hex,
  sha256Hex
} from '../src/common/utils/crypto.ts';
import { checkRateLimit, clearRateLimitBuckets } from '../src/common/middleware/rate-limit.middleware.ts';
import { hasPermission } from '../src/common/middleware/auth.middleware.ts';

describe('SRS 6.1 — Normalisasi Nomor Telepon', () => {
  test('mengubah awalan 0 menjadi 62 dan menghapus karakter non-digit', () => {
    expect(normalizePhoneNumber('0812-3456-7890')).toBe('6281234567890');
    expect(normalizePhoneNumber('+62 (812) 3456 7890')).toBe('6281234567890');
    expect(normalizePhoneNumber('81234567890')).toBe('6281234567890');
  });

  test('menghasilkan format JID WhatsApp yang valid', () => {
    expect(toWhatsAppJid('6281234567890')).toBe('6281234567890@s.whatsapp.net');
  });

  test('menolak nomor terlalu pendek atau terlalu panjang dengan INVALID_PHONE_NUMBER', () => {
    expect(() => normalizePhoneNumber('08123')).toThrow(AppError);
    try {
      normalizePhoneNumber('08123');
    } catch (err) {
      expect((err as AppError).statusCode).toBe(400);
      expect((err as AppError).code).toBe(ERROR_CODES.INVALID_PHONE_NUMBER);
    }
  });
});

describe('FR-16 — Template Pesan Dinamis', () => {
  test('mendeteksi daftar variabel {{...}} secara otomatis tanpa duplikat', () => {
    const vars = extractTemplateVariables('Halo {{nama}}, OTP {{kode}} untuk {{nama}}.');
    expect(vars).toEqual(['nama', 'kode']);
  });

  test('merender template dengan objek variables', () => {
    const rendered = renderTemplateMessage('Halo {{nama}}, dokumen {{dokumen}} disetujui.', {
      nama: 'Budi Santoso',
      dokumen: 'DOC-2026-042'
    });
    expect(rendered).toBe('Halo Budi Santoso, dokumen DOC-2026-042 disetujui.');
  });
});

describe('FR-04, FR-13, FR-24 — Kriptografi, API Key, & HMAC Webhook', () => {
  test('generateApiKey menghasilkan prefix wagw_live_ dan hash SHA-256 yang cocok', () => {
    const key = generateApiKey();
    expect(key.plaintext.startsWith('wagw_live_')).toBe(true);
    expect(key.prefix.startsWith('wagw_live_')).toBe(true);
    expect(key.hash).toBe(sha256Hex(key.plaintext));
  });

  test('generateStrongPassword menghasilkan 12 karakter acak', () => {
    const pwd = generateStrongPassword(12);
    expect(pwd.length).toBe(12);
  });

  test('hmacSha256Hex bersifat deterministik', () => {
    const sig1 = hmacSha256Hex('{"event":"message.sent"}', 'whsec_test');
    const sig2 = hmacSha256Hex('{"event":"message.sent"}', 'whsec_test');
    expect(sig1).toBe(sig2);
    expect(sig1.length).toBe(64);
  });
});

describe('FR-01 & SRS 6.5 — Rate Limiter & Dynamic RBAC', () => {
  test('memblokir permintaan setelah melebihi batas per menit', () => {
    clearRateLimitBuckets();
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit('login:127.0.0.1', 5, 60_000).allowed).toBe(true);
    }
    const sixth = checkRateLimit('login:127.0.0.1', 5, 60_000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterSeconds).toBeGreaterThan(0);
  });

  test('hasPermission mendukung Super Admin Bypass dan permission granular', () => {
    const superAdmin = {
      id: '1',
      email: 'admin@wagateway.local',
      name: 'Admin',
      roleId: 1,
      roleName: 'Administrator Utama',
      isSuperAdmin: true,
      permissions: [],
      tokenVersion: 1
    };
    const auditor = {
      id: '2',
      email: 'auditor@wagateway.local',
      name: 'Auditor',
      roleId: 2,
      roleName: 'Auditor Notifikasi',
      isSuperAdmin: false,
      permissions: ['dashboard:view', 'notifikasi:view'],
      tokenVersion: 1
    };

    expect(hasPermission(superAdmin, 'device:engine-update')).toBe(true);
    expect(hasPermission(auditor, 'notifikasi:view')).toBe(true);
    expect(hasPermission(auditor, 'device:manage')).toBe(false);
  });
});

