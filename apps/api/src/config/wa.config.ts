import path from 'node:path';

export const waConfig = {
  sessionDir: process.env.WA_SESSION_DIR ?? path.resolve(process.cwd(), 'storage/wa-sessions'),
  defaultDelayMinMs: Number(process.env.WA_DEFAULT_DELAY_MIN_MS ?? 2000),
  defaultDelayMaxMs: Number(process.env.WA_DEFAULT_DELAY_MAX_MS ?? 5000),
  maxRetries: Number(process.env.WA_MAX_RETRIES ?? 3),
  maxMediaSizeMb: Number(process.env.WA_MAX_MEDIA_SIZE_MB ?? 10),
  maxBulkRecipients: 100,
  retryBackoffMs: [30_000, 120_000, 300_000] as const // +30s, +2m, +5m (SRS 6.4)
};

