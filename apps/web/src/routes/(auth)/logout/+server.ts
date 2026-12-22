import { redirect, type RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ cookies }) => {
  cookies.delete('sigap_token', { path: '/' });
  throw redirect(302, '/login');
};

export const GET: RequestHandler = async ({ cookies }) => {
  cookies.delete('sigap_token', { path: '/' });
  throw redirect(302, '/login');
};

