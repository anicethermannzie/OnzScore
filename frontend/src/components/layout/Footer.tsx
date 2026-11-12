'use client';
import { BrandText } from '@/components/common/BrandText';


import React from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { whatsappLink } from '@/lib/contact';
import { WordmarkText } from '@/components/common/Wordmark';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

// Only links that lead somewhere: a dead link costs more trust than a missing one.
const COLUMNS: { heading: string; links: { label: string; href: string }[] }[] = [
  {
    heading: tk('Product'),
    links: [
      { label: tk('Today'), href: '/' },
      { label: tk('Matches'), href: '/matches' },
      { label: tk('Combos'), href: '/picks' },
      { label: tk('Competitions'), href: '/leagues' },
      { label: tk('Track record'), href: '/track-record' },
      { label: tk('Pricing'), href: '/vip' },
    ],
  },
  {
    heading: tk('Company'),
    links: [
      { label: tk('About ZahTech'), href: 'https://zahtech.org' },
      { label: tk('Contact'), href: '/contact' },
    ],
  },
  {
    heading: tk('Legal'),
    links: [
      { label: tk('Terms of Service'), href: '/terms' },
      { label: tk('Privacy Policy'), href: '/privacy' },
      { label: tk('Responsible Use'), href: '/responsible-gaming' },
    ],
  },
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
              {t('The probability of every football match, explained. Statistics for information only; nothing is guaranteed.')}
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
                    <a
                      href={link.href}
                      {...(link.href.startsWith('http')
                        ? { target: '_blank', rel: 'noopener noreferrer' }
                        : {})}
                      className="hover:text-foreground transition-colors"
                    >
                      {t(link.label)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Socials + disclosure */}
        <div className="border-t border-border pt-8 space-y-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            {whatsappLink() ? (
              <a href={whatsappLink(t('Hello OnzScore, I need help with:'))!} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-sm border border-border px-3 py-1.5 text-xs text-foreground/80 hover:border-[#25D366] hover:text-foreground transition-colors">
                <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" aria-hidden="true" /> {t('WhatsApp support')}
              </a>
            ) : <span />}
            <div className="flex items-center gap-2">
              <span className="label">{t('Powered by')}</span>
              <span className="rounded-sm border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-label text-foreground">
                ZahTech
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4 text-[11px] leading-relaxed text-muted-foreground/70">
            <span className="label block mb-1">{t('Disclaimer')} · 18+</span>
            <BrandText>{t('OnzScore is a statistical analysis tool built by ZahTech LLC. It does not accept bets or process wagers. No prediction is guaranteed. Analyses are indicative and are not betting advice.')}</BrandText>{' '}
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


