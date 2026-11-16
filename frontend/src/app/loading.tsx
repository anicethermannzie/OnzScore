'use client';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { useT } from '@/i18n/LocaleProvider';

/** Route transitions stay understated; branding belongs to the first launch only. */
export default function Loading() {
  const t = useT();
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="mx-auto max-w-4xl space-y-3 px-4 py-6">
      <span className="sr-only">{t('Loading...')}</span>
      <div aria-hidden="true" className="space-y-3">
        <LoadingSkeleton variant="match" />
        <LoadingSkeleton variant="match" />
        <LoadingSkeleton variant="match" />
      </div>
    </div>
  );
}
