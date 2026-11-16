'use client';

import { useT } from '@/i18n/LocaleProvider';

export function ZahTechCredit({ className }: { className?: string }) {
  const t = useT();
  return <a href="https://zahtech.org" target="_blank" rel="noopener noreferrer" className={className}>{t('by ZahTech')}</a>;
}
