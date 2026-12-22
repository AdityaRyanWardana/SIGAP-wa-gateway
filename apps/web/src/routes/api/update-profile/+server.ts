import { json, type RequestHandler } from '@sveltejs/kit';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export const POST: RequestHandler = async ({ request, cookies }) => {
  const token = cookies.get('sigap_token');
  if (!token) {
    return json({ success: false, message: 'Tidak terautentikasi', code: 'UNAUTHORIZED' }, { status: 401 });
  }

  const body = await request.json();
  const res = await fetch(`${API_URL}/api/v1/auth/profile`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body)
  });

  const data = await res.json();
  return json(data, { status: res.status });
};

