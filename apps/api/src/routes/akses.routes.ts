import { Elysia, t } from 'elysia';
import bcrypt from 'bcryptjs';
import { ERROR_CODES, PERMISSIONS, SUPER_ADMIN_ROLE_NAME } from '@wa-gateway/shared';
import { prisma } from '../plugins/database.ts';
import { jwtPlugin } from '../plugins/jwt.ts';
import { appConfig } from '../config/app.ts';
import { AppError } from '../common/utils/phone.ts';
import { generateStrongPassword } from '../common/utils/crypto.ts';
import { ok, okList } from '../common/utils/response.ts';
import {
  assertPermission,
  authenticateRequest,
  invalidateUserActiveCache,
  invalidateUsersCache
} from '../common/middleware/auth.middleware.ts';

export const aksesRoutes = new Elysia({ prefix: '/api/v1/akses', tags: ['Akses & RBAC'] })
  .use(jwtPlugin)
  // ============================================================
  // Pengguna (/api/v1/akses/pengguna) — FR-04
  // ============================================================
  .get(
    '/pengguna',
    async ({ request, query, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.AKSES_VIEW);

      const page = Math.max(1, Number(query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
      const search = query.search?.trim();
      const roleId = query.roleId ? Number(query.roleId) : undefined;
      const isActive =
        query.status === 'active' ? true : query.status === 'inactive' ? false : undefined;

      const where = {
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { email: { contains: search } }
              ]
            }
          : {}),
        ...(roleId ? { roleId } : {}),
        ...(isActive !== undefined ? { isActive } : {})
      };

      const [total, items] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({
          where,
          include: { role: true },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit
        })
      ]);

      return okList(
        items.map((u) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          roleId: u.roleId,
          roleName: u.role?.nama ?? null,
          isActive: u.isActive,
          tokenVersion: u.tokenVersion,
          failedAttempts: u.failedAttempts,
          lockedUntil: u.lockedUntil?.toISOString() ?? null,
          createdAt: u.createdAt.toISOString(),
          updatedAt: u.updatedAt.toISOString()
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
        roleId: t.Optional(t.String()),
        status: t.Optional(t.String())
      })
    }
  )
  .get('/generate-password', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.AKSES_USER_MANAGE);
    return ok({ password: generateStrongPassword(12) }, 'Kata sandi kuat berhasil dibuat');
  })
  .post(
    '/pengguna',
    async ({ request, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.AKSES_USER_MANAGE);

      const email = body.email.trim().toLowerCase();
      const exists = await prisma.user.findUnique({ where: { email } });
      if (exists) {
        throw new AppError('Email pengguna sudah terdaftar.', 409, ERROR_CODES.CONFLICT);
      }

      const passwordHash = await bcrypt.hash(body.password, appConfig.bcryptSaltRounds);
      const created = await prisma.user.create({
        data: {
          email,
          name: body.name.trim(),
          password: passwordHash,
          roleId: body.roleId ?? null,
          isActive: body.isActive ?? true
        },
        include: { role: true }
      });

      set.status = 201;
      return ok(
        {
          id: created.id,
          email: created.email,
          name: created.name,
          roleId: created.roleId,
          roleName: created.role?.nama ?? null,
          isActive: created.isActive,
          tokenVersion: created.tokenVersion,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString()
        },
        'Pengguna berhasil ditambahkan'
      );
    },
    {
      body: t.Object({
        email: t.String({ format: 'email' }),
        name: t.String({ minLength: 2, maxLength: 120 }),
        password: t.String({ minLength: 8 }),
        roleId: t.Optional(t.Nullable(t.Number())),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .put(
    '/pengguna/:id',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.AKSES_USER_MANAGE);

      const target = await prisma.user.findUnique({ where: { id: params.id } });
      if (!target) {
        throw new AppError('Pengguna tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }

      // FR-04: Proteksi akun Super Admin (ADMIN_EMAIL)
      if (target.email.toLowerCase() === appConfig.adminEmail && body.isActive === false) {
        throw new AppError(
          'Akun Super Admin utama tidak dapat dinonaktifkan.',
          403,
          ERROR_CODES.SUPER_ADMIN_PROTECTED
        );
      }

      const roleChanged = body.roleId !== undefined && body.roleId !== target.roleId;
      const deactivated = body.isActive === false && target.isActive;

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: {
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.roleId !== undefined ? { roleId: body.roleId } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          ...(roleChanged || deactivated ? { tokenVersion: { increment: 1 } } : {})
        },
        include: { role: true }
      });

      invalidateUserActiveCache(target.id);

      return ok(
        {
          id: updated.id,
          email: updated.email,
          name: updated.name,
          roleId: updated.roleId,
          roleName: updated.role?.nama ?? null,
          isActive: updated.isActive,
          tokenVersion: updated.tokenVersion,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString()
        },
        'Data pengguna berhasil diperbarui'
      );
    },
    {
      body: t.Object({
        name: t.Optional(t.String({ minLength: 2, maxLength: 120 })),
        roleId: t.Optional(t.Nullable(t.Number())),
        isActive: t.Optional(t.Boolean())
      })
    }
  )
  .post(
    '/pengguna/:id/reset-password',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.AKSES_USER_MANAGE);

      const target = await prisma.user.findUnique({ where: { id: params.id } });
      if (!target) {
        throw new AppError('Pengguna tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }

      const newPassword = body.password?.trim() || generateStrongPassword(12);
      const passwordHash = await bcrypt.hash(newPassword, appConfig.bcryptSaltRounds);

      await prisma.user.update({
        where: { id: target.id },
        data: {
          password: passwordHash,
          tokenVersion: { increment: 1 },
          failedAttempts: 0,
          lockedUntil: null
        }
      });

      invalidateUserActiveCache(target.id);

      return ok(
        { userId: target.id, temporaryPassword: newPassword },
        'Kata sandi berhasil direset dan sesi pengguna telah diinvalidasi'
      );
    },
    {
      body: t.Object({
        password: t.Optional(t.String({ minLength: 8 }))
      })
    }
  )

  // ============================================================
  // Peran & Akses Dinamis (/api/v1/akses/peran) — FR-05 & FR-05a
  // ============================================================
  .get('/peran', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.AKSES_VIEW);

    const roles = await prisma.role.findMany({
      include: {
        _count: { select: { users: true } },
        permissions: { include: { permission: true } }
      },
      orderBy: { id: 'asc' }
    });

    return ok(
      roles.map((r) => ({
        id: r.id,
        nama: r.nama,
        deskripsi: r.deskripsi,
        isSystem: r.nama === SUPER_ADMIN_ROLE_NAME,
        userCount: r._count.users,
        permissions: r.permissions.map((rp) => ({
          id: rp.permission.id,
          kode: rp.permission.kode,
          nama: rp.permission.nama,
          grup: rp.permission.grup,
          deskripsi: rp.permission.deskripsi
        }))
      }))
    );
  })
  .post(
    '/peran',
    async ({ request, body, jwt, set }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.AKSES_ROLE_MANAGE);

      const exists = await prisma.role.findUnique({ where: { nama: body.nama.trim() } });
      if (exists) {
        throw new AppError('Nama peran sudah digunakan.', 409, ERROR_CODES.CONFLICT);
      }

      const created = await prisma.role.create({
        data: {
          nama: body.nama.trim(),
          deskripsi: body.deskripsi?.trim() ?? null,
          ...(body.permissionIds?.length
            ? {
                permissions: {
                  create: body.permissionIds.map((permissionId) => ({ permissionId }))
                }
              }
            : {})
        },
        include: {
          _count: { select: { users: true } },
          permissions: { include: { permission: true } }
        }
      });

      set.status = 201;
      return ok(
        {
          id: created.id,
          nama: created.nama,
          deskripsi: created.deskripsi,
          isSystem: false,
          userCount: created._count.users,
          permissions: created.permissions.map((rp) => rp.permission)
        },
        'Peran kustom berhasil dibuat'
      );
    },
    {
      body: t.Object({
        nama: t.String({ minLength: 2, maxLength: 80 }),
        deskripsi: t.Optional(t.Nullable(t.String())),
        permissionIds: t.Optional(t.Array(t.Number()))
      })
    }
  )
  .put(
    '/peran/:id',
    async ({ request, params, body, jwt }) => {
      const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
      assertPermission(authUser, PERMISSIONS.AKSES_ROLE_MANAGE);

      const roleId = Number(params.id);
      const role = await prisma.role.findUnique({ where: { id: roleId } });
      if (!role) {
        throw new AppError('Peran tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
      }

      const isSuperAdminRole = role.nama === SUPER_ADMIN_ROLE_NAME;
      if (isSuperAdminRole && body.nama && body.nama.trim() !== SUPER_ADMIN_ROLE_NAME) {
        throw new AppError(
          'Nama peran Administrator Utama tidak dapat diubah.',
          403,
          ERROR_CODES.SUPER_ADMIN_PROTECTED
        );
      }

      // FR-05a & SRS 6.6: Transaksi update RolePermission + naikkan tokenVersion semua user pada role ini
      const affectedUsers = await prisma.user.findMany({
        where: { roleId },
        select: { id: true }
      });

      await prisma.$transaction(async (tx) => {
        await tx.role.update({
          where: { id: roleId },
          data: {
            ...(body.nama !== undefined && !isSuperAdminRole ? { nama: body.nama.trim() } : {}),
            ...(body.deskripsi !== undefined ? { deskripsi: body.deskripsi } : {})
          }
        });

        if (body.permissionIds !== undefined && !isSuperAdminRole) {
          await tx.rolePermission.deleteMany({ where: { roleId } });
          if (body.permissionIds.length > 0) {
            await tx.rolePermission.createMany({
              data: body.permissionIds.map((permissionId) => ({ roleId, permissionId }))
            });
          }

          // Propagasi izin realtime: naikkan tokenVersion seluruh pengguna pada peran terkait
          await tx.user.updateMany({
            where: { roleId },
            data: { tokenVersion: { increment: 1 } }
          });
        }
      });

      // Kosongkan in-memory cache pengguna terdampak
      invalidateUsersCache(affectedUsers.map((u) => u.id));

      const updated = await prisma.role.findUniqueOrThrow({
        where: { id: roleId },
        include: {
          _count: { select: { users: true } },
          permissions: { include: { permission: true } }
        }
      });

      return ok(
        {
          id: updated.id,
          nama: updated.nama,
          deskripsi: updated.deskripsi,
          isSystem: isSuperAdminRole,
          userCount: updated._count.users,
          permissions: updated.permissions.map((rp) => rp.permission)
        },
        'Peran dan hak akses berhasil diperbarui secara realtime'
      );
    },
    {
      body: t.Object({
        nama: t.Optional(t.String({ minLength: 2, maxLength: 80 })),
        deskripsi: t.Optional(t.Nullable(t.String())),
        permissionIds: t.Optional(t.Array(t.Number()))
      })
    }
  )
  .delete('/peran/:id', async ({ request, params, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.AKSES_ROLE_MANAGE);

    const roleId = Number(params.id);
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      include: { users: { select: { id: true, name: true, email: true } } }
    });

    if (!role) {
      throw new AppError('Peran tidak ditemukan.', 404, ERROR_CODES.NOT_FOUND);
    }

    if (role.nama === SUPER_ADMIN_ROLE_NAME) {
      throw new AppError(
        'Peran Administrator Utama dilindungi dan tidak dapat dihapus.',
        403,
        ERROR_CODES.SUPER_ADMIN_PROTECTED
      );
    }

    // SRS 6.6: Proteksi penghapusan peran yang masih digunakan oleh User
    if (role.users.length > 0) {
      throw new AppError(
        `Peran "${role.nama}" masih digunakan oleh ${role.users.length} pengguna. Pindahkan pengguna terlebih dahulu.`,
        409,
        ERROR_CODES.ROLE_IN_USE,
        { users: role.users }
      );
    }

    await prisma.role.delete({ where: { id: roleId } });
    return ok({ deleted: true, id: roleId }, 'Peran berhasil dihapus');
  })

  // ============================================================
  // Daftar Akses (/api/v1/akses/daftar-akses) — FR-06
  // ============================================================
  .get('/daftar-akses', async ({ request, jwt }) => {
    const authUser = await authenticateRequest(request, (tok) => jwt.verify(tok));
    assertPermission(authUser, PERMISSIONS.AKSES_VIEW);

    const permissions = await prisma.permission.findMany({
      orderBy: [{ grup: 'asc' }, { id: 'asc' }]
    });

    return ok(permissions, 'Daftar kode hak akses');
  });

