import type { Metadata } from 'next';
import { LandingPage } from '@/components/landing/LandingPage';

// The previous home for visitors, kept reachable while the new home is rolled out.
export const metadata: Metadata = { alternates: { canonical: '/decouvrir' } };

export default function DiscoverPage() {
  return <LandingPage />;
}
