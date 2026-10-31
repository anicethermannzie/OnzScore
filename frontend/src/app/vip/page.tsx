'use client';

import { PricingSection } from '@/components/landing/PricingSection';

/**
 * VIP offer on its own page. Every "See VIP" link pointed at /#pricing, a section
 * that only exists on the signed-out landing page: a signed-in user landed on the
 * dashboard and nothing happened.
 */
export default function VipPage() {
  return (
    <div className="min-h-screen bg-background">
      <PricingSection />
    </div>
  );
}
