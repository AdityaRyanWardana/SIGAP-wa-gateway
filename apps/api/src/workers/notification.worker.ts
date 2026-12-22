import { prisma } from '../plugins/database.ts';
import { waEngine } from '../plugins/wa-engine.plugin.ts';
import { waConfig } from '../config/wa.config.ts';
import { logger } from '../config/logger.ts';
import { toWhatsAppJid } from '../common/utils/phone.ts';
import { dispatchWebhookEvent } from './webhook.worker.ts';

interface DeviceRateWindow {
  timestamps: number[];
  processing: boolean;
}

class NotificationQueueWorker {
  private timer: ReturnType<typeof setInterval> | null = null;
  private paused = false;
  private engineUpdating = false;
  private pausedBy: string | null = null;
  private pausedAt: string | null = null;
  private lastTickAt: number | null = null;
  private lastTickDurationMs: number | null = null;
  private deviceWindows = new Map<string, DeviceRateWindow>();
  private lastSentAtByDevice = new Map<string, number>();
  private lastErrorByDevice = new Map<string, string>();

  public isRunning(): boolean {
    return this.timer !== null && !this.paused;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public async setPaused(paused: boolean, by: string | null = null) {
    this.paused = paused;
    this.pausedBy = paused ? by : null;
    this.pausedAt = paused ? new Date().toISOString() : null;
    logger.info({ paused, by: this.pausedBy }, 'Status NotificationQueueWorker diperbarui');
    try {
      await prisma.systemSetting.upsert({
        where: { key: 'worker.paused' },
        update: {
          value: { paused: this.paused, by: this.pausedBy, at: this.pausedAt }
        },
        create: {
          key: 'worker.paused',
          value: { paused: this.paused, by: this.pausedBy, at: this.pausedAt }
        }
      });
    } catch (err) {
      logger.warn({ err }, 'Gagal menyimpan status jeda worker ke system_settings');
    }
  }

  private async loadPersistedPauseState(): Promise<void> {
    try {
      const setting = await prisma.systemSetting.findUnique({ where: { key: 'worker.paused' } });
      if (setting && typeof setting.value === 'object' && setting.value !== null) {
        const val = setting.value as { paused?: boolean; by?: string | null; at?: string | null };
        this.paused = Boolean(val.paused);
        this.pausedBy = val.paused ? (val.by ?? null) : null;
        this.pausedAt = val.paused ? (val.at ?? null) : null;
        if (this.paused) {
          logger.info({ pausedBy: this.pausedBy, pausedAt: this.pausedAt }, 'Status jeda worker dipulihkan dari database');
        }
      }
    } catch (err) {
      logger.warn({ err }, 'Gagal memuat status jeda worker dari system_settings');
    }
  }

  public getMetrics() {
    return {
      running: this.timer !== null,
      paused: this.paused,
      pausedBy: this.pausedBy,
      pausedAt: this.pausedAt,
      lastTickAt: this.lastTickAt ? new Date(this.lastTickAt).toISOString() : null,
      lastTickDurationMs: this.lastTickDurationMs,
      inFlight: [...this.deviceWindows.values()].filter((w) => w.processing).length,
      perDevice: (deviceId: string) => {
        const w = this.deviceWindows.get(deviceId);
        const now = Date.now();
        const lastSent = this.lastSentAtByDevice.get(deviceId);
        return {
          processing: w?.processing ?? false,
          sentLastMinute: w ? w.timestamps.filter((t) => now - t < 60_000).length : 0,
          lastSentAt: lastSent ? new Date(lastSent).toISOString() : null,
          lastError: this.lastErrorByDevice.get(deviceId) ?? null
        };
      }
    };
  }

  /**
   * NFR-04: Startup recovery — kembalikan pesan yang tersangkut di status processing ke queued.
   */
  public async recoverStuckMessages(): Promise<number> {
    try {
      const result = await prisma.notificationMessage.updateMany({
        where: { status: 'processing' },
        data: { status: 'queued' }
      });
      if (result.count > 0) {
        logger.warn({ recovered: result.count }, 'Startup recovery: mengembalikan pesan processing ke queued');
      }
      return result.count;
    } catch (err) {
      logger.warn({ err }, 'Startup recovery dilewati (database belum tersedia)');
      return 0;
    }
  }

  public start(pollIntervalMs = 2000) {
    if (this.timer) return;
    waEngine.on('engine:updating', (updating: boolean) => {
      this.engineUpdating = updating;
    });
    void this.loadPersistedPauseState();
    void this.recoverStuckMessages();
    this.timer = setInterval(() => {
      if (!this.paused && !this.engineUpdating) {
        void this.tick();
      }
    }, pollIntervalMs);
    logger.info({ pollIntervalMs }, 'NotificationQueueWorker dimulai');
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick() {
    const started = Date.now();
    try {
      const connectedDevices = await prisma.waDevice.findMany({
        where: { isActive: true, status: 'connected' }
      });

      for (const device of connectedDevices) {
        const win = this.getDeviceWindow(device.id);
        if (win.processing) continue; // Sekuensial per WaDevice (SRS 6.3)

        // Cek batas maxPerMinute
        const now = Date.now();
        win.timestamps = win.timestamps.filter((t) => now - t < 60_000);
        if (win.timestamps.length >= device.maxPerMinute) {
          continue;
        }

        // Ambil 1 pesan berikutnya: prioritas 'high' didahulukan, lalu FIFO (createdAt asc)
        const nextMsg = await prisma.notificationMessage.findFirst({
          where: {
            deviceId: device.id,
            status: 'queued',
            AND: [
              { OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date() } }] },
              { OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }] }
            ]
          },
          orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }]
          // Note: 'high' < 'normal' alphabetically, so asc puts 'high' first!
        });

        if (!nextMsg) continue;

        win.processing = true;
        void this.processMessage(device, nextMsg.id, win);
      }
    } catch (err) {
      logger.debug({ err }, 'Queue worker tick dilewati');
    } finally {
      this.lastTickAt = Date.now();
      this.lastTickDurationMs = this.lastTickAt - started;
    }
  }

  private getDeviceWindow(deviceId: string): DeviceRateWindow {
    let win = this.deviceWindows.get(deviceId);
    if (!win) {
      win = { timestamps: [], processing: false };
      this.deviceWindows.set(deviceId, win);
    }
    return win;
  }

  private async processMessage(
    device: { id: string; delayMinMs: number; delayMaxMs: number },
    messageId: string,
    win: DeviceRateWindow
  ) {
    try {
      // Atomic claim: pastikan status masih queued
      const claimed = await prisma.notificationMessage.updateMany({
        where: { id: messageId, status: 'queued' },
        data: { status: 'processing' }
      });
      if (claimed.count === 0) return;

      const msg = await prisma.notificationMessage.findUnique({ where: { id: messageId } });
      if (!msg) return;

      const sock = waEngine.getSocket(device.id);
      if (!sock) {
        await this.scheduleRetryOrFail(msg, 'Socket WhatsApp perangkat sedang tidak terhubung', true);
        return;
      }

      let jid = toWhatsAppJid(msg.recipientPhone);
      try {
        const waCheck = await sock.onWhatsApp(msg.recipientPhone);
        const first = waCheck?.[0];
        if (first && !first.exists) {
          await this.scheduleRetryOrFail(msg, `Nomor ${msg.recipientPhone} tidak terdaftar di WhatsApp`, false);
          return;
        }
        if (first?.jid) {
          jid = first.jid;
        }
      } catch (checkErr) {
        logger.warn({ err: checkErr, phone: msg.recipientPhone }, 'onWhatsApp lookup dilewati, lanjut kirim ke JID default');
      }

      let sentResult;
      if (msg.messageType === 'image' && msg.mediaUrl) {
        const mediaBuffer = await this.resolveMediaPayload(msg.mediaUrl);
        sentResult = await sock.sendMessage(jid, {
          image: mediaBuffer,
          caption: msg.content
        });
      } else if (msg.messageType === 'document' && msg.mediaUrl) {
        const mediaBuffer = await this.resolveMediaPayload(msg.mediaUrl);
        sentResult = await sock.sendMessage(jid, {
          document: mediaBuffer,
          fileName: msg.mediaFilename ?? 'dokumen',
          mimetype: 'application/octet-stream',
          caption: msg.content
        });
      } else {
        sentResult = await sock.sendMessage(jid, { text: msg.content });
      }

      const waMessageId = sentResult?.key?.id ?? null;
      const sentAt = new Date();

      await prisma.notificationMessage.update({
        where: { id: msg.id },
        data: {
          status: 'sent',
          sentAt,
          waMessageId,
          lastError: null
        }
      });

      await prisma.messageLog.create({
        data: {
          messageId: msg.id,
          status: 'sent',
          detail: `Terkirim melalui WhatsApp (waMessageId: ${waMessageId ?? '-'})`
        }
      });

      win.timestamps.push(Date.now());
      this.lastSentAtByDevice.set(device.id, Date.now());
      this.lastErrorByDevice.delete(device.id);

      void dispatchWebhookEvent(
        'message.sent',
        {
          messageId: msg.id,
          status: 'sent',
          recipientPhone: msg.recipientPhone,
          waMessageId,
          externalRefId: msg.externalRefId,
          sentAt: sentAt.toISOString()
        },
        msg.apiClientId,
        msg.id
      );

      // Anti-ban random jitter (SRS 6.3)
      const min = Math.max(500, device.delayMinMs);
      const max = Math.max(min, device.delayMaxMs);
      const jitterMs = min + Math.floor(Math.random() * (max - min + 1));
      await new Promise((resolve) => setTimeout(resolve, jitterMs));
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Gagal mengirim pesan WhatsApp';
      logger.error({ err, messageId, recipientPhone: (await prisma.notificationMessage.findUnique({ where: { id: messageId }, select: { recipientPhone: true } }))?.recipientPhone }, 'Gagal mengirim pesan via Baileys');
      const isPermanent = /not registered|tidak terdaftar|invalid jid|bad media|unsupported/i.test(errorMsg);
      const msg = await prisma.notificationMessage.findUnique({ where: { id: messageId } });
      if (msg) {
        await this.scheduleRetryOrFail(msg, errorMsg, !isPermanent);
      }
    } finally {
      win.processing = false;
    }
  }

  private async resolveMediaPayload(mediaUrl: string): Promise<Buffer | { url: string }> {
    if (mediaUrl.startsWith('data:')) {
      const base64Part = mediaUrl.split(',')[1] ?? '';
      return Buffer.from(base64Part, 'base64');
    }
    return { url: mediaUrl };
  }

  /**
   * SRS 6.4: Auto-Retry & Exponential Backoff (+30s, +2m, +5m)
   */
  private async scheduleRetryOrFail(
    msg: { id: string; deviceId: string; retryCount: number; maxRetries: number; apiClientId: string | null; recipientPhone: string; externalRefId: string | null },
    errorMsg: string,
    transient: boolean
  ) {
    this.lastErrorByDevice.set(msg.deviceId, errorMsg);
    const nextCount = msg.retryCount + 1;
    if (transient && nextCount <= msg.maxRetries) {
      const backoffMs =
        waConfig.retryBackoffMs[Math.min(nextCount - 1, waConfig.retryBackoffMs.length - 1)] ?? 300_000;
      const nextRetryAt = new Date(Date.now() + backoffMs);

      await prisma.notificationMessage.update({
        where: { id: msg.id },
        data: {
          status: 'queued',
          retryCount: nextCount,
          nextRetryAt,
          lastError: errorMsg
        }
      });

      await prisma.messageLog.create({
        data: {
          messageId: msg.id,
          status: 'queued',
          detail: `Percobaan ke-${nextCount} gagal (${errorMsg}). Dijadwalkan ulang pada ${nextRetryAt.toISOString()}`
        }
      });
    } else {
      await prisma.notificationMessage.update({
        where: { id: msg.id },
        data: {
          status: 'failed',
          retryCount: nextCount,
          lastError: errorMsg
        }
      });

      await prisma.messageLog.create({
        data: {
          messageId: msg.id,
          status: 'failed',
          detail: `Pengiriman gagal permanen: ${errorMsg}`
        }
      });

      void dispatchWebhookEvent(
        'message.failed',
        {
          messageId: msg.id,
          status: 'failed',
          recipientPhone: msg.recipientPhone,
          externalRefId: msg.externalRefId,
          error: errorMsg
        },
        msg.apiClientId,
        msg.id
      );
    }
  }
}

export const notificationWorker = new NotificationQueueWorker();

