import { cookies } from 'next/headers';
import { HomeSwitch } from '@/components/home-screen/HomeSwitch';

// Visitors (no session cookie) get the public page, members the match list.
export default async function HomePage() {
  const hasSession = (await cookies()).has('betaction-session');
  return <HomeSwitch visitorHint={!hasSession} />;
}
