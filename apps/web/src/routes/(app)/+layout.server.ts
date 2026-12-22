import { redirect } from '@sveltejs/kit';
import { PERMISSIONS } from '@wa-gateway/shared';
import type { LayoutServerLoad } from './$types';
import { hasPermission } from '$lib/utils/rbac.ts';

const ROUTE_PERMISSION_MAP: Array<{ prefix: string; permission: string }> = [
  { prefix: '/devices', permission: PERMISSIONS.DEVICE_VIEW },
  { prefix: '/antrean', permission: PERMISSIONS.NOTIFIKASI_VIEW },
  { prefix: '/clients', permission: PERMISSIONS.CLIENT_VIEW },
  { prefix: '/templates', permission: PERMISSIONS.TEMPLATE_VIEW },
  { prefix: '/notifikasi', permission: PERMISSIONS.NOTIFIKASI_VIEW },
  { prefix: '/akses', permission: PERMISSIONS.AKSES_VIEW }
];

export const load: LayoutServerLoad = async ({ locals, url }) => {
  if (!locals.user) {
    throw redirect(302, '/login');
  }

  // SRS 6.6: Fallback akses halaman berdasarkan permission dinamis (tanpa hardcode role)
  for (const rule of ROUTE_PERMISSION_MAP) {
    if (url.pathname.startsWith(rule.prefix) && !hasPermission(locals.user, rule.permission)) {
      throw redirect(302, '/dashboard?error=forbidden');
    }
  }

  return {
    user: locals.user
  };
};

