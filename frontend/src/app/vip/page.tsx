'use client';

import { VipScreen } from '@/components/vip-screen/VipScreen';

/**
 * VIP offer on its own page. Every "See VIP" link points here. The landing page keeps its own
 * pricing table (/decouvrir#pricing); this one follows the app's design.
 */
export default function VipPage() {
  return <VipScreen />;
}
