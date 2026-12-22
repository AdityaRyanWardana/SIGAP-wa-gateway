import { Elysia, t } from 'elysia';
import { ERROR_CODES, PERMISSIONS } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { AppError } from '../common/utils/phone.ts';
import { extractTemplateVariables, renderTemplateMessage } from '../common/utils/template.ts';
import { ok } from '../common/utils/response.ts';
import { assertPermission, authenticateRequest } from '../common/middleware/auth.middleware.ts';

export const templatesRoutes = new Elysia({ prefix: '/api/v1/templates', tags: ['Template Pesan'] })
  .use(jwtPlugin)
  .get('/', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.TEMPLATE_VIEW);

    const items = await prisma.messageTemplate.findMany({
      orderBy: { createdAt: 'desc' }
    });

    return ok(
      items.map((tpl) => ({
        id: tpl.id,
        kode: tpl.kode,
        nama: tpl.nama,
        isiPesan: tpl.isiPesan,
        variabel: Array.isArray(tpl.variabel) ? tpl.variabel : [],
        isActive: tpl.isActive,
        createdById: tpl.createdById,
        createdAt: tpl.createdAt.toISOString(),
        updatedAt: tpl.updatedAt.toISOString()
      }))
    );
  })
  .post(
    '/',
    async ({ request, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.TEMPLATE_MANAGE);

      const kode = body.kode.trim().toUpperCase().replace(/\s+/g, '_');
      const exists = await prisma.messageTemplate.findUnique({ where: { kode } });
      if (exists) {
        throw new AppError(`Kode template "${kode}" sudah digunakan.`, 409, ERROR_CODES.CONFLICT);
      }

      const variabel = extractTemplateVariables(body.isiPesan);
      const created = await prisma.messageTemplate.create({
        data: {
          kode,
          nama: body.nama.trim(),
          isiPesan: body.isiPesan,
          variabel,
          isActive: body.isActive ?? true,
          createdById: authUser.id
        }
      });

      set.status = 201;
      return ok(
        {
          ...created,
          variabel,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString()
        },
        'Template pesan berhasil ditambahkan'
      );
    },
    {
      body: t.Object({
        kode: t.String({ minLength: 2, maxLength: 64 }),
        nama: t.String({ minLength: 2, maxLength: 120 }),
        isiPesan: t.String({ minLength: 1, maxLength: 4096 }),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .put(
    '/:id',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.TEMPLATE_MANAGE);

      const existing = await prisma.messageTemplate.findUnique({ where: { id: params.id } });
      if (!existing) {
        throw new AppError('Template pesan tidak ditemukan.', 404, ERROR_CODES.TEMPLATE_NOT_FOUND);
      }

      const nextIsiPesan = body.isiPesan ?? existing.isiPesan;
      const variabel = extractTemplateVariables(nextIsiPesan);

      const updated = await prisma.messageTemplate.update({
        where: { id: params.id },
        data: {
          ...(body.nama !== undefined ? { nama: body.nama.trim() } : {}),
          ...(body.isiPesan !== undefined ? { isiPesan: body.isiPesan, variabel } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {})
        }
      });

      return ok(
        {
          ...updated,
          variabel,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString()
        },
        'Template pesan berhasil diperbarui'
      );
    },
    {
      body: t.Object({
        nama: t.Optional(t.String({ minLength: 2, maxLength: 120 })),
        isiPesan: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .delete('/:id', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.TEMPLATE_MANAGE);

    const existing = await prisma.messageTemplate.findUnique({
      where: { id: params.id },
      include: { _count: { select: { messages: true } } }
    });
    if (!existing) {
      throw new AppError('Template pesan tidak ditemukan.', 404, ERROR_CODES.TEMPLATE_NOT_FOUND);
    }

    // FR-17: Cegah hapus permanen jika masih dirujuk oleh riwayat notifikasi
    if (existing._count.messages > 0) {
      throw new AppError(
        'Template masih dirujuk oleh riwayat notifikasi. Nonaktifkan template (isActive = false) sebagai gantinya.',
        409,
        ERROR_CODES.TEMPLATE_HAS_HISTORY
      );
    }

    await prisma.messageTemplate.delete({ where: { id: params.id } });
    return ok({ deleted: true, id: params.id }, 'Template pesan berhasil dihapus');
  })
  .post(
    '/preview',
    async ({ request, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.TEMPLATE_VIEW);

      const variables = extractTemplateVariables(body.isiPesan);
      const rendered = renderTemplateMessage(body.isiPesan, body.values ?? {});
      return ok({ variables, rendered }, 'Pratinjau template berhasil dibuat');
    },
    {
      body: t.Object({
        isiPesan: t.String(),
        values: t.Optional(t.Record(t.String(), t.Union([t.String(), t.Number()])))
      })
    }
  );

