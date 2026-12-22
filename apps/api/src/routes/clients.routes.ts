import { Elysia, t } from 'elysia';
import { ERROR_CODES, PERMISSIONS } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { AppError } from '../common/utils/phone.ts';
import { generateApiKey, generateWebhookSecret } from '../common/utils/crypto.ts';
import { ok } from '../common/utils/response.ts';
import { assertPermission, authenticateRequest } from '../common/middleware/auth.middleware.ts';

export const clientsRoutes = new Elysia({ prefix: '/api/v1/clients', tags: ['Aplikasi Klien & Webhook'] })
  .use(jwtPlugin)
  .get('/', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.CLIENT_VIEW);

    const clients = await prisma.apiClient.findMany({
      include: {
        defaultDevice: { select: { id: true, nama: true } },
        webhooks: { orderBy: { createdAt: 'desc' } }
      },
      orderBy: { createdAt: 'desc' }
    });

    return ok(
      clients.map((c) => ({
        id: c.id,
        nama: c.nama,
        deskripsi: c.deskripsi,
        apiKeyPrefix: c.apiKeyPrefix,
        defaultDeviceId: c.defaultDeviceId,
        defaultDeviceName: c.defaultDevice?.nama ?? null,
        rateLimitPerMinute: c.rateLimitPerMinute,
        allowedIps: c.allowedIps,
        isActive: c.isActive,
        lastUsedAt: c.lastUsedAt?.toISOString() ?? null,
        webhooks: c.webhooks.map((w) => ({
          id: w.id,
          apiClientId: w.apiClientId,
          url: w.url,
          events: Array.isArray(w.events) ? w.events : [],
          isActive: w.isActive,
          createdAt: w.createdAt.toISOString(),
          updatedAt: w.updatedAt.toISOString()
        })),
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString()
      }))
    );
  })
  .post(
    '/',
    async ({ request, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.CLIENT_MANAGE);

      const { plaintext, prefix, hash } = generateApiKey();
      const created = await prisma.apiClient.create({
        data: {
          nama: body.nama.trim(),
          deskripsi: body.deskripsi?.trim() || null,
          apiKeyPrefix: prefix,
          apiKeyHash: hash,
          defaultDeviceId: body.defaultDeviceId || null,
          rateLimitPerMinute: body.rateLimitPerMinute ?? 60,
          allowedIps: body.allowedIps?.trim() || null,
          isActive: body.isActive ?? true
        },
        include: { defaultDevice: { select: { nama: true } } }
      });

      set.status = 201;
      // FR-13: Tampilkan plaintext API Key hanya satu kali saat dibuat
      return ok(
        {
          id: created.id,
          nama: created.nama,
          deskripsi: created.deskripsi,
          apiKeyPrefix: created.apiKeyPrefix,
          apiKeyPlaintext: plaintext,
          defaultDeviceId: created.defaultDeviceId,
          defaultDeviceName: created.defaultDevice?.nama ?? null,
          rateLimitPerMinute: created.rateLimitPerMinute,
          allowedIps: created.allowedIps,
          isActive: created.isActive,
          lastUsedAt: null,
          webhooks: [],
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString()
        },
        'Aplikasi Klien berhasil dibuat. Simpan API Key sekarang karena hanya ditampilkan sekali.'
      );
    },
    {
      body: t.Object({
        nama: t.String({ minLength: 2, maxLength: 100 }),
        deskripsi: t.Optional(t.Nullable(t.String())),
        defaultDeviceId: t.Optional(t.Nullable(t.String())),
        rateLimitPerMinute: t.Optional(t.Number({ minimum: 1, maximum: 1000 })),
        allowedIps: t.Optional(t.Nullable(t.String())),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .put(
    '/:id',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.CLIENT_MANAGE);

      const existing = await prisma.apiClient.findUnique({ where: { id: params.id } });
      if (!existing) {
        throw new AppError('Aplikasi Klien tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }

      const updated = await prisma.apiClient.update({
        where: { id: params.id },
        data: {
          ...(body.nama !== undefined ? { nama: body.nama.trim() } : {}),
          ...(body.deskripsi !== undefined ? { deskripsi: body.deskripsi } : {}),
          ...(body.defaultDeviceId !== undefined ? { defaultDeviceId: body.defaultDeviceId } : {}),
          ...(body.rateLimitPerMinute !== undefined ? { rateLimitPerMinute: body.rateLimitPerMinute } : {}),
          ...(body.allowedIps !== undefined ? { allowedIps: body.allowedIps } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {})
        }
      });

      return ok(
        {
          ...updated,
          lastUsedAt: updated.lastUsedAt?.toISOString() ?? null,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString()
        },
        'Konfigurasi Aplikasi Klien berhasil diperbarui'
      );
    },
    {
      body: t.Object({
        nama: t.Optional(t.String({ minLength: 2, maxLength: 100 })),
        deskripsi: t.Optional(t.Nullable(t.String())),
        defaultDeviceId: t.Optional(t.Nullable(t.String())),
        rateLimitPerMinute: t.Optional(t.Number({ minimum: 1, maximum: 1000 })),
        allowedIps: t.Optional(t.Nullable(t.String())),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .post('/:id/rotate-key', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.CLIENT_ROTATE_KEY);

    const existing = await prisma.apiClient.findUnique({ where: { id: params.id } });
    if (!existing) {
      throw new AppError('Aplikasi Klien tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
    }

    const { plaintext, prefix, hash } = generateApiKey();
    await prisma.apiClient.update({
      where: { id: params.id },
      data: {
        apiKeyPrefix: prefix,
        apiKeyHash: hash
      }
    });

    return ok(
      {
        id: existing.id,
        apiKeyPrefix: prefix,
        apiKeyPlaintext: plaintext
      },
      'API Key berhasil dirotasi. Simpan kunci baru ini sekarang.'
    );
  })
  .delete('/:id', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.CLIENT_MANAGE);

    const existing = await prisma.apiClient.findUnique({ where: { id: params.id } });
    if (!existing) {
      throw new AppError('Aplikasi Klien tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
    }

    await prisma.apiClient.update({
      where: { id: params.id },
      data: { isActive: false }
    });

    return ok({ deactivated: true, id: params.id }, 'Aplikasi Klien berhasil dinonaktifkan');
  })

  // ============================================================
  // Webhook Config per ApiClient — FR-23
  // ============================================================
  .post(
    '/:id/webhooks',
    async ({ request, params, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.CLIENT_MANAGE);

      const client = await prisma.apiClient.findUnique({ where: { id: params.id } });
      if (!client) {
        throw new AppError('Aplikasi Klien tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }

      const secret = generateWebhookSecret();
      const created = await prisma.webhookConfig.create({
        data: {
          apiClientId: client.id,
          url: body.url.trim(),
          secretHash: secret.hash,
          signingSecret: secret.plaintext,
          events: body.events,
          isActive: body.isActive ?? true
        }
      });

      set.status = 201;
      return ok(
        {
          id: created.id,
          apiClientId: created.apiClientId,
          url: created.url,
          signingSecretPlaintext: secret.plaintext,
          events: created.events,
          isActive: created.isActive,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString()
        },
        'Konfigurasi Webhook berhasil ditambahkan. Simpan Signing Secret untuk verifikasi HMAC-SHA256.'
      );
    },
    {
      body: t.Object({
        url: t.String({ minLength: 8 }),
        events: t.Array(t.String(), { minItems: 1 }),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .put(
    '/:id/webhooks/:webhookId',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.CLIENT_MANAGE);

      const updated = await prisma.webhookConfig.update({
        where: { id: params.webhookId },
        data: {
          ...(body.url !== undefined ? { url: body.url.trim() } : {}),
          ...(body.events !== undefined ? { events: body.events } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {})
        }
      });

      return ok(
        {
          id: updated.id,
          apiClientId: updated.apiClientId,
          url: updated.url,
          events: updated.events,
          isActive: updated.isActive,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString()
        },
        'Webhook berhasil diperbarui'
      );
    },
    {
      body: t.Object({
        url: t.Optional(t.String({ minLength: 8 })),
        events: t.Optional(t.Array(t.String())),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .delete('/:id/webhooks/:webhookId', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.CLIENT_MANAGE);

    await prisma.webhookConfig.delete({ where: { id: params.webhookId } });
    return ok({ deleted: true, id: params.webhookId }, 'Webhook berhasil dihapus');
  });

