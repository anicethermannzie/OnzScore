'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { captureReferralFromUrl } from '@/lib/referral';

/** Remembers ?ref=CODE from any invite link (see lib/referral.ts). */
export function ReferralCapture(): null {
  const pathname = usePathname();
  useEffect(() => { captureReferralFromUrl(window.location.search); }, [pathname]);
  return null;
}
