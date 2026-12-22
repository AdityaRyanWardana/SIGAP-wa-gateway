import type { Handle } from '@sveltejs/kit';
import type { AuthUser } from '@wa-gateway/shared';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export const handle: Handle = async ({ event, resolve }) => {
  const token = event.cookies.get('sigap_token') ?? null;
  event.locals.token = token;
  event.locals.user = null;

  if (token) {
    try {
      const res = await fetch(`${API_URL}/api/v1/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (res.ok) {
        const json = (await res.json()) as { success: boolean; data?: AuthUser };
        if (json.success && json.data) {
          event.locals.user = json.data;
        }
      } else if (res.status === 401 || res.status === 403) {
        // Sesi tidak valid / tokenVersion berubah -> bersihkan cookie
        event.cookies.delete('sigap_token', { path: '/' });
        event.locals.token = null;
      }
    } catch {
      // API belum terjangkau saat SSR
    }
  }

  return resolve(event);
};

