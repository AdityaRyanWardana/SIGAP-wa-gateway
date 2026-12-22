import { Elysia, t } from 'elysia';
import { PERMISSIONS } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { waEngine } from '../plugins/wa-engine.plugin.ts';
import { getSystemHealth } from '../services/health.service.ts';
import { ok } from '../common/utils/response.ts';
import { assertPermission, authenticateRequest } from '../common/middleware/auth.middleware.ts';

export const dashboardRoutes = new Elysia({ prefix: '/api/v1/dashboard', tags: ['Dashboard'] })
  .use(jwtPlugin)
  .get(
    '/summary',
    async ({ request, query, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DASHBOARD_VIEW);

      const now = new Date();
      const startOfPeriod = new Date(now);
      if (query.range === '7d') {
        startOfPeriod.setDate(startOfPeriod.getDate() - 7);
      } else if (query.range === '30d') {
        startOfPeriod.setDate(startOfPeriod.getDate() - 30);
      } else {
        startOfPeriod.setHours(0, 0, 0, 0);
      }

      const [devices, periodMessages, queuedNow, recentActivities, health] = await Promise.all([
        prisma.waDevice.findMany({
          include: {
            _count: { select: { messages: { where: { status: 'queued' } } } }
          },
          orderBy: { createdAt: 'asc' }
        }),
        prisma.notificationMessage.findMany({
          where: { createdAt: { gte: startOfPeriod } },
          select: { status: true, createdAt: true }
        }),
        prisma.notificationMessage.count({ where: { status: 'queued' } }),
        prisma.notificationMessage.findMany({
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            device: { select: { nama: true } },
            apiClient: { select: { nama: true } }
          }
        }),
        getSystemHealth()
      ]);
      const baileys = health.engine.baileys;

      const totalToday = periodMessages.length;
      const sentToday = periodMessages.filter((m) =>
        ['sent', 'delivered', 'read'].includes(m.status)
      ).length;
      const failedToday = periodMessages.filter((m) => m.status === 'failed').length;
      const completed = sentToday + failedToday;
      const successRate = completed > 0 ? Number(((sentToday / completed) * 100).toFixed(1)) : 100;

      // Aggregate hourly buckets (00:00 .. 23:00)
      const hourlyMap = new Map<number, { sent: number; failed: number }>();
      for (let h = 0; h < 24; h += 2) {
        hourlyMap.set(h, { sent: 0, failed: 0 });
      }
      for (const m of periodMessages) {
        const hour = Math.floor(m.createdAt.getHours() / 2) * 2;
        const bucket = hourlyMap.get(hour);
        if (!bucket) continue;
        if (['sent', 'delivered', 'read'].includes(m.status)) bucket.sent += 1;
        else if (m.status === 'failed') bucket.failed += 1;
      }

      const hourlyTraffic = Array.from(hourlyMap.entries()).map(([h, stats]) => ({
        hour: `${String(h).padStart(2, '0')}:00`,
        sent: stats.sent,
        failed: stats.failed
      }));

      const mappedDevices = devices.map((d) => {
        const runtime = waEngine.getDeviceRuntime(d.id);
        return {
          id: d.id,
          nama: d.nama,
          nomorWa: d.nomorWa,
          sessionKey: d.sessionKey,
          status: runtime.status ?? d.status,
          delayMinMs: d.delayMinMs,
          delayMaxMs: d.delayMaxMs,
          maxPerMinute: d.maxPerMinute,
          isActive: d.isActive,
          lastConnectedAt: d.lastConnectedAt?.toISOString() ?? null,
          createdById: d.createdById,
          queuedCount: d._count.messages,
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString()
        };
      });

      const connected = mappedDevices.filter((d) => d.status === 'connected').length;
      const connecting = mappedDevices.filter((d) =>
        ['connecting', 'qr_ready'].includes(d.status)
      ).length;

      return ok({
        devices: {
          total: mappedDevices.length,
          connected,
          connecting,
          disconnected: mappedDevices.length - connected - connecting,
          items: mappedDevices
        },
        kpi: {
          totalToday,
          sentToday,
          queuedNow,
          failedToday,
          successRate
        },
        hourlyTraffic,
        recentActivities: recentActivities.map((m) => ({
          id: m.id,
          deviceId: m.deviceId,
          deviceName: m.device.nama,
          apiClientId: m.apiClientId,
          apiClientName: m.apiClient?.nama ?? 'Web Panel',
          templateId: m.templateId,
          recipientPhone: m.recipientPhone,
          messageType: m.messageType,
          content: m.content,
          mediaUrl: m.mediaUrl,
          mediaFilename: m.mediaFilename,
          status: m.status,
          priority: m.priority,
          retryCount: m.retryCount,
          maxRetries: m.maxRetries,
          scheduledAt: m.scheduledAt?.toISOString() ?? null,
          nextRetryAt: m.nextRetryAt?.toISOString() ?? null,
          sentAt: m.sentAt?.toISOString() ?? null,
          waMessageId: m.waMessageId,
          lastError: m.lastError,
          externalRefId: m.externalRefId,
          createdAt: m.createdAt.toISOString(),
          updatedAt: m.updatedAt.toISOString()
        })),
        baileys,
        services: {
          waEngine: health.engine.level,
          queueWorker: health.worker.paused
            ? 'paused'
            : health.worker.level === 'down'
              ? 'stalled'
              : 'online',
          database:
            health.database.level === 'ok'
              ? 'online'
              : health.database.level === 'degraded'
                ? 'degraded'
                : 'offline'
        },
        health
      });
    },
    {
      query: t.Object({
        range: t.Optional(t.String())
      })
    }
  );

