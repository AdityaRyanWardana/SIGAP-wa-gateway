import { treaty } from '@elysiajs/eden';
import type { App } from '@wa-gateway/api';
import type { ApiErrorResponse, ApiListResponse, ApiResponse } from '@wa-gateway/shared';
import { browser } from '$app/environment';
import { goto } from '$app/navigation';

// Type-safe Eden Treaty client via BFF Proxy (SRS 2.2 & 2.3)
export function createEdenClient(origin = '') {
  return treaty<App>(origin || (browser ? window.location.origin : 'http://localhost:4173'));
}

/**
 * Helper BFF fetch dengan interceptor HTTP 401 otomatis (FR-03).
 */
export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const res = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {})
    }
  });

  if (res.status === 401 && browser && !window.location.pathname.startsWith('/login')) {
    await goto('/login?expired=1');
    throw new Error('Sesi berakhir. Silakan login kembali.');
  }

  const json = (await res.json()) as ApiResponse<T> | ApiErrorResponse;
  if (!res.ok || !json.success) {
    const errMsg = !json.success ? json.message : 'Terjadi kesalahan saat menghubungi server';
    throw new Error(errMsg);
  }
  return json;
}

export async function apiFetchList<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiListResponse<T>> {
  const res = await fetch(path, options);

  if (res.status === 401 && browser && !window.location.pathname.startsWith('/login')) {
    await goto('/login?expired=1');
    throw new Error('Sesi berakhir. Silakan login kembali.');
  }

  const json = (await res.json()) as ApiListResponse<T> | ApiErrorResponse;
  if (!res.ok || !json.success) {
    const errMsg = !json.success ? json.message : 'Gagal memuat data';
    throw new Error(errMsg);
  }
  return json;
}

