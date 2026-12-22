import bcrypt from 'bcryptjs';
import { PERMISSION_CATALOG, SUPER_ADMIN_ROLE_NAME } from '@wa-gateway/shared';
import { prisma } from '../src/plugins/database.ts';
import { appConfig } from '../src/config/app.ts';

async function main() {
  console.log('[Seed] Memulai seeding Dynamic RBAC & data awal SIGAP WA Gateway...');

  // 1. Upsert semua granular permissions dari katalog SRS 11.3
  const permissionRecords = [];
  for (const perm of PERMISSION_CATALOG) {
    const record = await prisma.permission.upsert({
      where: { kode: perm.kode },
      update: {
        nama: perm.nama,
        grup: perm.grup,
        deskripsi: perm.deskripsi
      },
      create: {
        kode: perm.kode,
        nama: perm.nama,
        grup: perm.grup,
        deskripsi: perm.deskripsi
      }
    });
    permissionRecords.push(record);
  }
  console.log(`[Seed] ${permissionRecords.length} permission tersinkronisasi.`);

  // 2. Upsert peran wajib terproteksi: Administrator Utama
  const superAdminRole = await prisma.role.upsert({
    where: { nama: SUPER_ADMIN_ROLE_NAME },
    update: {
      deskripsi: 'Peran super administrator dengan akses penuh dan Super Admin Bypass (terproteksi).'
    },
    create: {
      nama: SUPER_ADMIN_ROLE_NAME,
      deskripsi: 'Peran super administrator dengan akses penuh dan Super Admin Bypass (terproteksi).'
    }
  });

  // Berikan seluruh permission ke Administrator Utama
  for (const perm of permissionRecords) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: superAdminRole.id,
          permissionId: perm.id
        }
      },
      update: {},
      create: {
        roleId: superAdminRole.id,
        permissionId: perm.id
      }
    });
  }

  // 3. Upsert peran dasar awal: User Biasa (SRS 11.3)
  const basicRole = await prisma.role.upsert({
    where: { nama: 'User Biasa' },
    update: {
      deskripsi: 'Peran dasar untuk pemantauan dashboard dan log notifikasi (dapat dimodifikasi secara dinamis).'
    },
    create: {
      nama: 'User Biasa',
      deskripsi: 'Peran dasar untuk pemantauan dashboard dan log notifikasi (dapat dimodifikasi secara dinamis).'
    }
  });

  const basicPermCodes = ['dashboard:view', 'notifikasi:view'];
  for (const perm of permissionRecords.filter((p) => basicPermCodes.includes(p.kode))) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: basicRole.id,
          permissionId: perm.id
        }
      },
      update: {},
      create: {
        roleId: basicRole.id,
        permissionId: perm.id
      }
    });
  }

  // 3b. Upsert peran: Program dan Evaluasi Reminder
  const programEvalRole = await prisma.role.upsert({
    where: { nama: 'Program dan Evaluasi Reminder' },
    update: {
      deskripsi:
        'Peran operasional pengelola pengingat program & evaluasi, template pesan, uji kirim, dan log notifikasi.'
    },
    create: {
      nama: 'Program dan Evaluasi Reminder',
      deskripsi:
        'Peran operasional pengelola pengingat program & evaluasi, template pesan, uji kirim, dan log notifikasi.'
    }
  });

  const programEvalPermCodes = [
    'dashboard:view',
    'device:view',
    'device:test-send',
    'template:view',
    'template:manage',
    'notifikasi:view',
    'notifikasi:manage',
    'notifikasi:export'
  ];
  for (const perm of permissionRecords.filter((p) => programEvalPermCodes.includes(p.kode))) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: programEvalRole.id,
          permissionId: perm.id
        }
      },
      update: {},
      create: {
        roleId: programEvalRole.id,
        permissionId: perm.id
      }
    });
  }

  // 4. Upsert akun Administrator Utama dari env ADMIN_EMAIL / ADMIN_PASSWORD
  const adminEmail = appConfig.adminEmail.toLowerCase();
  const passwordHash = await bcrypt.hash(appConfig.adminPassword, appConfig.bcryptSaltRounds);

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      roleId: superAdminRole.id,
      isActive: true
    },
    create: {
      email: adminEmail,
      name: 'Administrator Utama',
      password: passwordHash,
      roleId: superAdminRole.id,
      isActive: true,
      tokenVersion: 1
    }
  });

  // 5. Seed contoh template awal jika belum ada
  const existingTemplates = await prisma.messageTemplate.count();
  if (existingTemplates === 0) {
    await prisma.messageTemplate.createMany({
      data: [
        {
          kode: 'NOTIF_AGENDA_PEGAWAI',
          nama: 'Pengingat Agenda Pegawai',
          isiPesan:
            'Halo {{nama}}, pengingat agenda "{{judul_agenda}}" dijadwalkan pada {{waktu}} di {{lokasi}}. Mohon kehadiran tepat waktu. — SIGAP',
          variabel: ['nama', 'judul_agenda', 'waktu', 'lokasi'],
          isActive: true,
          createdById: adminUser.id
        },
        {
          kode: 'NOTIF_APPROVAL',
          nama: 'Notifikasi Persetujuan Dokumen',
          isiPesan:
            'Yth. {{nama}}, dokumen {{dokumen}} memerlukan verifikasi/persetujuan Anda segera melalui aplikasi internal.',
          variabel: ['nama', 'dokumen'],
          isActive: true,
          createdById: adminUser.id
        },
        {
          kode: 'NOTIF_OTP',
          nama: 'Kode Verifikasi OTP',
          isiPesan:
            'Halo {{nama}}, kode OTP Anda adalah {{kode}}. Berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.',
          variabel: ['nama', 'kode'],
          isActive: true,
          createdById: adminUser.id
        }
      ]
    });
    console.log('[Seed] 3 template pesan awal berhasil dibuat.');
  }

  console.log(`[Seed] Selesai! Admin email: ${adminUser.email}`);
}

main()
  .catch((err) => {
    console.error('[Seed] Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

