import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join('/');
  // verify-code finishes a registration or a sign-in from a new device and sets the session and
  // device cookies; resend-code asks for a new code. 'sessions' (the devices list in the profile)
  // is a Bearer route that the gateway sends straight to auth-service in production; it is listed
  // here so the same calls also work against `next dev`, which has no gateway in front.
  // registration-security, verify-email and resend-verification belong to the signup protection
  // (Turnstile) and to the trial verification link.
  const allowed = ['login', 'register', 'refresh-token', 'logout', 'session', 'profile', 'account', 'forgot-password',
    'reset-password', 'verify-code', 'resend-code', 'sessions', 'sessions/revoke-others',
    'registration-security', 'verify-email', 'resend-verification'].includes(path)
    || /^sessions\/[0-9a-f-]{36}$/.test(path);
  if (!allowed) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const headers = new Headers();
    // x-forwarded-for carries the visitor's address (set by the gateway). Without it
    // auth-service sees this container as the client of every request, and its
    // per-IP rate limiters become one global bucket shared by all users.
    // user-agent lets auth-service name the device ("iPhone · Safari") in the e-mail and the profile.
    for (const name of ['content-type', 'cookie', 'origin', 'x-requested-with', 'authorization', 'x-forwarded-for', 'user-agent']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const upstream = await fetch(new URL(`/api/auth/${path}`, process.env.AUTH_SERVICE_URL || 'http://localhost:3001'), {
      method: request.method, headers,
      body: ['POST', 'DELETE'].includes(request.method) ? await request.text() : undefined,
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    const response = new NextResponse(upstream.body, { status: upstream.status });
    const contentType = upstream.headers.get('content-type');
    if (contentType) response.headers.set('content-type', contentType);
    // How long to wait after a throttled request (signup and verification limits).
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) response.headers.set('retry-after', retryAfter);
    // Why a session ended ('replaced'): the guard and the sign-in page use it to explain.
    const sessionEnd = upstream.headers.get('x-session-end');
    if (sessionEnd) response.headers.set('x-session-end', sessionEnd);
    // A response can set several cookies at once (the session and the remembered device). Headers.get()
    // would glue them into one string, which breaks both: each one is appended on its own.
    for (const cookie of upstream.headers.getSetCookie()) response.headers.append('set-cookie', cookie);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch {
    return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 503 });
  }
}
export { proxy as GET, proxy as POST, proxy as DELETE };

