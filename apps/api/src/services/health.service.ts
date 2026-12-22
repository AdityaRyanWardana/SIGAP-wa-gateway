import {
  HEALTH_THRESHOLDS,
  type BaileysEngineStatus,
  type DatabaseHealth,
  type DeviceHealth,
  type DeviceStatus,
  type EngineHealth,
  type HealthAlert,
  type HealthLevel,
  type SystemHealth,
  type WorkerHealth
} from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { waEngine } from '../plugins/wa-engine.plugin.ts';
import { notificationWorker } from '../workers/notification.worker.ts';

function worstLevel(...levels: HealthLevel[]): HealthLevel {
  if (levels.includes('down')) return 'down';
  if (levels.includes('degraded')) return 'degraded';
  return 'ok';
}

function buildEngineHealth(devices: DeviceHealth[], baileys: BaileysEngineStatus): EngineHealth {
  const activeDevices = devices.filter((d) => d.isActive);
  const connectedSessions = activeDevices.filter((d) => d.status === 'connected').length;
  const updating = baileys.updating;

  let level: HealthLevel = 'ok';
  if (updating || (activeDevices.length > 0 && connectedSessions === 0)) {
    level = 'down';
  } else if (
    activeDevices.some(
      (d) =>
        d.status !== 'connected' ||
        d.reconnectAttempts >= HEALTH_THRESHOLDS.DEVICE_RECONNECT_WARN_ATTEMPTS
    )
  ) {
    level = 'degraded';
  }

  return {
    level,
    connectedSessions,
    activeDevices: activeDevices.length,
    updating,
    baileys
  };
}

function buildWorkerHealth(
  metrics: ReturnType<typeof notificationWorker.getMetrics>,
  queuedTotal: number,
  processingTotal: number,
  oldestQueued: { createdAt: Date } | null,
  nowMs: number
): WorkerHealth {
  const tickAgeMs = metrics.lastTickAt ? nowMs - Date.parse(metrics.lastTickAt) : null;
  const oldestAgeMs = oldestQueued ? nowMs - oldestQueued.createdAt.getTime() : 0;

  let level: HealthLevel = 'ok';
  if (
    metrics.running &&
    !metrics.paused &&
    tickAgeMs !== null &&
    tickAgeMs > HEALTH_THRESHOLDS.WORKER_DOWN_TICK_MS
  ) {
    level = 'down';
  } else if (
    metrics.paused ||
    !metrics.running ||
    (tickAgeMs !== null && tickAgeMs > HEALTH_THRESHOLDS.WORKER_DEGRADED_TICK_MS) ||
    oldestAgeMs > HEALTH_THRESHOLDS.QUEUE_BACKLOG_MS
  ) {
    level = 'degraded';
  }

  return {
    level,
    running: metrics.running,
    paused: metrics.paused,
    pausedBy: metrics.pausedBy,
    pausedAt: metrics.pausedAt,
    lastTickAt: metrics.lastTickAt,
    lastTickDurationMs: metrics.lastTickDurationMs,
    inFlight: metrics.inFlight,
    queuedTotal,
    processingTotal,
    oldestQueuedAt: oldestQueued?.createdAt.toISOString() ?? null
  };
}

function buildAlerts(
  devices: DeviceHealth[],
  worker: WorkerHealth,
  database: DatabaseHealth,
  baileys: BaileysEngineStatus,
  nowMs: number
): HealthAlert[] {
  const alerts: HealthAlert[] = [];

  if (database.level === 'down') {
    alerts.push({
      level: 'critical',
      code: 'DB_DOWN',
      message: `Koneksi database MariaDB terputus${database.error ? `: ${database.error}` : ''}`
    });
  } else if (database.level === 'degraded') {
    alerts.push({
      level: 'warning',
      code: 'DB_SLOW',
      message: `Latensi database MariaDB tinggi (${database.latencyMs ?? '-'} ms)`
    });
  }

  for (const dev of devices) {
    if (!dev.isActive) continue;
    if (dev.status === 'logged_out') {
      alerts.push({
        level: 'critical',
        code: 'DEVICE_LOGGED_OUT',
        message: `Perangkat "${dev.nama}" keluar sesi (logged_out). Perlu scan QR/pairing ulang.`,
        deviceId: dev.deviceId
      });
    } else if (dev.status === 'disconnected') {
      alerts.push({
        level: 'critical',
        code: 'DEVICE_DISCONNECTED',
        message: `Perangkat "${dev.nama}" terputus${dev.lastDisconnectReason ? ` (${dev.lastDisconnectReason})` : ''}.`,
        deviceId: dev.deviceId
      });
    }

    if (dev.reconnectAttempts >= HEALTH_THRESHOLDS.DEVICE_RECONNECT_WARN_ATTEMPTS) {
      alerts.push({
        level: 'warning',
        code: 'DEVICE_RECONNECT_LOOP',
        message: `Perangkat "${dev.nama}" mencoba menyambung ulang ${dev.reconnectAttempts}×.`,
        deviceId: dev.deviceId
      });
    }

    if (dev.status !== 'connected' && dev.queuedCount > 0) {
      alerts.push({
        level: 'warning',
        code: 'DEVICE_QUEUE_STUCK',
        message: `${dev.queuedCount} pesan tertahan pada perangkat "${dev.nama}" karena belum terhubung.`,
        deviceId: dev.deviceId
      });
    }
  }

  if (worker.paused) {
    alerts.push({
      level: 'warning',
      code: 'WORKER_PAUSED',
      message: `Worker antrean dijeda${worker.pausedBy ? ` oleh ${worker.pausedBy}` : ''}.`
    });
  } else if (worker.level === 'down') {
    alerts.push({
      level: 'critical',
      code: 'WORKER_STALLED',
      message: 'Worker antrean tidak merespons (tick terakhir > 30 detik lalu).'
    });
  }

  if (
    worker.oldestQueuedAt &&
    nowMs - Date.parse(worker.oldestQueuedAt) > HEALTH_THRESHOLDS.QUEUE_BACKLOG_MS
  ) {
    const mins = Math.round((nowMs - Date.parse(worker.oldestQueuedAt)) / 60_000);
    alerts.push({
      level: 'warning',
      code: 'QUEUE_BACKLOG',
      message: `Antrean tertua sudah menunggu ${mins} menit.`
    });
  }

  if (baileys.updateAvailable) {
    alerts.push({
      level: 'warning',
      code: 'ENGINE_UPDATE_AVAILABLE',
      message: `Tersedia pembaruan Baileys v${baileys.latestVersion} (saat ini v${baileys.currentVersion}).`
    });
  }

  return alerts;
}

export async function getSystemHealth(): Promise<SystemHealth> {
  const checkedAt = new Date();
  const nowMs = checkedAt.getTime();

  let database: DatabaseHealth;
  const t0 = performance.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Math.round(performance.now() - t0);
    database = {
      level: latencyMs > HEALTH_THRESHOLDS.DB_SLOW_MS ? 'degraded' : 'ok',
      latencyMs,
      error: null
    };
  } catch (err) {
    database = {
      level: 'down',
      latencyMs: null,
      error: err instanceof Error ? err.message : 'Database unreachable'
    };
  }

  const [devicesDb, queuedByDevice, processingTotal, oldestQueued, baileys] = await Promise.all([
    database.level === 'down' ? Promise.resolve([]) : prisma.waDevice.findMany({ orderBy: { createdAt: 'asc' } }),
    database.level === 'down'
      ? Promise.resolve([])
      : prisma.notificationMessage.groupBy({
          by: ['deviceId'],
          where: { status: 'queued' },
          _count: true
        }),
    database.level === 'down'
      ? Promise.resolve(0)
      : prisma.notificationMessage.count({ where: { status: 'processing' } }),
    database.level === 'down'
      ? Promise.resolve(null)
      : prisma.notificationMessage.findFirst({
          where: { status: 'queued' },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true }
        }),
    waEngine.getEngineStatus(false)
  ]);

  const runtimeMap = new Map(waEngine.getRuntimeSnapshot().map((r) => [r.deviceId, r]));
  const metrics = notificationWorker.getMetrics();
  const queuedMap = new Map(queuedByDevice.map((q) => [q.deviceId, q._count]));
  const queuedTotal = queuedByDevice.reduce((acc, q) => acc + q._count, 0);

  const devices: DeviceHealth[] = devicesDb.map((d) => {
    const rt = runtimeMap.get(d.id);
    const pd = metrics.perDevice(d.id);
    return {
      deviceId: d.id,
      nama: d.nama,
      nomorWa: d.nomorWa,
      status: (rt?.status ?? d.status) as DeviceStatus,
      isActive: d.isActive,
      lastConnectedAt: d.lastConnectedAt?.toISOString() ?? null,
      lastDisconnectAt: rt?.lastDisconnectAt ?? null,
      lastDisconnectReason: rt?.lastDisconnectReason ?? null,
      reconnectAttempts: rt?.reconnectAttempts ?? 0,
      queuedCount: queuedMap.get(d.id) ?? 0,
      processing: pd.processing,
      sentLastMinute: pd.sentLastMinute,
      maxPerMinute: d.maxPerMinute,
      lastSentAt: pd.lastSentAt,
      lastError: pd.lastError
    };
  });

  const engine = buildEngineHealth(devices, baileys);
  const worker = buildWorkerHealth(metrics, queuedTotal, processingTotal, oldestQueued, nowMs);
  const alerts = buildAlerts(devices, worker, database, baileys, nowMs);

  return {
    overall: worstLevel(engine.level, worker.level, database.level),
    checkedAt: checkedAt.toISOString(),
    uptimeSec: Math.round(process.uptime()),
    engine,
    devices,
    worker,
    database,
    alerts
  };
}
