import type { PermissionCode } from '../constants/index.ts';

export interface Permission {
  id: number;
  kode: PermissionCode | string;
  nama: string;
  grup: string;
  deskripsi?: string | null;
}

export interface Role {
  id: number;
  nama: string;
  deskripsi: string | null;
  isSystem?: boolean;
  userCount?: number;
  permissions?: Permission[];
}

export interface User {
  id: string;
  email: string;
  name: string;
  roleId: number | null;
  roleName: string | null;
  isActive: boolean;
  tokenVersion: number;
  failedAttempts?: number;
  lockedUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  roleId: number | null;
  roleName: string | null;
  isSuperAdmin: boolean;
  permissions: string[];
  tokenVersion: number;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface UpdateProfilePayload {
  name: string;
  newPassword?: string;
}

