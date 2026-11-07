'use client';

import React from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { whatsappLink } from '@/lib/contact';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

// Only links that lead somewhere: a dead link costs more trust than a missing one. The app's own
// pages are in the navigation (top bar, bottom bar); the footer carries what is not.
const LINKS: { label: string; href: string }[] = [
  { label: tk('Terms of Service'), href: '/terms' },
  { label: tk('Privacy Policy'), href: '/privacy' },
  { label: tk('Responsible Use'), href: '/responsible-gaming' },
  { label: tk('Contact'), href: '/contact' },
];

const linkClass =
  'flex min-h-11 items-center text-[14px] font-medium text-ink underline-offset-2 hover:underline ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/** Compact footer: legal links, the 18+ notice, support. */
export function Footer() {
  const currentYear = new Date().getFullYear();
  const t = useT();
  const whatsapp = whatsappLink(t('Hello OnzScore, I need help with:'));

  return (
    <footer id="footer" className="border-t border-chalk bg-white px-5 pb-6 pt-4 text-ink-muted">
      <div className="mx-auto max-w-[560px] md:max-w-7xl">
        <nav aria-label={t('Legal')}>
          <ul className="grid grid-cols-2 gap-x-4">
            {LINKS.map((link) => (
              <li key={link.label}>
                {link.href.startsWith('http') ? (
                  <a href={link.href} target="_blank" rel="noopener noreferrer" className={linkClass}>{t(link.label)}</a>
                ) : (
                  <Link href={link.href} className={linkClass}>{t(link.label)}</Link>
                )}
              </li>
            ))}
            {whatsapp && (
              <li>
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  <MessageCircle className="mr-1.5 h-4 w-4 text-pitch" aria-hidden="true" />
                  {t('WhatsApp support')}
                </a>
              </li>
            )}
          </ul>
        </nav>

        <p className="mt-3 text-[13px] leading-relaxed">
          <span className="font-bold text-ink">18+</span>{' '}
          {t('OnzScore is a statistical analysis tool built by ZahTech LLC. It does not accept bets or process wagers. No prediction is guaranteed. Analyses are indicative and are not betting advice.')}{' '}
          <Link href="/responsible-gaming" className="underline hover:text-ink">{t('Play responsibly')}</Link>
        </p>

        <p className="mt-3 text-[13px] tabular-nums">
          © {currentYear}{' '}
          <a href="https://zahtech.org" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">ZahTech LLC</a>.{' '}
          {t('All rights reserved.')} {t('Availability varies by jurisdiction')}
        </p>
      </div>
    </footer>
  );
}
