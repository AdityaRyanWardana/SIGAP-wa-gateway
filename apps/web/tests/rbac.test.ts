import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@wa-gateway/shared';
import { hasPermission } from '../src/lib/utils/rbac.ts';

describe('Frontend Dynamic RBAC (FR-06a & SRS 6.6)', () => {
  it('mengizinkan semua aksi untuk Super Admin Bypass', () => {
    const user = {
      id: 'u1',
      email: 'admin@wagateway.local',
      name: 'Administrator Utama',
      roleId: 1,
      roleName: 'Administrator Utama',
      isSuperAdmin: true,
      permissions: [],
      tokenVersion: 1
    };
    expect(hasPermission(user, PERMISSIONS.DEVICE_ENGINE_UPDATE)).toBe(true);
    expect(hasPermission(user, PERMISSIONS.CLIENT_ROTATE_KEY)).toBe(true);
  });

  it('memeriksa kode permission secara dinamis tanpa hardcode nama peran', () => {
    const operator = {
      id: 'u2',
      email: 'op@wagateway.local',
      name: 'Operator',
      roleId: 3,
      roleName: 'Operator Custom',
      isSuperAdmin: false,
      permissions: [PERMISSIONS.DASHBOARD_VIEW, PERMISSIONS.DEVICE_VIEW, PERMISSIONS.DEVICE_TEST_SEND],
      tokenVersion: 2
    };
    expect(hasPermission(operator, PERMISSIONS.DEVICE_VIEW)).toBe(true);
    expect(hasPermission(operator, PERMISSIONS.DEVICE_TEST_SEND)).toBe(true);
    expect(hasPermission(operator, PERMISSIONS.AKSES_ROLE_MANAGE)).toBe(false);
    expect(hasPermission(null, PERMISSIONS.DASHBOARD_VIEW)).toBe(false);
  });
});

