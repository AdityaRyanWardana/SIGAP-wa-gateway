import type { AuthUser } from '@wa-gateway/shared';

/**
 * Dynamic RBAC check di frontend — dilarang hardcode nama peran (FR-06a, SRS 6.6).
 */
export function hasPermission(user: AuthUser | null | undefined, code: string): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return user.permissions.includes(code);
}

