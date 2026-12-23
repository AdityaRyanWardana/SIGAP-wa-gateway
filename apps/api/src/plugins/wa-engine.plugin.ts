import fs from 'node:fs/promises';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WASocket
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import type { BaileysEngineStatus, DeviceStatus } from '@wa-gateway/shared';
import { waConfig } from '../config/wa.config.ts';
import { logger } from '../config/logger.ts';
import { prisma } from './database.ts';
import { dispatchWebhookEvent } from '../workers/webhook.worker.ts';

interface DeviceRuntimeState {
  socket: WASocket | null;
  status: DeviceStatus;
  qrDataUrl: string | null;
  pairingCode: string | null;
  reconnectAttempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  lastDisconnectAt: string | null;
  lastDisconnectReason: string | null;
}

class WaEngineManager extends EventEmitter {
  private sessions = new Map<string, DeviceRuntimeState>();
  private currentBaileysVersion = '6.7.16';
  private latestBaileysVersion = '6.7.16';
  private waWebVersion = '2.3000.10204';
  private cachedWaWebTuple: [number, number, number] | null = null;
  private cachedWaWebFetchedAt = 0;
  private lastCheckedAt = new Date().toISOString();
  private lastCheckError: string | null = null;
  private autoPatchEnabled = true;
  private updating = false;
  private autoPatchTimer: ReturnType<typeof setInterval> | null = null;
  private autoPatchStartupTimer: ReturnType<typeof setTimeout> | null = null;
  private waitForWorkerIdle: ((timeoutMs: number) => Promise<void>) | null = null;
  private readonly apiDir = path.resolve(import.meta.dir, '../..');

  public registerIdleWaiter(fn: (timeoutMs: number) => Promise<void>) {
    this.waitForWorkerIdle = fn;
  }

  constructor() {
    super();
    this.loadInstalledBaileysVersion().catch(() => {});
  }

  private async loadInstalledBaileysVersion() {
    try {
      const pkgPath = require.resolve('@whiskeysockets/baileys/package.json');
      const raw = await fs.readFile(pkgPath, 'utf-8');
      const parsed = JSON.parse(raw) as { version?: string };
      if (parsed.version) {
        this.currentBaileysVersion = parsed.version;
        if (this.compareSemver(parsed.version, this.latestBaileysVersion) > 0) {
          this.latestBaileysVersion = parsed.version;
        }
      }
    } catch {
      // Fallback to default version string
    }
  }

  public getDeviceRuntime(deviceId: string) {
    const state = this.sessions.get(deviceId);
    return {
      status: state?.status ?? null,
      qrCode: state?.qrDataUrl ?? null,
      pairingCode: state?.pairingCode ?? null
    };
  }

  public getSocket(deviceId: string): WASocket | null {
    return this.sessions.get(deviceId)?.socket ?? null;
  }

  public getActiveSessionCount(): number {
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.status === 'connected') count += 1;
    }
    return count;
  }

  public isUpdating(): boolean {
    return this.updating;
  }

  public resetReconnectAttempts(deviceId: string) {
    const state = this.sessions.get(deviceId);
    if (state) {
      state.reconnectAttempts = 0;
    }
  }

  public getRuntimeSnapshot() {
    return Array.from(this.sessions.entries()).map(([deviceId, s]) => ({
      deviceId,
      status: s.status,
      reconnectAttempts: s.reconnectAttempts,
      lastDisconnectAt: s.lastDisconnectAt,
      lastDisconnectReason: s.lastDisconnectReason,
      hasSocket: s.socket !== null
    }));
  }

  public async restoreActiveDevices() {
    try {
      await fs.mkdir(waConfig.sessionDir, { recursive: true });
      const activeDevices = await prisma.waDevice.findMany({
        where: { isActive: true, status: { in: ['connected', 'connecting'] } }
      });

      for (const device of activeDevices) {
        const sessionPath = path.join(waConfig.sessionDir, device.sessionKey);
        try {
          await fs.access(sessionPath);
          logger.info({ deviceId: device.id, sessionKey: device.sessionKey }, 'Memulihkan sesi WA tersimpan');
          void this.connectDevice(device.id);
        } catch {
          await prisma.waDevice.update({
            where: { id: device.id },
            data: { status: 'disconnected' }
          });
        }
      }
    } catch (err) {
      logger.warn({ err }, 'Gagal memulihkan sesi WA saat startup (database mungkin belum siap)');
    }
  }

  public async connectDevice(deviceId: string, pairingPhone?: string): Promise<void> {
    const device = await prisma.waDevice.findUnique({ where: { id: deviceId } });
    if (!device) {
      throw new Error('Perangkat tidak ditemukan');
    }

    const previous = this.sessions.get(deviceId);
    const prevReconnectAttempts = previous?.reconnectAttempts ?? 0;
    const prevLastDisconnectAt = previous?.lastDisconnectAt ?? null;
    const prevLastDisconnectReason = previous?.lastDisconnectReason ?? null;

    // Hentikan sesi lama jika masih ada
    await this.cleanupSocket(deviceId);

    const sessionPath = path.join(waConfig.sessionDir, device.sessionKey);
    await fs.mkdir(sessionPath, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
    let version: [number, number, number] | undefined = this.cachedWaWebTuple ?? undefined;
    const cacheExpired = Date.now() - this.cachedWaWebFetchedAt > 6 * 60 * 60 * 1000;
    if (!version || cacheExpired) {
      try {
        const latest = await fetchLatestBaileysVersion();
        version = latest.version;
        this.cachedWaWebTuple = latest.version;
        this.cachedWaWebFetchedAt = Date.now();
        this.waWebVersion = latest.version.join('.');
      } catch {
        logger.warn('Gagal mengambil versi WA Web terbaru, menggunakan default Baileys');
      }
    }

    const runtime: DeviceRuntimeState = {
      socket: null,
      status: 'connecting',
      qrDataUrl: null,
      pairingCode: null,
      reconnectAttempts: prevReconnectAttempts,
      reconnectTimer: null,
      lastDisconnectAt: prevLastDisconnectAt,
      lastDisconnectReason: prevLastDisconnectReason
    };
    this.sessions.set(deviceId, runtime);

    await this.updateDeviceStatus(deviceId, 'connecting');

    const sock = makeWASocket({
      auth: state,
      version,
      printQRInTerminal: false,
      logger: pino({ level: 'silent' }),
      browser: ['SIGAP WA Gateway', 'Chrome', '1.2.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false
    });

    runtime.socket = sock;

    sock.ev.on('creds.update', saveCreds);

    // Opsional: Pairing Code berbasis nomor telepon (FR-08)
    if (pairingPhone && !sock.authState.creds.registered) {
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(pairingPhone.replace(/\D/g, ''));
          runtime.pairingCode = code;
          runtime.status = 'qr_ready';
          await this.updateDeviceStatus(deviceId, 'qr_ready');
          this.emit('device:update', { deviceId, status: 'qr_ready', pairingCode: code });
        } catch (err) {
          logger.error({ err, deviceId }, 'Gagal meminta Pairing Code');
        }
      }, 1500);
    }

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          runtime.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
          runtime.status = 'qr_ready';
          await this.updateDeviceStatus(deviceId, 'qr_ready');
          this.emit('device:update', { deviceId, status: 'qr_ready', qrCode: runtime.qrDataUrl });
        } catch (err) {
          logger.error({ err, deviceId }, 'Gagal membuat QR Data URL');
        }
      }

      if (connection === 'open') {
        runtime.status = 'connected';
        runtime.qrDataUrl = null;
        runtime.pairingCode = null;
        runtime.reconnectAttempts = 0;

        const rawJid = sock.user?.id ?? '';
        const phone = rawJid.split(':')[0]?.split('@')[0] ?? device.nomorWa;

        await prisma.waDevice.update({
          where: { id: deviceId },
          data: {
            status: 'connected',
            nomorWa: phone || device.nomorWa,
            lastConnectedAt: new Date()
          }
        });

        this.emit('device:update', { deviceId, status: 'connected', nomorWa: phone });
        logger.info({ deviceId, phone }, 'Perangkat WA berhasil terhubung');
        void dispatchWebhookEvent('device.connected', { deviceId, nomorWa: phone, status: 'connected' });
      }

      if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        runtime.lastDisconnectAt = new Date().toISOString();
        runtime.lastDisconnectReason = isLoggedOut
          ? 'loggedOut'
          : `connectionClosed${statusCode ? ` (${statusCode})` : ''}`;

        if (isLoggedOut) {
          runtime.status = 'logged_out';
          runtime.socket = null;
          await this.updateDeviceStatus(deviceId, 'logged_out');
          this.emit('device:update', { deviceId, status: 'logged_out' });
          void dispatchWebhookEvent('device.disconnected', {
            deviceId,
            status: 'logged_out',
            reason: 'Logged out from primary device'
          });
        } else if (runtime.reconnectAttempts < 5 && !this.updating) {
          runtime.reconnectAttempts += 1;
          runtime.status = 'connecting';
          await this.updateDeviceStatus(deviceId, 'connecting');
          const delay = Math.min(30_000, 3000 * runtime.reconnectAttempts);
          runtime.reconnectTimer = setTimeout(() => {
            void this.connectDevice(deviceId);
          }, delay);
        } else {
          runtime.status = 'disconnected';
          runtime.socket = null;
          await this.updateDeviceStatus(deviceId, 'disconnected');
          this.emit('device:update', { deviceId, status: 'disconnected' });
          void dispatchWebhookEvent('device.disconnected', {
            deviceId,
            status: 'disconnected',
            reason: 'Connection closed'
          });
        }
      }
    });

    // Q3: Update status pesan delivered / read monoton & tahan race condition
    sock.ev.on('messages.update', async (updates) => {
      for (const item of updates) {
        const waId = item.key.id;
        const statusNum = item.update.status;
        if (!waId || !statusNum) continue;

        const mappedStatus = statusNum === 3 ? 'delivered' : statusNum >= 4 ? 'read' : null;
        if (!mappedStatus) continue;

        void this.applyReceipt(waId, mappedStatus);
      }
    });
  }

  private static readonly RECEIPT_ALLOWED_PREV: Record<'delivered' | 'read', string[]> = {
    delivered: ['sent'],
    read: ['sent', 'delivered']
  };

  /**
   * Q3: Terapkan receipt delivered/read secara monoton (sent -> delivered -> read)
   * dengan retry lookup singkat jika event datang lebih cepat dari update DB worker.
   */
  public async applyReceipt(
    waId: string,
    mapped: 'delivered' | 'read',
    attempt = 0,
    retryDelayMs = 1500
  ): Promise<boolean> {
    try {
      const msg = await prisma.notificationMessage.findFirst({
        where: { waMessageId: waId },
        select: { id: true, recipientPhone: true, apiClientId: true }
      });

      if (!msg) {
        if (attempt < 3) {
          setTimeout(() => {
            void this.applyReceipt(waId, mapped, attempt + 1, retryDelayMs);
          }, retryDelayMs);
        }
        return false;
      }

      const updated = await prisma.notificationMessage.updateMany({
        where: {
          id: msg.id,
          status: { in: WaEngineManager.RECEIPT_ALLOWED_PREV[mapped] }
        },
        data: { status: mapped }
      });

      if (updated.count === 0) return false; // sudah pada status sama atau lebih maju

      await prisma.messageLog.create({
        data: {
          messageId: msg.id,
          status: mapped,
          detail: `Status diperbarui dari server WhatsApp (${mapped})`
        }
      });

      void dispatchWebhookEvent(
        mapped === 'delivered' ? 'message.delivered' : 'message.read',
        { messageId: msg.id, status: mapped, recipientPhone: msg.recipientPhone },
        msg.apiClientId,
        msg.id
      );

      return true;
    } catch (err) {
      logger.warn({ err, waId, mapped, attempt }, 'Gagal memproses receipt status WhatsApp');
      return false;
    }
  }

  public async disconnectDevice(deviceId: string, clearCredentials = true): Promise<void> {
    const device = await prisma.waDevice.findUnique({ where: { id: deviceId } });
    if (!device) return;

    const runtime = this.sessions.get(deviceId);
    if (runtime?.socket) {
      try {
        if (clearCredentials) {
          await runtime.socket.logout();
        } else {
          runtime.socket.end(undefined);
        }
      } catch {
        // Ignore logout socket errors
      }
    }

    await this.cleanupSocket(deviceId);

    if (clearCredentials) {
      const sessionPath = path.join(waConfig.sessionDir, device.sessionKey);
      await fs.rm(sessionPath, { recursive: true, force: true }).catch(() => {});
    }

    await this.updateDeviceStatus(deviceId, 'disconnected');
    this.emit('device:update', { deviceId, status: 'disconnected' });
  }

  private async cleanupSocket(deviceId: string) {
    const existing = this.sessions.get(deviceId);
    if (!existing) return;
    if (existing.reconnectTimer) {
      clearTimeout(existing.reconnectTimer);
    }
    if (existing.socket) {
      try {
        existing.socket.end(undefined);
      } catch {
        // ignore
      }
    }
    this.sessions.delete(deviceId);
  }

  private async updateDeviceStatus(deviceId: string, status: DeviceStatus) {
    try {
      await prisma.waDevice.update({
        where: { id: deviceId },
        data: { status }
      });
    } catch (err) {
      logger.error({ err, deviceId, status }, 'Gagal memperbarui status WaDevice di DB');
    }
  }

  private latestTarballUrl: string | null = null;
  private compareSemver(a: string, b: string): number {
    const pa = a.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
    const pb = b.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  private extractSemver(raw?: string | null): string | null {
    if (!raw) return null;
    const m = raw.trim().match(/v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
    return m?.[1] ?? null;
  }

  private async fetchLatestPackageVersion() {
    let bestVersion = this.currentBaileysVersion;
    let tarballUrl: string | null = null;
    let successCount = 0;
    const errors: string[] = [];

    const consider = (ver: string | null, source: string) => {
      if (!ver) return;
      successCount += 1;
      if (this.compareSemver(ver, bestVersion) > 0) {
        bestVersion = ver;
        logger.debug({ source, ver }, 'Ditemukan versi Baileys lebih baru');
      }
    };

    const checks = await Promise.allSettled([
      // 1. npm registry resmi
      (async () => {
        const res = await fetch('https://registry.npmjs.org/@whiskeysockets/baileys/latest', {
          signal: AbortSignal.timeout(12_000)
        });
        if (!res.ok) throw new Error(`npm HTTP ${res.status}`);
        const data = (await res.json()) as { version?: string };
        consider(this.extractSemver(data.version), 'npm');
      })(),

      // 2. npmmirror (cadangan jika registry.npmjs.org lambat/terblokir)
      (async () => {
        const res = await fetch('https://registry.npmmirror.com/@whiskeysockets/baileys/latest', {
          signal: AbortSignal.timeout(12_000)
        });
        if (!res.ok) throw new Error(`npmmirror HTTP ${res.status}`);
        const data = (await res.json()) as { version?: string };
        consider(this.extractSemver(data.version), 'npmmirror');
      })(),

      // 3. GitHub raw package.json (tanpa rate-limit GitHub REST API)
      (async () => {
        const res = await fetch(
          'https://raw.githubusercontent.com/WhiskeySockets/Baileys/master/package.json',
          { signal: AbortSignal.timeout(12_000) }
        );
        if (!res.ok) throw new Error(`github-raw HTTP ${res.status}`);
        const data = (await res.json()) as { version?: string };
        consider(this.extractSemver(data.version), 'github-raw');
      })(),

      // 4. GitHub Releases redirect (tanpa rate-limit GitHub REST API)
      (async () => {
        const res = await fetch('https://github.com/WhiskeySockets/Baileys/releases/latest', {
          redirect: 'manual',
          signal: AbortSignal.timeout(12_000)
        });
        const loc = res.headers.get('location') ?? '';
        const match = loc.match(/\/releases\/tag\/v?([^/?#]+)/i);
        const ver = this.extractSemver(match?.[1]);
        if (!ver) throw new Error(`github-redirect HTTP ${res.status}`);
        consider(ver, 'github-redirect');
      })(),

      // 5. GitHub Releases REST API (untuk metadata aset .tgz jika ada)
      (async () => {
        const ghRes = await fetch('https://api.github.com/repos/WhiskeySockets/Baileys/releases/latest', {
          headers: { 'User-Agent': 'SIGAP-WA-Gateway/1.2' },
          signal: AbortSignal.timeout(12_000)
        });
        if (!ghRes.ok) throw new Error(`github-api HTTP ${ghRes.status}`);
        const gh = (await ghRes.json()) as {
          tag_name?: string;
          assets?: Array<{ name: string; browser_download_url: string }>;
        };
        const ghVer = this.extractSemver(gh.tag_name);
        consider(ghVer, 'github-api');
        if (ghVer && this.compareSemver(ghVer, bestVersion) >= 0) {
          const tgz = gh.assets?.find((a) => a.name.endsWith('.tgz'));
          if (tgz?.browser_download_url) {
            tarballUrl = tgz.browser_download_url;
          }
        }
      })()
    ]);

    for (const r of checks) {
      if (r.status === 'rejected') {
        errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
      }
    }

    if (successCount === 0) {
      this.lastCheckError = `Gagal memeriksa versi online (${errors.slice(0, 2).join('; ')})`;
      logger.warn({ errors }, 'Semua sumber pengecekan versi Baileys gagal');
    } else {
      this.lastCheckError = null;
    }

    this.latestBaileysVersion = bestVersion;
    this.latestTarballUrl = tarballUrl;
  }

  /**
   * FR-11a: Cek versi Baileys & protokol WA Web terbaru
   */
  public async getEngineStatus(forceCheck = false): Promise<BaileysEngineStatus> {
    if (forceCheck) {
      await this.loadInstalledBaileysVersion();
      await this.fetchLatestPackageVersion();

      try {
        const latest = await fetchLatestBaileysVersion();
        this.cachedWaWebTuple = latest.version;
        this.cachedWaWebFetchedAt = Date.now();
        this.waWebVersion = latest.version.join('.');
      } catch {
        // Keep current WA web version
      }
      this.lastCheckedAt = new Date().toISOString();
    }

    return {
      currentVersion: this.currentBaileysVersion,
      latestVersion: this.latestBaileysVersion,
      waWebVersion: this.waWebVersion,
      updateAvailable: this.compareSemver(this.latestBaileysVersion, this.currentBaileysVersion) > 0,
      lastCheckedAt: this.lastCheckedAt,
      lastCheckError: this.lastCheckError,
      autoPatchEnabled: this.autoPatchEnabled,
      updating: this.updating,
      activeSessions: this.getActiveSessionCount()
    };
  }

  public async setAutoPatchEnabled(enabled: boolean) {
    this.autoPatchEnabled = enabled;
    try {
      await prisma.systemSetting.upsert({
        where: { key: 'baileys.autoPatchEnabled' },
        update: { value: { enabled } },
        create: { key: 'baileys.autoPatchEnabled', value: { enabled } }
      });
    } catch (err) {
      logger.warn({ err }, 'Gagal menyimpan pengaturan autoPatchEnabled ke system_settings');
    }
  }

  public async startAutoPatchScheduler(intervalMs = 6 * 60 * 60 * 1000) {
    try {
      const saved = await prisma.systemSetting.findUnique({ where: { key: 'baileys.autoPatchEnabled' } });
      if (saved && typeof saved.value === 'object' && saved.value !== null) {
        const val = saved.value as { enabled?: boolean };
        if (typeof val.enabled === 'boolean') {
          this.autoPatchEnabled = val.enabled;
        }
      }
    } catch {
      // Abaikan jika DB belum siap
    }

    if (this.autoPatchTimer) return;

    const runCheck = async () => {
      try {
        const status = await this.getEngineStatus(true);
        if (this.autoPatchEnabled && status.updateAvailable && !this.updating) {
          logger.info(
            { from: status.currentVersion, to: status.latestVersion },
            'Auto-Patch mendeteksi versi Baileys baru, memulai pembaruan otomatis...'
          );
          await this.syncAndRestartEngine();
        }
      } catch (err) {
        logger.warn({ err }, 'Pemeriksaan Auto-Patch Baileys gagal');
      }
    };

    // Cek awal 30 detik setelah startup agar tidak membebani boot
    this.autoPatchStartupTimer = setTimeout(() => void runCheck(), 30_000);
    this.autoPatchTimer = setInterval(() => void runCheck(), intervalMs);
    logger.info({ intervalMs, autoPatchEnabled: this.autoPatchEnabled }, 'Scheduler Auto-Patch Baileys aktif');
  }

  public stopAutoPatchScheduler() {
    if (this.autoPatchStartupTimer) {
      clearTimeout(this.autoPatchStartupTimer);
      this.autoPatchStartupTimer = null;
    }
    if (this.autoPatchTimer) {
      clearInterval(this.autoPatchTimer);
      this.autoPatchTimer = null;
    }
  }

  /**
   * FR-11a: Pembaruan library Baileys + sinkronisasi versi protokol WA Web & restart engine terkontrol
   * tanpa menghapus file sesi di /app/storage/wa-sessions.
   */
  public async syncAndRestartEngine(): Promise<BaileysEngineStatus> {
    if (this.updating) {
      return this.getEngineStatus(false);
    }

    this.updating = true;
    this.emit('engine:updating', true);
    logger.info('Memulai pemeriksaan & pembaruan engine Baileys terkontrol...');

    try {
      // 1. Cek versi Baileys terbaru (npm + GitHub) & versi protokol WA Web
      await this.loadInstalledBaileysVersion();
      await this.fetchLatestPackageVersion();
      try {
        const latest = await fetchLatestBaileysVersion();
        this.cachedWaWebTuple = latest.version;
        this.cachedWaWebFetchedAt = Date.now();
        this.waWebVersion = latest.version.join('.');
      } catch {
        // Keep cached WA Web version
      }
      this.lastCheckedAt = new Date().toISOString();

      const needsPackageUpgrade =
        this.compareSemver(this.latestBaileysVersion, this.currentBaileysVersion) > 0;

      // 2. Jika ada versi library Baileys lebih baru, pasang via Bun tanpa menghapus sesi
      if (needsPackageUpgrade) {
        const targetSpec = `@whiskeysockets/baileys@${this.latestBaileysVersion}`;
        logger.info({ targetSpec, cwd: this.apiDir, fallbackTarball: this.latestTarballUrl }, 'Mengunduh pembaruan Baileys...');

        let proc = Bun.spawn(['bun', 'add', targetSpec], {
          cwd: this.apiDir,
          stdout: 'pipe',
          stderr: 'pipe'
        });
        let exitCode = await proc.exited;

        // Fallback ke tarball GitHub release atau tag GitHub jika belum terbit di npm
        if (exitCode !== 0) {
          const fallbackSpec = this.latestTarballUrl
            ? `@whiskeysockets/baileys@${this.latestTarballUrl}`
            : `@whiskeysockets/baileys@github:WhiskeySockets/Baileys#v${this.latestBaileysVersion}`;
          logger.warn({ targetSpec, fallbackSpec }, 'Pemasangan dari npm gagal, mencoba sumber GitHub...');
          proc = Bun.spawn(['bun', 'add', fallbackSpec], {
            cwd: this.apiDir,
            stdout: 'pipe',
            stderr: 'pipe'
          });
          exitCode = await proc.exited;
        }

        if (exitCode !== 0) {
          const stderr = await new Response(proc.stderr).text();
          throw new Error(`Gagal memasang Baileys v${this.latestBaileysVersion}: ${stderr.slice(0, 300)}`);
        }

        await this.loadInstalledBaileysVersion();
        logger.info({ newVersion: this.currentBaileysVersion }, 'Library Baileys berhasil diperbarui di disk');
      }

      // Q6: Tunggu pengiriman aktif di queue worker selesai sebelum menutup socket & reset processing
      if (this.waitForWorkerIdle) {
        logger.info('Menunggu pengiriman pesan aktif selesai sebelum restart engine Baileys...');
        await this.waitForWorkerIdle(15_000);
      }

      // 3. Tutup socket secara halus tanpa menghapus kredensial di WA_SESSION_DIR
      const connectedDeviceIds = Array.from(this.sessions.entries())
        .filter(([, state]) => state.status === 'connected' || state.status === 'connecting')
        .map(([id]) => id);

      for (const deviceId of connectedDeviceIds) {
        await this.cleanupSocket(deviceId);
      }

      // 4. Pulihkan pesan processing ke queued agar tidak stuck (NFR-04)
      await prisma.notificationMessage.updateMany({
        where: { status: 'processing' },
        data: { status: 'queued' }
      });

      this.updating = false;
      this.emit('engine:updating', false);
      const resultStatus = await this.getEngineStatus(false);

      if (needsPackageUpgrade) {
        // Restart proses API agar Docker (restart: unless-stopped) memuat modul Baileys baru ke memori
        logger.info(
          { version: this.currentBaileysVersion },
          'Merestart proses API secara terkontrol untuk memuat Baileys versi baru...'
        );
        setTimeout(() => process.exit(0), 800);
      } else {
        // Sambungkan ulang perangkat yang sebelumnya aktif
        for (const deviceId of connectedDeviceIds) {
          void this.connectDevice(deviceId);
        }
        logger.info({ waWebVersion: this.waWebVersion }, 'Sinkronisasi engine Baileys selesai');
      }

      return resultStatus;
    } catch (err) {
      this.updating = false;
      this.emit('engine:updating', false);
      logger.error({ err }, 'Gagal melakukan pembaruan engine Baileys');
      throw err;
    }
  }
}

export const waEngine = new WaEngineManager();

