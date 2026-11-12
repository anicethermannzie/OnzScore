'use client';
import { BrandText } from '@/components/common/BrandText';


import Link from 'next/link';
import { AlertTriangle, ExternalLink, HeartHandshake, Phone, ShieldCheck } from 'lucide-react';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

const HABITS = [
  tk('Set a budget before the match and only use money you can afford to lose.'),
  tk('Decide in advance how much time you will spend, and stop when it is up.'),
  tk('Never chase losses: a lost pick is not a debt to win back.'),
  tk('Do not bet when you are angry, sad, tired or have been drinking.'),
  tk('Treat it as entertainment, never as a source of income.'),
];

const WARNING_SIGNS = [
  tk('You bet more, or more often, than you planned.'),
  tk('You borrow money, or hide your betting from people close to you.'),
  tk('You keep betting to win back what you lost.'),
  tk('Betting gets in the way of work, studies, family or sleep.'),
  tk('You feel restless or irritable when you try to stop.'),
];

// Verified October 2026. 1-800-GAMBLER is no longer NCPG's national number.
const HELP = [
  {
    region: tk('Worldwide, including Africa'),
    name: 'Gambling Therapy',
    detail: tk('Free online support and chat, available in French and English.'),
    href: 'https://www.gamblingtherapy.org/',
    phone: null,
  },
  {
    region: tk('France'),
    name: 'Joueurs Info Service',
    detail: tk('Anonymous helpline, 7 days a week, 8 am to 2 am.'),
    href: 'https://www.joueurs-info-service.fr/',
    phone: '09 74 75 13 13',
  },
  {
    region: tk('United States'),
    name: 'National Problem Gambling Helpline (NCPG)',
    detail: tk('24/7 by call, text or chat.'),
    href: 'https://www.ncpgambling.org/',
    phone: '1-800-MY-RESET (1-800-697-3738)',
  },
];

export default function ResponsibleGamingPage() {
  const t = useT();
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-8 md:px-6 md:py-12">
        <div className="flex items-center gap-2 label text-primary"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t('18+ only')}</div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Responsible use')}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          <BrandText>{t('OnzScore is a statistical analysis tool. We do not take bets or hold money, and no prediction is guaranteed: even our most confident picks lose regularly, as our public track record shows.')}</BrandText>{' '}
          <Link href="/track-record" className="text-primary hover:underline">{t('See the track record')}</Link>
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><HeartHandshake className="h-4 w-4 text-primary" aria-hidden="true" /> {t('Good habits')}</h2>
            <ul className="mt-4 space-y-2.5 text-sm leading-6 text-muted-foreground">
              {HABITS.map((item) => <li key={item} className="flex gap-2"><span className="text-primary">·</span>{t(item)}</li>)}
            </ul>
          </section>
          <section className="rounded-lg border border-hold/40 bg-hold-soft p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><AlertTriangle className="h-4 w-4 text-hold" aria-hidden="true" /> {t('Warning signs')}</h2>
            <ul className="mt-4 space-y-2.5 text-sm leading-6 text-muted-foreground">
              {WARNING_SIGNS.map((item) => <li key={item} className="flex gap-2"><span className="text-hold">·</span>{t(item)}</li>)}
            </ul>
            <p className="mt-4 text-sm font-medium">{t('If one of these sounds familiar, talk to someone. Help is free and confidential.')}</p>
          </section>
        </div>

        <section className="mt-8">
          <h2 className="section-title">{t('Get help')}</h2>
          <div className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {HELP.map((h) => (
              <div key={h.name} className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="label">{t(h.region)}</div>
                  <div className="mt-1 font-semibold">{h.name}</div>
                  <p className="mt-1 text-sm text-muted-foreground">{t(h.detail)}</p>
                </div>
                <div className="flex flex-col items-start gap-1.5 sm:items-end">
                  {h.phone && <span className="num flex items-center gap-1.5 text-sm"><Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />{h.phone}</span>}
                  <a href={h.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">{t('Website')} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{t('If you or someone else is in immediate danger, call your local emergency number.')}</p>
        </section>

        <section className="mt-8 rounded-lg border border-border bg-card p-5 text-sm leading-6 text-muted-foreground">
          <h2 className="font-display text-base font-semibold text-foreground">{t('Taking a break')}</h2>
          <p className="mt-2">{t('In your profile you can set a monthly budget (we remind you at 80% and 100%) and start a “calm mode” pause of 24 hours to 1 month that cannot be shortened.')}{' '}
            <Link href="/profile#wellbeing" className="font-semibold text-primary hover:underline">{t('My budget and pauses')}</Link>
          </p>
          <p className="mt-2">{t('You can delete your account at any time from your profile; this also cancels any active subscription.')}</p>
        </section>
      </div>
    </div>
  );
}
