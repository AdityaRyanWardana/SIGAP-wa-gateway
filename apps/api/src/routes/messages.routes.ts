import { Elysia, t } from 'elysia';
import * as XLSX from 'xlsx';
import { ERROR_CODES, PERMISSIONS } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { AppError } from '../common/utils/phone.ts';
import { ok, okList, serializeBigInt } from '../common/utils/response.ts';
import { assertPermission, authenticateRequest } from '../common/middleware/auth.middleware.ts';

function buildMessageWhere(query: {
  search?: string;
  deviceId?: string;
  apiClientId?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  const createdAtFilter: { gte?: Date; lte?: Date } = {};
  if (query.dateFrom) createdAtFilter.gte = new Date(query.dateFrom);
  if (query.dateTo) {
    const end = new Date(query.dateTo);
    end.setHours(23, 59, 59, 999);
    createdAtFilter.lte = end;
  }

  return {
    ...(query.search?.trim()
      ? {
          OR: [
            { recipientPhone: { contains: query.search.trim() } },
            { content: { contains: query.search.trim() } },
            { externalRefId: { contains: query.search.trim() } }
          ]
        }
      : {}),
    ...(query.deviceId ? { deviceId: query.deviceId } : {}),
    ...(query.apiClientId ? { apiClientId: query.apiClientId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {})
  };
}

export const messagesRoutes = new Elysia({ prefix: '/api/v1/messages', tags: ['Notifikasi & Log'] })
  .use(jwtPlugin)
  .get(
    '/',
    async ({ request, query, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.NOTIFIKASI_VIEW);

      const page = Math.max(1, Number(query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
      const where = buildMessageWhere(query);

      const [total, items] = await Promise.all([
        prisma.notificationMessage.count({ where }),
        prisma.notificationMessage.findMany({
          where,
          include: {
            device: { select: { nama: true } },
            apiClient: { select: { nama: true } },
            template: { select: { kode: true } }
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit
        })
      ]);

      return okList(
        items.map((m) => ({
          id: m.id,
          deviceId: m.deviceId,
          deviceName: m.device.nama,
          apiClientId: m.apiClientId,
          apiClientName: m.apiClient?.nama ?? 'Web Panel',
          templateId: m.templateId,
          templateCode: m.template?.kode ?? null,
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
        {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit))
        }
      );
    },
    {
      query: t.Object({
        page: t.Optional(t.String()),
        limit: t.Optional(t.String()),
        search: t.Optional(t.String()),
        deviceId: t.Optional(t.String()),
        apiClientId: t.Optional(t.String()),
        status: t.Optional(t.String()),
        dateFrom: t.Optional(t.String()),
        dateTo: t.Optional(t.String())
      })
    }
  )
  .get(
    '/export',
    async ({ request, query, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.NOTIFIKASI_EXPORT);

      const format = query.format === 'xlsx' ? 'xlsx' : 'csv';
      const where = buildMessageWhere(query);

      const rows = await prisma.notificationMessage.findMany({
        where,
        include: {
          device: { select: { nama: true } },
          apiClient: { select: { nama: true } }
        },
        orderBy: { createdAt: 'desc' },
        take: 5000
      });

      const exportData = rows.map((r) => ({
        ID: r.id,
        WaktuDibuat: r.createdAt.toISOString(),
        Perangkat: r.device.nama,
        AplikasiKlien: r.apiClient?.nama ?? 'Web Panel',
        NomorTujuan: r.recipientPhone,
        Tipe: r.messageType,
        Prioritas: r.priority,
        Status: r.status,
        Retry: `${r.retryCount}/${r.maxRetries}`,
        RefEksternal: r.externalRefId ?? '',
        WaktuKirim: r.sentAt?.toISOString() ?? '',
        ErrorTerakhir: r.lastError ?? '',
        IsiPesan: r.content
      }));

      const dateTag = new Date().toISOString().slice(0, 10);

      if (format === 'xlsx') {
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Log Notifikasi');
        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
        set.headers['Content-Type'] =
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        set.headers['Content-Disposition'] = `attachment; filename="sigap-log-pesan-${dateTag}.xlsx"`;
        return new Response(new Uint8Array(buf));
      }

      const ws = XLSX.utils.json_to_sheet(exportData);
      const csv = XLSX.utils.sheet_to_csv(ws);
      set.headers['Content-Type'] = 'text/csv; charset=utf-8';
      set.headers['Content-Disposition'] = `attachment; filename="sigap-log-pesan-${dateTag}.csv"`;
      return csv;
    },
    {
      query: t.Object({
        format: t.Optional(t.String()),
        search: t.Optional(t.String()),
        deviceId: t.Optional(t.String()),
        apiClientId: t.Optional(t.String()),
        status: t.Optional(t.String()),
        dateFrom: t.Optional(t.String()),
        dateTo: t.Optional(t.String())
      })
    }
  )
  .get('/:id', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.NOTIFIKASI_VIEW);

    const msg = await prisma.notificationMessage.findUnique({
      where: { id: params.id },
      include: {
        device: { select: { nama: true, nomorWa: true } },
        apiClient: { select: { nama: true } },
        template: { select: { kode: true, nama: true } },
        logs: { orderBy: { createdAt: 'asc' } },
        webhookDeliveries: { orderBy: { createdAt: 'desc' } }
      }
    });

    if (!msg) {
      throw new AppError('Pesan notifikasi tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
    }

    return ok(
      serializeBigInt({
        ...msg,
        deviceName: msg.device.nama,
        apiClientName: msg.apiClient?.nama ?? 'Web Panel',
        templateCode: msg.template?.kode ?? null,
        scheduledAt: msg.scheduledAt?.toISOString() ?? null,
        nextRetryAt: msg.nextRetryAt?.toISOString() ?? null,
        sentAt: msg.sentAt?.toISOString() ?? null,
        createdAt: msg.createdAt.toISOString(),
        updatedAt: msg.updatedAt.toISOString()
      })
    );
  })
  .post('/:id/retry', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.NOTIFIKASI_MANAGE);

    // Q2: Update atomik berbasis kondisi status 'failed'
    const result = await prisma.notificationMessage.updateMany({
      where: { id: params.id, status: 'failed' },
      data: {
        status: 'queued',
        retryCount: 0,
        nextRetryAt: null,
        lastError: null
      }
    });

    if (result.count === 0) {
      const exists = await prisma.notificationMessage.findUnique({
        where: { id: params.id },
        select: { status: true }
      });
      if (!exists) {
        throw new AppError('Pesan tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }
      throw new AppError(
        `Pesan sudah berstatus ${exists.status} dan tidak dapat di-retry secara manual.`,
        400,
        ERROR_CODES.MESSAGE_NOT_RETRYABLE
      );
    }

    await prisma.messageLog.create({
      data: {
        messageId: params.id,
        status: 'queued',
        detail: `Retry manual dipicu oleh ${authUser.email}`
      }
    });

    return ok({ id: params.id, status: 'queued' }, 'Pesan dijadwalkan ulang untuk dikirim');
  })
  .post('/:id/cancel', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.NOTIFIKASI_MANAGE);

    // Q2: Cancel atomik berbasis kondisi status 'queued' (mencegah race dengan worker)
    const result = await prisma.notificationMessage.updateMany({
      where: { id: params.id, status: 'queued' },
      data: { status: 'cancelled' }
    });

    if (result.count === 0) {
      const exists = await prisma.notificationMessage.findUnique({
        where: { id: params.id },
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
        detail: `Dibatalkan melalui Web Panel oleh ${authUser.email}`
      }
    });

    return ok({ id: params.id, status: 'cancelled' }, 'Pesan dalam antrean berhasil dibatalkan');
  });

