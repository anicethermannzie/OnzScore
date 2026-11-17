import { NextResponse } from 'next/server';

// Public key only, read at runtime so staging/prod share one immutable image.
export const dynamic = 'force-dynamic';
export function GET() {
  return NextResponse.json({ turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null }, { headers: { 'Cache-Control': 'no-store' } });
}
