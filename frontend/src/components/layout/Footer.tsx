'use client';

import React from 'react';
import Link from 'next/link';
import { Twitter, Instagram, Linkedin, Youtube } from 'lucide-react';
import { WordmarkText } from '@/components/common/Wordmark';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

const COLUMNS: { heading: string; links: { label: string; href?: string }[] }[] = [
  {
    heading: tk('Product'),
    links: [
      { label: tk('Features'), href: '/#features' },
      { label: tk('Pricing'), href: '/#pricing' },
      { label: tk('Matches'), href: '/matches' },
      { label: tk('Predictions'), href: '/predictions' },
      { label: tk('Pick Intelligence'), href: '/picks' },
      { label: tk('Track record'), href: '/track-record' },
    ],
  },
  {
    heading: tk('Company'),
    links: [
      { label: tk('About ZahTech'), href: 'https://zahtech.org' },
      { label: tk('Careers') },
      { label: tk('Contact') },
      { label: tk('Blog') },
      { label: tk('Press') },
    ],
  },
  {
    heading: tk('Legal'),
    links: [
      { label: tk('Terms of Service') },
      { label: tk('Privacy Policy') },
      { label: tk('Responsible Use'), href: '/responsible-gaming' },
      { label: tk('Cookie Policy') },
    ],
  },
];

const SOCIALS = [
  { label: 'Twitter', icon: Twitter },
  { label: 'Instagram', icon: Instagram },
  { label: 'LinkedIn', icon: Linkedin },
  { label: 'YouTube', icon: Youtube },
];

export function Footer() {
  const currentYear = new Date().getFullYear();
  const t = useT();

  return (
    <footer id="footer" className="bg-background border-t border-border text-muted-foreground py-14 select-none">
      <div className="max-w-7xl mx-auto px-4 md:px-6">

        <div className="grid grid-cols-2 md:grid-cols-4 gap-10 mb-12">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1 space-y-4">
            <Link href="/" className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-sm bg-primary" />
              <WordmarkText className="font-mono text-sm" />
            </Link>
            <p className="text-xs leading-relaxed max-w-xs">
              {t('AI-powered football predictions. Model probabilities and market odds side by side — generated in real time.')}
            </p>
            <a
              href="https://zahtech.org"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-sm border border-border px-2.5 py-1 font-mono text-[10px] uppercase tracking-label text-foreground/80 hover:border-primary/40 hover:text-foreground transition-colors"
            >
              {t('Built by')} <span className="text-foreground">ZahTech LLC</span>
            </a>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.heading} className="space-y-3">
              <h4 className="label">{t(col.heading)}</h4>
              <ul className="space-y-2 text-xs">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.href ? (
                      <a
                        href={link.href}
                        {...(link.href.startsWith('http')
                          ? { target: '_blank', rel: 'noopener noreferrer' }
                          : {})}
                        className="hover:text-foreground transition-colors"
                      >
                        {t(link.label)}
                      </a>
                    ) : (
                      // No href yet (page not shipped). Deliberately plain,
                      // non-interactive text: a hover/pointer affordance here
                      // would promise a click that goes nowhere.
                      <span className="text-muted-foreground/70">
                        {t(link.label)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Socials + disclosure */}
        <div className="border-t border-border pt-8 space-y-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex items-center gap-2">
              {SOCIALS.map(({ label, icon: Icon }) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  className="flex h-7 w-7 items-center justify-center rounded-sm border border-border text-muted-foreground hover:border-muted-foreground/40 hover:text-foreground transition-colors"
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="label">{t('Powered by')}</span>
              <span className="rounded-sm border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-label text-foreground">
                ZahTech
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4 text-[11px] leading-relaxed text-muted-foreground/70">
            <span className="label block mb-1">{t('Disclaimer')} · 18+</span>
            {t('MatchWise is a statistical analysis tool built by ZahTech LLC. It does not accept bets or process wagers. No prediction is guaranteed.')}{' '}
            <a href="/responsible-gaming" className="underline hover:text-foreground">{t('Play responsibly')}</a>
          </div>
        </div>

        <div className="border-t border-border pt-6 mt-6 flex flex-col md:flex-row justify-between items-center gap-3 text-[10px] text-muted-foreground/60">
          <p className="num">© {currentYear} ZahTech LLC. {t('All rights reserved.')}</p>
          <p className="text-center">{t('Availability varies by jurisdiction')}</p>
        </div>

      </div>
    </footer>
  );
}


