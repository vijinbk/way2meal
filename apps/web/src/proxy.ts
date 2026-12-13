import { type NextRequest, NextResponse } from 'next/server';

/**
 * Steers navigation only: /app/* needs a session, /login doesn't once signed in.
 * The API still authorises every request itself. Marketing pages are untouched.
 */
export function proxy(request: NextRequest) {
  const signedIn = request.cookies.has('w2m_web_refresh');
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith('/app') && !signedIn) {
    const url = new URL('/login', request.url);
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  if (pathname === '/login' && signedIn) {
    return NextResponse.redirect(new URL('/app', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/app/:path*', '/login'],
};
