import { CSRF_HEADER, authCall } from '@/lib/server/session';

export async function POST(request: Request) {
  if (request.headers.get(CSRF_HEADER) !== '1') {
    return Response.json({ statusCode: 403, message: 'Missing CSRF header' }, { status: 403 });
  }
  const res = await authCall('/otp/request', await request.text());
  return new Response(await res.text(), {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  });
}
