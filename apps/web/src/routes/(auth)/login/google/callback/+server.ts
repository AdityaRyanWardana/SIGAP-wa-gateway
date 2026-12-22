import { redirect, type RequestHandler } from '@sveltejs/kit';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export const GET: RequestHandler = async ({ url, cookies }) => {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expectedState = cookies.get('sigap_oauth_state');

  cookies.delete('sigap_oauth_state', { path: '/' });

  if (!code || !state || !expectedState || state !== expectedState) {
    throw redirect(302, '/login?error=Validasi+state+CSRF+Google+OAuth+gagal');
  }

  const res = await fetch(`${API_URL}/api/v1/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      redirectUri: process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:4173/login/google/callback'
    })
  });

  const json = (await res.json()) as {
    success: boolean;
    message?: string;
    data?: { token: string };
  };

  if (!res.ok || !json.success || !json.data?.token) {
    const msg = encodeURIComponent(json.message ?? 'Login Google ditolak');
    throw redirect(302, `/login?error=${msg}`);
  }

  cookies.set('sigap_token', json.data.token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true',
    maxAge: 60 * 60 * 24 * 7
  });

  throw redirect(302, '/dashboard');
};

