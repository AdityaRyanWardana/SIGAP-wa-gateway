import crypto from 'node:crypto';
import { Elysia, t } from 'elysia';
import { ERROR_CODES, PERMISSIONS } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { waEngine } from '../plugins/wa-engine.plugin.ts';
import { waConfig } from '../config/wa.config.ts';
import { AppError, normalizePhoneNumber } from '../common/utils/phone.ts';
import { ok } from '../common/utils/response.ts';
import { assertPermission, authenticateRequest } from '../common/middleware/auth.middleware.ts';

export const devicesRoutes = new Elysia({ prefix: '/api/v1/devices', tags: ['Perangkat WA'] })
  .use(jwtPlugin)
  .get('/', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.DEVICE_VIEW);

    const devices = await prisma.waDevice.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            messages: { where: { status: 'queued' } }
          }
        }
      }
    });

    return ok(
      devices.map((d) => {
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
          qrCode: runtime.qrCode,
          pairingCode: runtime.pairingCode,
          queuedCount: d._count.messages,
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString()
        };
      })
    );
  })
  .post(
    '/',
    async ({ request, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DEVICE_MANAGE);

      const sessionKey = `wa_${crypto.randomBytes(8).toString('hex')}`;
      const device = await prisma.waDevice.create({
        data: {
          nama: body.nama.trim(),
          nomorWa: body.nomorWa?.trim() || null,
          sessionKey,
          status: 'disconnected',
          delayMinMs: body.delayMinMs ?? waConfig.defaultDelayMinMs,
          delayMaxMs: body.delayMaxMs ?? waConfig.defaultDelayMaxMs,
          maxPerMinute: body.maxPerMinute ?? 15,
          isActive: body.isActive ?? true,
          createdById: authUser.id
        }
      });

      set.status = 201;
      return ok(
        {
          ...device,
          lastConnectedAt: null,
          createdAt: device.createdAt.toISOString(),
          updatedAt: device.updatedAt.toISOString()
        },
        'Perangkat WhatsApp berhasil ditambahkan'
      );
    },
    {
      body: t.Object({
        nama: t.String({ minLength: 2, maxLength: 100 }),
        nomorWa: t.Optional(t.Nullable(t.String())),
        delayMinMs: t.Optional(t.Number({ minimum: 500, maximum: 60000 })),
        delayMaxMs: t.Optional(t.Number({ minimum: 500, maximum: 120000 })),
        maxPerMinute: t.Optional(t.Number({ minimum: 1, maximum: 120 })),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .put(
    '/:id',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DEVICE_MANAGE);

      const existing = await prisma.waDevice.findUnique({ where: { id: params.id } });
      if (!existing) {
        throw new AppError('Perangkat WhatsApp tidak ditemukan.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
      }

      const updated = await prisma.waDevice.update({
        where: { id: params.id },
        data: {
          ...(body.nama !== undefined ? { nama: body.nama.trim() } : {}),
          ...(body.nomorWa !== undefined ? { nomorWa: body.nomorWa } : {}),
          ...(body.delayMinMs !== undefined ? { delayMinMs: body.delayMinMs } : {}),
          ...(body.delayMaxMs !== undefined ? { delayMaxMs: body.delayMaxMs } : {}),
          ...(body.maxPerMinute !== undefined ? { maxPerMinute: body.maxPerMinute } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {})
        }
      });

      return ok(
        {
          ...updated,
          lastConnectedAt: updated.lastConnectedAt?.toISOString() ?? null,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString()
        },
        'Pengaturan perangkat berhasil diperbarui'
      );
    },
    {
      body: t.Object({
        nama: t.Optional(t.String({ minLength: 2, maxLength: 100 })),
        nomorWa: t.Optional(t.Nullable(t.String())),
        delayMinMs: t.Optional(t.Number({ minimum: 500, maximum: 60000 })),
        delayMaxMs: t.Optional(t.Number({ minimum: 500, maximum: 120000 })),
        maxPerMinute: t.Optional(t.Number({ minimum: 1, maximum: 120 })),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .delete('/:id', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.DEVICE_MANAGE);

    const existing = await prisma.waDevice.findUnique({
      where: { id: params.id },
      include: { _count: { select: { messages: true } } }
    });
    if (!existing) {
      throw new AppError('Perangkat tidak ditemukan.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
    }

    // SRS 4.2: Cegah hapus permanen jika memiliki riwayat pesan
    if (existing._count.messages > 0) {
      throw new AppError(
        'Perangkat memiliki riwayat pengiriman pesan. Gunakan penonaktifan (isActive = false).',
        409,
        ERROR_CODES.DEVICE_HAS_HISTORY
      );
    }

    await waEngine.disconnectDevice(existing.id, true);
    await prisma.waDevice.delete({ where: { id: existing.id } });
    return ok({ deleted: true, id: existing.id }, 'Perangkat berhasil dihapus');
  })
  .post(
    '/:id/connect',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DEVICE_MANAGE);

      const device = await prisma.waDevice.findUnique({ where: { id: params.id } });
      if (!device) {
        throw new AppError('Perangkat tidak ditemukan.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
      }

      const pairingPhone = body?.pairingPhone ? normalizePhoneNumber(body.pairingPhone) : undefined;
      void waEngine.connectDevice(device.id, pairingPhone);

      return ok(
        { deviceId: device.id, status: 'connecting' },
        'Inisiasi koneksi WhatsApp dimulai. Tunggu QR Code atau Pairing Code.'
      );
    },
    {
      body: t.Optional(
        t.Object({
          pairingPhone: t.Optional(t.String())
        })
      )
    }
  )
  .post('/:id/reconnect', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.DEVICE_MANAGE);

    const device = await prisma.waDevice.findUnique({ where: { id: params.id } });
    if (!device) {
      throw new AppError('Perangkat tidak ditemukan.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
    }

    waEngine.resetReconnectAttempts(device.id);
    void waEngine.connectDevice(device.id);
    return ok({ deviceId: device.id, status: 'connecting' }, 'Menyambungkan ulang perangkat...');
  })
  .post('/:id/disconnect', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.DEVICE_MANAGE);

    const device = await prisma.waDevice.findUnique({ where: { id: params.id } });
    if (!device) {
      throw new AppError('Perangkat tidak ditemukan.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
    }

    await waEngine.disconnectDevice(device.id, true);
    return ok({ deviceId: device.id, status: 'disconnected' }, 'Sesi perangkat berhasil diputuskan dan dibersihkan');
  })
  .post(
    '/:id/test-send',
    async ({ request, params, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.DEVICE_TEST_SEND);

      const device = await prisma.waDevice.findUnique({ where: { id: params.id } });
      if (!device) {
        throw new AppError('Perangkat tidak ditemukan.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
      }

      if (device.status !== 'connected') {
        throw new AppError(
          'Perangkat belum berstatus connected. Hubungkan perangkat terlebih dahulu.',
          400,
          ERROR_CODES.DEVICE_NOT_CONNECTED
        );
      }

      const recipientPhone = normalizePhoneNumber(body.to);
      const created = await prisma.notificationMessage.create({
        data: {
          deviceId: device.id,
          recipientPhone,
          messageType: 'text',
          content: body.message.trim(),
          status: 'queued',
          priority: 'high',
          maxRetries: waConfig.maxRetries,
          externalRefId: `TEST-${Date.now()}`
        }
      });

      await prisma.messageLog.create({
        data: {
          messageId: created.id,
          status: 'queued',
          detail: `Uji kirim pesan oleh ${authUser.email}`
        }
      });

      set.status = 202;
      return ok(
        {
          messageId: created.id,
          status: created.status,
          recipientPhone: created.recipientPhone,
          scheduledAt: created.createdAt.toISOString()
        },
        'Pesan uji coba berhasil masuk antrean pengiriman'
      );
    },
    {
      body: t.Object({
        to: t.String({ minLength: 8 }),
        message: t.String({ minLength: 1, maxLength: 4096 })
      })
    }
  );

