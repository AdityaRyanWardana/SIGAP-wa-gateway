import { Elysia, t } from 'elysia';
import { PERMISSIONS } from '@wa-gateway/shared';
import { jwtPlugin } from '../plugins/jwt.ts';
import { waEngine } from '../plugins/wa-engine.plugin.ts';
import { notificationWorker } from '../workers/notification.worker.ts';
import { getSystemHealth } from '../services/health.service.ts';
import { ok } from '../common/utils/response.ts';
import { logger } from '../config/logger.ts';
import { assertPermission, authenticateRequest } from '../common/middleware/auth.middleware.ts';

export const systemRoutes = new Elysia({ prefix: '/api/v1/system', tags: ['Sistem & Baileys'] })
  .use(jwtPlugin)
  .get('/health', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.DEVICE_VIEW);

    const health = await getSystemHealth();
    return ok(health, 'Status kesehatan sistem');
  })
  .get(
    '/baileys/version',
    async ({ request, query, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DEVICE_VIEW);

      const forceCheck = query.check === 'true';
      const status = await waEngine.getEngineStatus(forceCheck);
      return ok(status, 'Status versi engine Baileys');
    },
    {
      query: t.Object({
        check: t.Optional(t.String())
      })
    }
  )
  .post('/baileys/update', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.DEVICE_ENGINE_UPDATE);

    const status = await waEngine.syncAndRestartEngine();
    return ok(status, 'Sinkronisasi protokol WA Web & restart engine Baileys berhasil tanpa menghapus sesi');
  })
  .put(
    '/baileys/settings',
    async ({ request, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DEVICE_ENGINE_UPDATE);

      await waEngine.setAutoPatchEnabled(body.autoPatchEnabled);
      logger.info({ by: authUser.email, autoPatchEnabled: body.autoPatchEnabled }, 'Pengaturan Auto-Patch Baileys diubah');
      const status = await waEngine.getEngineStatus(false);
      return ok(status, 'Pengaturan Auto-Patch Baileys berhasil disimpan');
    },
    {
      body: t.Object({
        autoPatchEnabled: t.Boolean()
      })
    }
  )
  .post(
    '/worker/toggle',
    async ({ request, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.NOTIFIKASI_MANAGE);

      await notificationWorker.setPaused(body.paused, authUser.email);
      const metrics = notificationWorker.getMetrics();
      return ok(
        {
          running: notificationWorker.isRunning(),
          paused: metrics.paused,
          pausedBy: metrics.pausedBy,
          pausedAt: metrics.pausedAt
        },
        body.paused ? 'Worker antrean dijeda sementara' : 'Worker antrean diaktifkan kembali'
      );
    },
    {
      body: t.Object({
        paused: t.Boolean()
      })
    }
  );

