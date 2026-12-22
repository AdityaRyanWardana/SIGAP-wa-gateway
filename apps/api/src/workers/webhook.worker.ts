import type { WebhookEvent } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { hmacSha256Hex } from '../common/utils/crypto.ts';
import { logger } from '../config/logger.ts';

/**
 * Mengirim callback webhook dengan header tanda tangan HMAC-SHA256 (FR-24)
 * dan mencatat hasilnya pada WebhookDeliveryLog.
 */
export async function dispatchWebhookEvent(
  event: WebhookEvent,
  data: Record<string, unknown>,
  apiClientId?: string | null,
  messageId?: string | null
): Promise<void> {
  try {
    const configs = await prisma.webhookConfig.findMany({
      where: {
        isActive: true,
        ...(apiClientId ? { apiClientId } : {})
      }
    });

    for (const config of configs) {
      const subscribedEvents = Array.isArray(config.events) ? (config.events as string[]) : [];
      if (!subscribedEvents.includes(event)) continue;

      const payloadObj = {
        event,
        timestamp: new Date().toISOString(),
        data
      };
      const payloadStr = JSON.stringify(payloadObj);
      const signature = `sha256=${hmacSha256Hex(payloadStr, config.signingSecret)}`;

      let httpStatus: number | null = null;
      let responseBody: string | null = null;
      let deliveredAt: Date | null = null;

      try {
        const res = await fetch(config.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Signature': signature,
            'X-Webhook-Event': event,
            'User-Agent': 'SIGAP-WA-Gateway/1.2'
          },
          body: payloadStr,
          signal: AbortSignal.timeout(10_000)
        });

        httpStatus = res.status;
        responseBody = (await res.text()).slice(0, 1000);
        if (res.ok) {
          deliveredAt = new Date();
        }
      } catch (err) {
        responseBody = err instanceof Error ? err.message : 'Network error';
        logger.warn({ err, url: config.url, event }, 'Pengiriman webhook gagal');
      }

      await prisma.webhookDeliveryLog.create({
        data: {
          webhookConfigId: config.id,
          messageId: messageId ?? null,
          event,
          payload: payloadObj as object,
          httpStatus,
          responseBody,
          attempt: 1,
          deliveredAt
        }
      });
    }
  } catch (err) {
    logger.error({ err, event }, 'Gagal memproses dispatchWebhookEvent');
  }
}

