import { APP_VERSION } from '@/lib/appVersion';

// Read by every open tab to notice a new release; must never be cached.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { version: APP_VERSION },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
