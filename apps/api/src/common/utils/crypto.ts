import crypto from 'node:crypto';

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmacSha256Hex(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function generateApiKey(): { plaintext: string; prefix: string; hash: string } {
  const randomBytes = crypto.randomBytes(24).toString('hex');
  const plaintext = `wagw_live_${randomBytes}`;
  const prefix = `${plaintext.slice(0, 14)}...`;
  const hash = sha256Hex(plaintext);
  return { plaintext, prefix, hash };
}

export function generateWebhookSecret(): { plaintext: string; hash: string } {
  const plaintext = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  return { plaintext, hash: sha256Hex(plaintext) };
}

export function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)]!,
    lower[crypto.randomInt(lower.length)]!,
    digits[crypto.randomInt(digits.length)]!,
    symbols[crypto.randomInt(symbols.length)]!
  ];

  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]!);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  return chars.join('');
}

