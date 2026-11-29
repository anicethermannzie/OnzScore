import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
export async function proxy(request: NextRequest) {
  const token = request.cookies.get('betaction-session')?.value;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    try {
      const response = await fetch(new URL('/api/auth/session', process.env.AUTH_SERVICE_URL || 'http://localhost:3001'), {
        headers: { Cookie: `betaction-session=${token}` }, cache: 'no-store', signal: AbortSignal.timeout(5000),
      });
      if (response.status === 204) {
        // Never cached: after signing out, Back must not bring a signed-in page back from the cache.
        const next = NextResponse.next();
        next.headers.set('Cache-Control', 'no-store');
        return next;
      }
      // A third sign-in elsewhere ended this session: the sign-in page explains it.
      if (response.headers.get('x-session-end') === 'replaced') {
        return NextResponse.redirect(new URL('/login?reason=replaced', request.url));
      }
    } catch { /* Fail closed when the session service is unavailable. */ }
  }
  return NextResponse.redirect(new URL('/login', request.url));
}
export const config = { matcher: ['/profile/:path*'] };
