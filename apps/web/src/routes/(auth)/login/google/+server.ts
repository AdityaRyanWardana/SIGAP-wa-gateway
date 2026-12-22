import crypto from 'node:crypto';
import { redirect, type RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ cookies }) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:4173/login/google/callback';

  if (!clientId) {
    throw redirect(302, '/login?error=Google+OAuth+belum+dikonfigurasi');
  }

  // FR-02: State cookie anti-CSRF
  const state = crypto.randomBytes(24).toString('hex');
  cookies.set('sigap_oauth_state', state, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 600
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account'
  });

  throw redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
};

