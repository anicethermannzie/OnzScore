'use client';

import Link from 'next/link';
import { ArrowRight, Gift, LineChart, Smartphone } from 'lucide-react';
import { PricingSection } from './PricingSection';
import { TrackRecordStrip } from './TrackRecordStrip';
import { TrustSection } from './TrustSection';
import { FreePickCard } from '@/components/freepick/FreePickCard';
import { InstallAppBanner } from '@/components/pwa/InstallAppBanner';
import { useT } from '@/i18n/LocaleProvider';
import { useMobileMoneyOffer } from '@/components/billing/MobileMoneyButton';
import { VipText } from '@/components/common/VipText';

function HeroVisual() {
  return (
    <div className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block" aria-hidden="true">
      <div className="absolute right-[4%] top-1/4 h-[460px] w-[460px] rounded-full bg-primary/[0.07] blur-[110px]" />
      <img
        src="/images/matchwise-human-hero.webp"
        alt=""
        className="absolute inset-y-0 right-0 h-full w-[66%] object-cover object-[46%_center] opacity-95 xl:w-[60%]"
      />
      <div className="absolute inset-y-0 right-0 h-full w-[66%] xl:w-[60%] bg-[linear-gradient(90deg,hsl(var(--background))_0%,hsl(var(--background)/.72)_16%,transparent_44%,transparent_78%,hsl(var(--background)/.55)_100%),linear-gradient(180deg,hsl(var(--background)/.4)_0%,transparent_20%,transparent_74%,hsl(var(--background))_100%)]" />
    </div>
  );
}

function HeroVisualMobile() {
  return (
    <div className="relative h-[360px] w-full overflow-hidden sm:h-[420px] lg:hidden" aria-hidden="true">
      <div className="absolute left-1/2 top-0 h-[260px] w-[260px] -translate-x-1/2 rounded-full bg-primary/[0.08] blur-[90px]" />
      <img
        src="/images/matchwise-human-hero.webp"
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-[58%_32%] opacity-90 sm:object-[56%_34%]"
      />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,hsl(var(--background))_0%,hsl(var(--background)/.7)_14%,hsl(var(--background)/.25)_32%,transparent_50%,transparent_64%,hsl(var(--background))_100%),linear-gradient(90deg,hsl(var(--background)/.5)_0%,transparent_16%,transparent_84%,hsl(var(--background)/.5)_100%)]" />
    </div>
  );
}

/** Three steps, in the order a new visitor actually takes them. */
function HowItWorks() {
  const t = useT();
  const mobileMoney = useMobileMoneyOffer()?.enabled;
  const steps = [
    { icon: Gift, title: t('1. Take the free pick'), body: t('Every day, one match is fully analysed and open to everyone, no account needed.') },
    { icon: LineChart, title: t('2. Check our results'), body: t('Every prediction is locked at kick-off and graded after the match. Wins and losses are public.') },
    { icon: Smartphone, title: t('3. Go VIP when you want more'), body: mobileMoney ? t('All the coupons and all the markets, paid by Mobile Money or card.') : t('All the coupons and all the markets, paid by card. Mobile Money is coming soon.') },
  ];
  return (
    <section id="how-it-works" className="scroll-mt-14 border-b border-border py-14 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <p className="section-title">{t('How it works')}</p>
        <h2 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Simple, every matchday.')}</h2>
        <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-3">
          {steps.map(({ icon: Icon, title, body }) => (
            <div key={title} className="bg-card p-5">
              <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
              <h3 className="mt-6 font-display text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FAQSection() {
  const t = useT();
  const mobileMoney = useMobileMoneyOffer()?.enabled;
  const faqs = [
    {
      q: t('How accurate are the predictions?'),
      a: t('We measure it in public. Every match-result prediction shown before kick-off is locked, then graded against the final score, and the running hit rate, misses included, is on the Track record page. Each signal is a probability built from recent form, head-to-head history and market pricing, never a promise.'),
    },
    {
      q: t('What data feeds the model?'),
      a: t('Recent form, head-to-head results, home and away splits, goal trends, and live market odds for every fixture, the same inputs shown in that match’s own breakdown.'),
    },
    {
      q: t('How do I pay?'),
      a: mobileMoney
        ? t('By Mobile Money (Orange Money, MTN MoMo, Moov, Wave) for a 30-day VIP pass with no automatic renewal, or by card for a monthly subscription.')
        : t('By card, for a monthly subscription you can cancel at any time. Mobile Money (Orange Money, MTN MoMo, Moov, Wave) is coming soon.'),
    },
    {
      q: t('Is this gambling?'),
      a: t('No. OnzScore is a statistical analysis tool. We don’t accept bets, hold funds, or process wagers, and no prediction is guaranteed.'),
    },
  ];
  return <section className="border-b border-border py-16 md:py-20"><div className="mx-auto max-w-3xl px-4 md:px-6"><div className="mb-10"><p className="section-title">{t('Before you start')}</p><h2 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Common questions.')}</h2></div><div className="divide-y divide-border border-t border-border">{faqs.map(({ q, a }) => <div key={q} className="py-6"><h3 className="font-display text-base font-semibold">{q}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{a}</p></div>)}</div></div></section>;
}

/**
 * Public home page. One promise, one first step: today's free pick, with the
 * results of the previous ones right under it. Everything else (how it works,
 * the measured record, prices, questions) follows in the order a doubting
 * visitor needs it.
 */
export function LandingPage() {
  const t = useT();
  const mobileMoney = useMobileMoneyOffer()?.enabled;
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <section className="relative overflow-hidden border-b border-border lg:flex lg:min-h-[560px] lg:items-center">
        <HeroVisual />
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-8 pt-12 md:px-6 lg:py-0">
          <div className="max-w-xl">
            <h1 className="font-display text-[clamp(2.4rem,6vw,4.75rem)] font-bold leading-[0.98] tracking-[-0.04em]">
              {t('Today’s best picks,')}<br /><span className="text-primary">{t('analysed by AI.')}</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-8 text-muted-foreground">
              {mobileMoney
                ? t('One free pick every day, ready-made coupons, and every result published, wins and losses. Pay by Mobile Money.')
                : t('One free pick every day, ready-made coupons, and every result published, wins and losses. 3 days of VIP when you sign up.')}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="#free-pick" className="inline-flex h-12 items-center justify-center gap-2 rounded bg-primary px-6 text-sm font-semibold uppercase tracking-wider text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <Gift className="h-4 w-4" aria-hidden="true" /> {t('See today’s free pick')}
              </a>
              <Link href="/register" className="inline-flex h-12 items-center justify-center gap-2 rounded border border-border px-6 text-sm font-semibold hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                {t('Create a free account')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-3 text-sm"><VipText>{t('3 days of VIP free when you sign up, no card.')}</VipText></p>
            <p className="mt-5 text-sm text-muted-foreground">{t('No “100 % sure” coupons: honest probabilities and every result published, even the bad ones.')}</p>
            <p className="mt-2 label">{t('18+ · Statistical analysis, no prediction is guaranteed')}</p>
          </div>
        </div>
        <HeroVisualMobile />
      </section>

      <div className="mx-auto w-full max-w-7xl px-4 pt-8 md:px-6"><InstallAppBanner /></div>
      <FreePickCard wrapperClassName="mx-auto w-full max-w-7xl px-4 py-10 md:px-6" />
      <TrustSection />
      <TrackRecordStrip />
      <HowItWorks />
      <PricingSection />
      <FAQSection />

      <section className="border-b border-border bg-card py-14 text-center md:py-20">
        <div className="mx-auto max-w-2xl px-4 md:px-6">
          <h2 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{t('Your next match starts here')}</h2>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <a href="#free-pick" className="inline-flex h-12 items-center justify-center gap-2 rounded bg-primary px-6 text-sm font-semibold uppercase tracking-wider text-primary-foreground hover:bg-primary/90">
              <Gift className="h-4 w-4" aria-hidden="true" /> {t('See today’s free pick')}
            </a>
            <Link href="/matches" className="inline-flex h-12 items-center justify-center gap-2 rounded border border-border px-6 text-sm font-semibold hover:border-primary hover:text-primary">
              {t('Explore matches')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
