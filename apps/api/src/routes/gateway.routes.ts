import { Elysia, t } from 'elysia';
import { ERROR_CODES } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { waEngine } from '../plugins/wa-engine.plugin.ts';
import { waConfig } from '../config/wa.config.ts';
import { AppError, normalizePhoneNumber } from '../common/utils/phone.ts';
import { renderTemplateMessage } from '../common/utils/template.ts';
import { ok, serializeBigInt } from '../common/utils/response.ts';
import { authenticateApiKey } from '../common/middleware/api-key.middleware.ts';

async function resolveDeviceForClient(requestedDeviceId: string | undefined, defaultDeviceId: string | null) {
  const targetId = requestedDeviceId || defaultDeviceId;
  if (targetId) {
    const device = await prisma.waDevice.findFirst({ where: { id: targetId, isActive: true } });
    if (!device) {
      throw new AppError('Perangkat WhatsApp tidak ditemukan atau tidak aktif.', 404, ERROR_CODES.DEVICE_NOT_FOUND);
    }
    return device;
  }

  const fallback = await prisma.waDevice.findFirst({
    where: { isActive: true, status: 'connected' },
    orderBy: { createdAt: 'asc' }
  });
  if (!fallback) {
    throw new AppError(
      'Tidak ada perangkat WhatsApp yang aktif dan terhubung. Tentukan deviceId atau atur defaultDeviceId.',
      400,
      ERROR_CODES.DEVICE_NOT_CONNECTED
    );
  }
  return fallback;
}

function validateMediaSize(mediaBase64?: string) {
  if (!mediaBase64) return;
  const raw = mediaBase64.includes(',') ? (mediaBase64.split(',')[1] ?? '') : mediaBase64;
  const approxBytes = Math.ceil((raw.length * 3) / 4);
  const maxBytes = waConfig.maxMediaSizeMb * 1024 * 1024;
  if (approxBytes > maxBytes) {
    throw new AppError(
      `Ukuran lampiran media melebihi batas maksimal ${waConfig.maxMediaSizeMb} MB.`,
      413,
      ERROR_CODES.MEDIA_TOO_LARGE
    );
  }
}

export const gatewayRoutes = new Elysia({ prefix: '/api/v1/gateway', tags: ['External Gateway API'] })
  .post(
    '/send',
    async ({ request, body, server, set }) => {
      const ip = server?.requestIP(request)?.address ?? null;
      const { client } = await authenticateApiKey(request, ip);

      const recipientPhone = normalizePhoneNumber(body.to);
      const device = await resolveDeviceForClient(body.deviceId, client.defaultDeviceId);
      validateMediaSize(body.mediaBase64);

      let finalContent = body.message ?? '';
      let templateId: string | null = null;

      if (body.templateCode) {
        const tpl = await prisma.messageTemplate.findFirst({
          where: { kode: body.templateCode.trim().toUpperCase(), isActive: true }
        });
        if (!tpl) {
          throw new AppError(
            `Template dengan kode "${body.templateCode}" tidak ditemukan atau tidak aktif.`,
            404,
            ERROR_CODES.TEMPLATE_NOT_FOUND
          );
        }
        templateId = tpl.id;
        finalContent = renderTemplateMessage(tpl.isiPesan, body.variables ?? {});
      }

      if (!finalContent.trim() && !body.mediaUrl && !body.mediaBase64) {
        throw new AppError(
          'Isi pesan (message/templateCode) atau lampiran media wajib diisi.',
          400,
          ERROR_CODES.VALIDATION_ERROR
        );
      }

      const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
      if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
        throw new AppError('Format scheduledAt tidak valid (gunakan ISO-8601).', 400, ERROR_CODES.VALIDATION_ERROR);
      }

      const mediaPayload = body.mediaBase64
        ? body.mediaBase64.startsWith('data:')
          ? body.mediaBase64
          : `data:application/octet-stream;base64,${body.mediaBase64}`
        : body.mediaUrl ?? null;

      const created = await prisma.notificationMessage.create({
        data: {
          deviceId: device.id,
          apiClientId: client.id,
          templateId,
          recipientPhone,
          messageType: body.messageType ?? (mediaPayload ? 'document' : 'text'),
          content: finalContent,
          mediaUrl: mediaPayload,
          mediaFilename: body.mediaFilename ?? null,
          status: 'queued',
          priority: body.priority ?? 'normal',
          maxRetries: waConfig.maxRetries,
          scheduledAt,
          externalRefId: body.externalRefId ?? null
        }
      });

      await prisma.messageLog.create({
        data: {
          messageId: created.id,
          status: 'queued',
          detail: `Diterima dari Aplikasi Klien "${client.nama}"`
        }
      });

      set.status = 202;
      return ok(
        {
          messageId: created.id,
          status: created.status,
          recipientPhone: created.recipientPhone,
          scheduledAt: (created.scheduledAt ?? created.createdAt).toISOString()
        },
        'Notifikasi berhasil masuk antrean pengiriman'
      );
    },
    {
      body: t.Object({
        deviceId: t.Optional(t.String()),
        to: t.String({ minLength: 8 }),
        message: t.Optional(t.String()),
        templateCode: t.Optional(t.String()),
        variables: t.Optional(t.Record(t.String(), t.Union([t.String(), t.Number()]))),
        messageType: t.Optional(t.Union([t.Literal('text'), t.Literal('image'), t.Literal('document')])),
        mediaUrl: t.Optional(t.String()),
        mediaBase64: t.Optional(t.String()),
        mediaFilename: t.Optional(t.String()),
        priority: t.Optional(t.Union([t.Literal('normal'), t.Literal('high')])),
        scheduledAt: t.Optional(t.String()),
        externalRefId: t.Optional(t.String())
      })
    }
  )
  .post(
    '/send-bulk',
    async ({ request, body, server, set }) => {
      const ip = server?.requestIP(request)?.address ?? null;
      const { client } = await authenticateApiKey(request, ip);

      if (body.recipients.length === 0) {
        throw new AppError('Daftar penerima (recipients) tidak boleh kosong.', 400, ERROR_CODES.VALIDATION_ERROR);
      }
      if (body.recipients.length > waConfig.maxBulkRecipients) {
        throw new AppError(
          `Pengiriman massal dibatasi maksimal ${waConfig.maxBulkRecipients} penerima per permintaan.`,
          400,
          ERROR_CODES.BULK_LIMIT_EXCEEDED
        );
      }

      const device = await resolveDeviceForClient(body.deviceId, client.defaultDeviceId);
      let templateRecord: { id: string; isiPesan: string } | null = null;

      if (body.templateCode) {
        const tpl = await prisma.messageTemplate.findFirst({
          where: { kode: body.templateCode.trim().toUpperCase(), isActive: true }
        });
        if (!tpl) {
          throw new AppError(
            `Template "${body.templateCode}" tidak ditemukan.`,
            404,
            ERROR_CODES.TEMPLATE_NOT_FOUND
          );
        }
        templateRecord = { id: tpl.id, isiPesan: tpl.isiPesan };
      }

      const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
      const results: Array<{ messageId: string; recipientPhone: string; status: string }> = [];

      for (const item of body.recipients) {
        const recipientPhone = normalizePhoneNumber(item.to);
        const content = templateRecord
          ? renderTemplateMessage(templateRecord.isiPesan, item.variables ?? {})
          : (body.message ?? '');

        const created = await prisma.notificationMessage.create({
          data: {
            deviceId: device.id,
            apiClientId: client.id,
            templateId: templateRecord?.id ?? null,
            recipientPhone,
            messageType: 'text',
            content,
            status: 'queued',
            priority: body.priority ?? 'normal',
            maxRetries: waConfig.maxRetries,
            scheduledAt,
            externalRefId: item.externalRefId ?? null
          }
        });

        results.push({
          messageId: created.id,
          recipientPhone: created.recipientPhone,
          status: created.status
        });
      }

      set.status = 202;
      return ok(
        {
          totalQueued: results.length,
          messages: results
        },
        `${results.length} notifikasi massal berhasil masuk antrean pengiriman`
      );
    },
    {
      body: t.Object({
        deviceId: t.Optional(t.String()),
        recipients: t.Array(
          t.Object({
            to: t.String({ minLength: 8 }),
            variables: t.Optional(t.Record(t.String(), t.Union([t.String(), t.Number()]))),
            externalRefId: t.Optional(t.String())
          })
        ),
        message: t.Optional(t.String()),
        templateCode: t.Optional(t.String()),
        priority: t.Optional(t.Union([t.Literal('normal'), t.Literal('high')])),
        scheduledAt: t.Optional(t.String())
      })
    }
  )
  .get('/messages/:id', async ({ request, params, server }) => {
    const ip = server?.requestIP(request)?.address ?? null;
    const { client } = await authenticateApiKey(request, ip);

    const msg = await prisma.notificationMessage.findFirst({
      where: { id: params.id, apiClientId: client.id },
      include: { logs: { orderBy: { createdAt: 'asc' } } }
    });

    if (!msg) {
      throw new AppError('Pesan tidak ditemukan untuk klien ini.', 404, ERROR_CODES.NOT_FOUND);
    }

    return ok(
      serializeBigInt({
        messageId: msg.id,
        status: msg.status,
        recipientPhone: msg.recipientPhone,
        priority: msg.priority,
        retryCount: msg.retryCount,
        sentAt: msg.sentAt?.toISOString() ?? null,
        lastError: msg.lastError,
        externalRefId: msg.externalRefId,
        logs: msg.logs
      })
    );
  })
  .post('/messages/:id/cancel', async ({ request, params, server }) => {
    const ip = server?.requestIP(request)?.address ?? null;
    const { client } = await authenticateApiKey(request, ip);

    // Q2: Cancel atomik berbasis kondisi status 'queued'
    const result = await prisma.notificationMessage.updateMany({
      where: { id: params.id, apiClientId: client.id, status: 'queued' },
      data: { status: 'cancelled' }
    });

    if (result.count === 0) {
      const exists = await prisma.notificationMessage.findFirst({
        where: { id: params.id, apiClientId: client.id },
        select: { status: true }
      });
      if (!exists) {
        throw new AppError('Pesan tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }
      throw new AppError(
        `Pesan sudah berstatus ${exists.status} dan tidak dapat dibatalkan.`,
        400,
        ERROR_CODES.MESSAGE_NOT_CANCELLABLE
      );
    }

    await prisma.messageLog.create({
      data: {
        messageId: params.id,
        status: 'cancelled',
        detail: `Dibatalkan melalui REST API oleh klien "${client.nama}"`
      }
    });

    return ok({ messageId: params.id, status: 'cancelled' }, 'Pesan berhasil dibatalkan');
  })
  .get('/devices/status', async ({ request, server }) => {
    const ip = server?.requestIP(request)?.address ?? null;
    const { client } = await authenticateApiKey(request, ip);

    const devices = await prisma.waDevice.findMany({
      where: {
        isActive: true,
        ...(client.defaultDeviceId ? { id: client.defaultDeviceId } : {})
      },
      orderBy: { createdAt: 'asc' }
    });

    return ok(
      devices.map((d) => {
        const runtime = waEngine.getDeviceRuntime(d.id);
        return {
          deviceId: d.id,
          nama: d.nama,
          nomorWa: d.nomorWa,
          status: runtime.status ?? d.status,
          lastConnectedAt: d.lastConnectedAt?.toISOString() ?? null
        };
      })
    );
  });

