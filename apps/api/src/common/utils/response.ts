import type { ApiErrorResponse, ApiListResponse, ApiResponse, PaginationMeta } from '@wa-gateway/shared';

export function ok<T>(data: T, message = 'Berhasil'): ApiResponse<T> {
  return {
    success: true,
    message,
    data
  };
}

export function okList<T>(data: T[], meta: PaginationMeta, message = 'Berhasil'): ApiListResponse<T> {
  return {
    success: true,
    message,
    data,
    meta
  };
}

export function fail(message: string, code: string, details?: unknown): ApiErrorResponse {
  return {
    success: false,
    message,
    code,
    ...(details !== undefined ? { details } : {})
  };
}

export function serializeBigInt<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, val) => (typeof val === 'bigint' ? val.toString() : val))
  ) as T;
}

