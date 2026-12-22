import type { AuthUser } from '@wa-gateway/shared';

declare global {
  namespace App {
    interface Locals {
      user: AuthUser | null;
      token: string | null;
    }
  }
}

export {};

