import type { AuthTokens, Role } from '@way2meal/shared';
import { CSRF_HEADER, authCall, setSession } from '@/lib/server/session';

interface VerifyResponse {
  tokens: AuthTokens;
  user: { id: string; phone: string; name: string | null; role: Role };
}

/** Verifies the OTP with the API and starts a cookie session. The tokens never reach the browser. */
export async function POST(request: Request) {
  if (request.headers.get(CSRF_HEADER) !== '1') {
    return Response.json({ statusCode: 403, message: 'Missing CSRF header' }, { status: 403 });
  }
  const res = await authCall('/otp/verify', await request.text());
  if (!res.ok) {
    return new Response(await res.text(), {
      status: res.status,
      headers: { 'content-type': 'application/json' },
    });
  }
  const { tokens, user } = (await res.json()) as VerifyResponse;
  await setSession(tokens);
  return Response.json({ user });
}
