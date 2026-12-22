import type { RequestHandler } from '@sveltejs/kit';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

const proxyHandler: RequestHandler = async ({ request, params, url, cookies }) => {
  const targetUrl = `${API_URL}/api/v1/${params.path}${url.search}`;
  const headers = new Headers();

  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);

  const accept = request.headers.get('accept');
  if (accept) headers.set('accept', accept);

  // Inject Bearer token dari httpOnly cookie (SRS 1.4 & 2.3)
  const token = cookies.get('sigap_token');
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
  }

  const init: RequestInit = {
    method: request.method,
    headers
  };

  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.arrayBuffer();
  }

  const upstream = await fetch(targetUrl, init);

  // Jika backend mengembalikan 401, hapus cookie sesi
  if (upstream.status === 401) {
    cookies.delete('sigap_token', { path: '/' });
  }

  const responseHeaders = new Headers();
  const upstreamCT = upstream.headers.get('content-type');
  if (upstreamCT) responseHeaders.set('content-type', upstreamCT);
  const disposition = upstream.headers.get('content-disposition');
  if (disposition) responseHeaders.set('content-disposition', disposition);
  const retryAfter = upstream.headers.get('retry-after');
  if (retryAfter) responseHeaders.set('retry-after', retryAfter);

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders
  });
};

export const GET = proxyHandler;
export const POST = proxyHandler;
export const PUT = proxyHandler;
export const PATCH = proxyHandler;
export const DELETE = proxyHandler;

