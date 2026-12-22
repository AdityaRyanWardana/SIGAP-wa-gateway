import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { swagger } from '@elysiajs/swagger';
import { ERROR_CODES } from '@wa-gateway/shared';
import { appConfig } from './config/app.ts';
import { logger } from './config/logger.ts';
import { AppError } from './common/utils/phone.ts';
import { fail, ok } from './common/utils/response.ts';
import { authRoutes } from './routes/auth.routes.ts';
import { aksesRoutes } from './routes/akses.routes.ts';
import { devicesRoutes } from './routes/devices.routes.ts';
import { systemRoutes } from './routes/system.routes.ts';
import { clientsRoutes } from './routes/clients.routes.ts';
import { templatesRoutes } from './routes/templates.routes.ts';
import { messagesRoutes } from './routes/messages.routes.ts';
import { dashboardRoutes } from './routes/dashboard.routes.ts';
import { gatewayRoutes } from './routes/gateway.routes.ts';

const baseApp = new Elysia({ name: 'sigap-wa-gateway-api' })
  .use(
    cors({
      origin: true,
      credentials: true
    })
  )
  .onError(({ error, code, set }) => {
    if (error instanceof AppError) {
      set.status = error.statusCode;
      if (
        error.statusCode === 429 &&
        error.details &&
        typeof (error.details as { retryAfter?: number }).retryAfter === 'number'
      ) {
        set.headers['Retry-After'] = String((error.details as { retryAfter: number }).retryAfter);
      }
      return fail(error.message, error.code, error.details);
    }

    if (code === 'VALIDATION') {
      set.status = 400;
      return fail('Data permintaan tidak valid.', ERROR_CODES.VALIDATION_ERROR, error.message);
    }

    if (code === 'NOT_FOUND') {
      set.status = 404;
      return fail('Endpoint tidak ditemukan.', ERROR_CODES.NOT_FOUND);
    }

    logger.error({ err: error }, 'Unhandled API error');
    set.status = 500;
    return fail('Terjadi kesalahan internal pada server.', ERROR_CODES.INTERNAL_ERROR);
  })
  .get('/api/v1/health', () =>
    ok(
      {
        status: 'ok',
        service: 'sigap-wa-gateway-api',
        timezone: appConfig.timezone,
        timestamp: new Date().toISOString()
      },
      'Healthy'
    )
  )
  .use(authRoutes)
  .use(aksesRoutes)
  .use(devicesRoutes)
  .use(systemRoutes)
  .use(clientsRoutes)
  .use(templatesRoutes)
  .use(messagesRoutes)
  .use(dashboardRoutes)
  .use(gatewayRoutes);

export const app =
  process.env.DISABLE_SWAGGER === 'true'
    ? baseApp
    : baseApp.use(
        swagger({
          path: '/swagger',
          documentation: {
            info: {
              title: 'SIGAP — Sistem WhatsApp Gateway API',
              version: '1.2.0',
              description:
                'REST API terpusat untuk layanan pengiriman notifikasi WhatsApp Multi-Session (Baileys) & Dynamic RBAC.'
            }
          }
        })
      );

export type App = typeof app;

