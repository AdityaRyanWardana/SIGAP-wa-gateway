import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export const load: PageServerLoad = async ({ locals, url }) => {
  if (locals.user) {
    throw redirect(302, '/dashboard');
  }
  return {
    expired: url.searchParams.get('expired') === '1',
    oauthError: url.searchParams.get('error'),
    googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID)
  };
};

export const actions: Actions = {
  default: async ({ request, cookies }) => {
    const formData = await request.formData();
    const email = String(formData.get('email') ?? '').trim();
    const password = String(formData.get('password') ?? '');

    if (!email || !password) {
      return fail(400, { error: 'Email dan kata sandi wajib diisi.', email });
    }

    try {
      const res = await fetch(`${API_URL}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const json = (await res.json()) as {
        success: boolean;
        message?: string;
        data?: { token: string };
      };

      if (!res.ok || !json.success || !json.data?.token) {
        return fail(res.status || 401, {
          error: json.message ?? 'Email atau kata sandi tidak valid.',
          email
        });
      }

      // SRS 2.3: JWT dikelola di sisi server SvelteKit sebagai httpOnly cookie (sameSite: 'lax')
      cookies.set('sigap_token', json.data.token, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true',
        maxAge: 60 * 60 * 24 * 7
      });
    } catch {
      return fail(503, {
        error: 'Tidak dapat terhubung ke server API SIGAP. Pastikan layanan backend aktif.',
        email
      });
    }

    throw redirect(302, '/dashboard');
  }
};

