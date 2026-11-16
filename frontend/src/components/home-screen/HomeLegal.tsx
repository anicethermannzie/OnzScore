'use client';
import { BrandText } from '@/components/common/BrandText';


import Link from 'next/link';
import { useT } from '@/i18n/LocaleProvider';
import { ZahTechCredit } from '@/components/common/ZahTechCredit';

/** Compact legal line at the end of the home: the 18+ notice and the three legal pages. */
export function HomeLegal() {
  const t = useT();
  const link = 'flex min-h-11 items-center text-[13.5px] text-ink-muted underline underline-offset-2';
  return (
    <footer className="px-5 pb-4 pt-6">
      <p className="text-[13.5px] leading-snug text-ink-muted"><BrandText>{t('Statistics for information only. OnzScore is not a betting service. 18+ only.')}</BrandText></p>
      <nav aria-label={t('Legal')} className="mt-1 flex flex-wrap gap-x-5">
        <Link href="/terms" className={link}>{t('Terms of Service')}</Link>
        <Link href="/privacy" className={link}>{t('Privacy Policy')}</Link>
        <Link href="/responsible-gaming" className={link}>{t('Responsible Use')}</Link>
      </nav>
      <p className="mt-1 text-[13.5px] text-ink-muted">© {new Date().getFullYear()} ZahTech LLC</p>
      <ZahTechCredit className="inline-flex min-h-11 items-center text-[13.5px] text-ink-muted underline underline-offset-2" />
    </footer>
  );
}
