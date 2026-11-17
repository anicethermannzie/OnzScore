import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join('/');
  if (!['login', 'register', 'refresh-token', 'logout', 'session', 'profile', 'account', 'forgot-password', 'reset-password', 'registration-security', 'verify-email', 'resend-verification'].includes(path)) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const headers = new Headers();
    // x-forwarded-for carries the visitor's address (set by the gateway). Without it
    // auth-service sees this container as the client of every request, and its
    // per-IP rate limiters become one global bucket shared by all users.
    for (const name of ['content-type', 'cookie', 'origin', 'x-requested-with', 'authorization', 'x-forwarded-for']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const upstream = await fetch(new URL(`/api/auth/${path}`, process.env.AUTH_SERVICE_URL || 'http://localhost:3001'), {
      method: request.method, headers,
      body: ['POST', 'DELETE'].includes(request.method) ? await request.text() : undefined,
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    const response = new NextResponse(upstream.body, { status: upstream.status });
    for (const name of ['content-type', 'set-cookie', 'retry-after']) {
      const value = upstream.headers.get(name);
      if (value) response.headers.set(name, value);
    }
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch {
    return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 503 });
  }
}
export { proxy as GET, proxy as POST, proxy as DELETE };

