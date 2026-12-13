import { cookies } from 'next/headers';
import { CSRF_HEADER, REFRESH_COOKIE, authCall, clearSession } from '@/lib/server/session';

export async function POST(request: Request) {
  if (request.headers.get(CSRF_HEADER) !== '1') {
    return Response.json({ statusCode: 403, message: 'Missing CSRF header' }, { status: 403 });
  }
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    await authCall('/logout', JSON.stringify({ refreshToken })).catch(() => undefined);
  }
  await clearSession();
  return new Response(null, { status: 204 });
}
