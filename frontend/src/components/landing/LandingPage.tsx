'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Check, Mail, MessageCircle } from 'lucide-react';
import { GoldButton, PitchBackground, ProbabilityBar } from '@/components/brand';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useMobileMoneyOffer } from '@/components/billing/MobileMoneyButton';
import { InstallAppBanner } from '@/components/pwa/InstallAppBanner';
import { useLocale } from '@/i18n/LocaleProvider';
import { CONTACT_EMAIL, whatsappLink } from '@/lib/contact';
import { cn } from '@/lib/utils';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';
const wrap = 'mx-auto w-full max-w-[1080px] px-4 md:px-6';
const primaryButton = cn('inline-flex h-12 items-center justify-center rounded-btn bg-pitch px-6 text-[16px] font-bold text-white shadow-btn transition-[transform,box-shadow,background-color] duration-150 hover:bg-pitch-2 active:translate-y-px active:shadow-none motion-reduce:transition-none motion-reduce:active:translate-y-0', focusRing);
const secondaryButton = cn('inline-flex h-12 items-center justify-center rounded-btn border border-edge bg-surface px-6 text-[16px] font-bold text-pitch transition-colors hover:bg-sage motion-reduce:transition-none', focusRing);

/** Real screenshots of the app at 390px, taken from the running product (see public/landing). */
type Shot = 'matches' | 'match' | 'streaks' | 'vip';

function Phone({ shot, alt, priority, crop = 'aspect-[390/660]', className }: { shot: Shot; alt: string; priority?: boolean; crop?: string; className?: string }) {
  return (
    <div className={cn('mx-auto w-[min(100%,272px)] overflow-hidden rounded-[34px] border-[6px] border-ink bg-surface shadow-phone', crop, className)}>
      <Image src={`/landing/${shot}.webp`} alt={alt} width={780} height={1688} priority={priority} sizes="272px" className="h-auto w-full" />
    </div>
  );
}

function Header() {
  const { t, locale, setLocale } = useLocale();
  return (
    <header className="border-b border-edge bg-surface">
      <div className={cn(wrap, 'flex h-16 items-center justify-between gap-3')}>
        <Link href="/decouvrir" aria-label="OnzScore" className={cn('inline-flex min-h-11 items-center rounded-btn', focusRing)}><BrandLogo light /></Link>
        <nav aria-label={t('How it works')} className="hidden items-center gap-6 lg:flex">
          <a href="#how-it-works" className={cn('inline-flex min-h-11 items-center text-[15px] font-semibold text-ink-muted transition-colors hover:text-pitch', focusRing)}>{t('How it works')}</a>
          <a href="#plans" className={cn('inline-flex min-h-11 items-center text-[15px] font-semibold text-ink-muted transition-colors hover:text-pitch', focusRing)}>{t('See the plans')}</a>
        </nav>
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label={t('Language')} className="flex rounded-full bg-sage p-0.5">
            {(['fr', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={locale === code}
                lang={code}
                onClick={() => setLocale(code)}
                className={cn('h-11 min-w-11 rounded-full px-3 text-[15px]', focusRing, locale === code ? 'bg-pitch font-bold text-white' : 'font-medium text-ink-muted')}
              >
                {code === 'fr' ? 'FR' : 'EN'}
              </button>
            ))}
          </div>
          <Link href="/login" className={cn('inline-flex h-11 items-center rounded-btn px-3 text-[15px] font-bold text-pitch hover:underline', focusRing)}>{t('Log in')}</Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const { t } = useLocale();
  return (
    <section className={cn(wrap, 'pt-4 md:pt-6')}>
      <PitchBackground className="overflow-hidden rounded-hero shadow-hero">
        <div className="grid items-end gap-8 px-5 pt-10 text-white md:px-10 lg:grid-cols-[1.35fr_0.85fr] lg:gap-10 lg:pt-16">
          <div className="pb-2 lg:pb-14">
            <h1 className="max-w-[19ch] text-balance font-display text-[36px] font-semibold leading-[1.08] tracking-tight sm:text-[46px] lg:text-[56px]">
              {t('OnzScore calculates the probability of every football match, and shows you why.')}
            </h1>
            <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-white/90">
              {t('Win, draw or loss and goals: one clear reading per match, with the reasons. Nothing here is guaranteed.')}
            </p>
            <div className="mt-8">
              <Link href="/register" className={cn('inline-flex h-12 items-center justify-center rounded-btn bg-mint px-6 text-[16px] font-bold text-ink transition-colors hover:bg-surface motion-reduce:transition-none', 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white')}>
                {t('Create a free account')}
              </Link>
              <p className="mt-3 text-[15px] text-white/85">{t('Free to start. No payment needed to create an account.')}</p>
              <Link href="/matches" className="mt-1 inline-flex min-h-11 items-center text-[15px] font-bold text-white underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{t('See today’s matches')}</Link>
            </div>
          </div>
          <div className="relative h-[330px] overflow-hidden lg:h-[500px]">
            <Phone shot="matches" priority alt={t('The match list of OnzScore: one probability bar per match.')} crop="aspect-auto" className="rounded-b-none" />
          </div>
        </div>
      </PitchBackground>
    </section>
  );
}

function ReadingGuide() {
  const { t, locale } = useLocale();
  const gap = locale === 'fr' ? ' ' : '';
  const lines = [
    t('Three outcomes add up to 100%: home win, draw, away win.'),
    t('46% means about 46 matches out of 100 alike, not a certainty.'),
    t('The most likely outcome does not happen every time. Nothing is guaranteed.'),
  ];
  return (
    <section aria-labelledby="reading-heading" className={cn(wrap, 'py-10 md:py-14')}>
      <div className="grid gap-8 rounded-card border border-edge bg-surface p-5 shadow-block md:p-8 lg:grid-cols-2 lg:gap-14">
        <div>
          <h2 id="reading-heading" className="font-display text-[28px] font-semibold leading-tight text-ink md:text-[34px]">{t('How to read a probability?')}</h2>
          <ul className="mt-5 space-y-4">
            {lines.map((line) => (
              <li key={line} className="flex gap-3 text-[17px] leading-snug text-ink">
                <Check className="mt-1 h-5 w-5 shrink-0 text-pitch" strokeWidth={2.4} aria-hidden="true" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="self-center">
          <ProbabilityBar home={46} draw={26} away={27} gap={gap} label={t('Home win 46%, draw 26%, away win 27%')} className="h-9" />
          <div className="mt-2 flex justify-between text-[14.5px] text-ink-muted"><span>{t('Home win')}</span><span>{t('Draw')}</span><span>{t('Away win')}</span></div>
          <p className="mt-4 text-[15px] leading-relaxed text-ink/80">{t('An example of the bar you see for each match. The three figures never add up to more than 100%.')}</p>
        </div>
      </div>
    </section>
  );
}

type Tone = 'pitch' | 'white' | 'tint' | 'gold';
const TONE: Record<Tone, { box: string; title: string; body: string }> = {
  pitch: { box: 'border-pitch bg-pitch', title: 'text-white', body: 'text-white/90' },
  white: { box: 'border-edge bg-surface', title: 'text-ink', body: 'text-ink/80' },
  tint:  { box: 'border-edge bg-sage', title: 'text-ink', body: 'text-ink/80' },
  gold:  { box: 'border-gold bg-gold-bg', title: 'text-ink', body: 'text-ink/80' },
};

/** A feature panel: the sentence on top, the real screen rising from the bottom edge. */
function Feature({ id, tone, span, title, body, shot, alt, extra }: { id: string; tone: Tone; span: string; title: string; body: string; shot: Shot; alt: string; extra?: ReactNode }) {
  const c = TONE[tone];
  return (
    <section aria-labelledby={id} className={cn('flex flex-col overflow-hidden rounded-hero border shadow-block', c.box, span)}>
      <div className="p-6 pb-0 md:p-8 md:pb-0">
        <h2 id={id} className={cn('font-display text-[28px] font-semibold leading-tight md:text-[32px]', c.title)}>{title}</h2>
        <p className={cn('mt-3 max-w-[44ch] text-[17px] leading-relaxed', c.body)}>{body}</p>
        {extra}
      </div>
      <div className="mt-auto pt-8">
        <div className="relative mx-auto h-[300px] w-[min(100%,272px)] overflow-hidden rounded-t-[34px] border-[6px] border-b-0 border-ink bg-surface shadow-phone md:h-[340px]">
          <Image src={`/landing/${shot}.webp`} alt={alt} width={780} height={1688} sizes="272px" className="h-auto w-full" />
        </div>
      </div>
    </section>
  );
}

function Features() {
  const { t } = useLocale();
  return (
    <section aria-label={t('What OnzScore shows')} className={cn(wrap, 'grid gap-5 pb-14 md:pb-20 lg:grid-cols-12')}>
      <Feature
        id="f-matches" tone="pitch" span="lg:col-span-7"
        title={t('One bar per match')}
        body={t('Win, draw and loss in a single bar, with six figures under it. The goal figures are for VIP members. One switch hides every figure if you prefer.')}
        shot="matches"
        alt={t('The match list: a probability bar and six figures under each match.')}
      />
      <Feature
        id="f-match" tone="white" span="lg:col-span-5"
        title={t('The reasons behind every figure')}
        body={t('Recent form, past meetings, home and away records and goal trends, written out for each match.')}
        shot="match"
        alt={t('A match page: the three probabilities and the reasons behind them.')}
      />
      <Feature
        id="f-streaks" tone="tint" span="lg:col-span-5"
        title={t('Who is on a run right now')}
        body={t('Wins in a row, matches unbeaten, matches over 2.5 goals: counted on this season’s finished matches, competition by competition.')}
        shot="streaks"
        alt={t('Team streaks: Premier League teams ranked by wins in a row, with their last five results.')}
      />
      <Feature
        id="f-vip" tone="gold" span="lg:col-span-7"
        title={t('Every match, every market with VIP')}
        body={t('Free members see two analysed matches as examples. VIP members see all of them, with every market.')}
        shot="vip"
        alt={t('The VIP screen: two example matches, then the plans.')}
        extra={<div className="mt-6"><GoldButton href="#plans" className="w-full sm:w-auto sm:px-8">{t('See the plans')}</GoldButton></div>}
      />
    </section>
  );
}

function Steps() {
  const { t } = useLocale();
  const steps = [
    { title: t('Pick a match'), body: t('Open the list of the day and choose a match.'), shot: 'matches' as Shot, alt: t('The match list.') },
    { title: t('Read the analysis'), body: t('See the probabilities and the reasons behind them.'), shot: 'match' as Shot, alt: t('A match page.') },
    { title: t('Check afterwards'), body: t('Every analysis is locked at kick-off and graded on the final score. Hits and misses stay public.'), shot: null, alt: '' },
  ];
  return (
    <section id="how-it-works" aria-labelledby="steps-heading" className="scroll-mt-6 border-t border-edge bg-surface py-12 md:py-20">
      <div className={cn(wrap, 'lg:grid lg:grid-cols-[0.7fr_1.3fr] lg:gap-16')}>
        <h2 id="steps-heading" className="font-display text-[28px] font-semibold leading-tight text-ink md:text-[36px]">{t('How it works')}</h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3 lg:mt-0">
          {steps.map((s, i) => (
            <li key={s.title} className="flex flex-col">
              <div className={cn('mb-4 flex h-[150px] overflow-hidden rounded-card border', s.shot ? 'border-edge bg-canvas' : 'border-pitch bg-sage')}>
                {s.shot ? (
                  <div className="relative h-full w-full"><Image src={`/landing/${s.shot}.webp`} alt={s.alt} fill sizes="(min-width: 768px) 340px, 100vw" style={{ objectFit: 'cover', objectPosition: s.shot === 'match' ? '50% 43%' : '50% 81%' }} /></div>
                ) : (
                  <Link href="/track-record" className={cn(secondaryButton, 'm-auto')}>{t('See the record')}</Link>
                )}
              </div>
              <h3 className="flex items-baseline gap-3 text-[19px] font-bold text-ink"><span className="tabular-nums text-pitch">{i + 1}</span>{s.title}</h3>
              <p className="mt-2 text-[16px] leading-relaxed text-ink/80">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function List({ items, vip }: { items: string[]; vip?: boolean }) {
  return (
    <ul className="mb-7 mt-5 space-y-3">
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-[16px] leading-snug text-ink">
          <Check className={cn('mt-0.5 h-5 w-5 shrink-0', vip ? 'text-gold-text' : 'text-pitch')} strokeWidth={2.4} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Plans() {
  const { t, intlLocale } = useLocale();
  const offer = useMobileMoneyOffer();
  const money = (amount: number, currency: string, digits?: number) =>
    new Intl.NumberFormat(intlLocale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: digits }).format(amount);
  return (
    <section id="plans" aria-labelledby="plans-heading" className="scroll-mt-6 border-t border-edge py-12 md:py-20">
      <div className={wrap}>
        <h2 id="plans-heading" className="font-display text-[28px] font-semibold leading-tight text-ink md:text-[36px]">{t('Free and VIP')}</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="flex flex-col rounded-card border border-edge bg-surface p-6 shadow-block">
            <h3 className="text-[20px] font-bold text-ink">{t('Free')}</h3>
            <p className="mt-1 text-[32px] font-bold leading-none tabular-nums text-ink">{money(0, 'USD', 0)}</p>
            <List items={[t('The probabilities of the matches of the day'), t('Two markets per match'), t('The free analysis of the day, in full'), t('Team statistics and the public record')]} />
            <Link href="/register" className={cn(primaryButton, 'mt-auto w-full')}>{t('Create a free account')}</Link>
          </div>
          <div className="flex flex-col rounded-card border border-gold bg-gold-bg p-6 shadow-gold">
            <h3 className="text-[20px] font-bold text-gold-text">VIP</h3>
            <p className="mt-1 text-[32px] font-bold leading-none tabular-nums text-ink">{money(5.99, 'USD')}<span className="ml-1.5 text-[16px] font-medium text-ink-muted">{t('per month')}</span></p>
            <p className="mt-2 text-[15px] text-ink/80">{t('By card. Cancel at any time.')}</p>
            {offer?.enabled && (
              <p className="mt-1 text-[15px] text-ink/80">{t('Or {price} for {days} days by Mobile Money, with no automatic renewal.', { price: money(offer.amount, offer.currency, 0), days: offer.days })}</p>
            )}
            <List vip items={[t('Every analysed match of the day'), t('All 18 markets'), t('The goal figures on every match'), t('The detailed analysis of each match'), t('Combinations to copy, save and share'), t('Priority support')]} />
            <GoldButton href="/vip" className="mt-auto w-full">{t('See the VIP plans')}</GoldButton>
          </div>
        </div>
      </div>
    </section>
  );
}

function Install() {
  const { t } = useLocale();
  const wa = whatsappLink(t('Hello OnzScore, I need help with:'));
  return (
    <section aria-labelledby="install-heading" className="border-t border-edge bg-sage py-10 md:py-14">
      <div className={cn(wrap, 'grid gap-10 md:grid-cols-2 md:gap-16')}>
        <div>
          <h2 id="install-heading" className="font-display text-[28px] font-semibold leading-tight text-ink md:text-[36px]">{t('Install the app')}</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink/80">{t('OnzScore works in your browser and installs like an app, without a store.')}</p>
          <ul className="mt-4 space-y-2 text-[16px] leading-snug text-ink">
            <li><strong className="font-bold">Android</strong> : {t('open the Chrome menu, then Install app.')}</li>
            <li><strong className="font-bold">iPhone</strong> : {t('in Safari, tap Share, then Add to Home Screen.')}</li>
          </ul>
          <InstallAppBanner className="mt-5" />
        </div>
        <div>
          <h2 className="font-display text-[28px] font-semibold leading-tight text-ink md:text-[36px]">{t('Need help?')}</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink/80">{t('Write to us, we answer in French and in English.')}</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(secondaryButton, 'gap-2')}>
                <MessageCircle className="h-5 w-5" strokeWidth={2} aria-hidden="true" />WhatsApp
              </a>
            )}
            <a href={`mailto:${CONTACT_EMAIL}`} className={cn(secondaryButton, 'gap-2')}>
              <Mail className="h-5 w-5" strokeWidth={2} aria-hidden="true" />{CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Legal() {
  const { t } = useLocale();
  const link = cn('inline-flex min-h-11 items-center underline underline-offset-4', focusRing);
  return (
    <footer className="border-t border-edge py-10">
      <div className={wrap}>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-ink/80">
          {t('Reserved for people aged 18 and over. Statistics are for information only. OnzScore is not a betting service and no result is guaranteed.')}
        </p>
        <nav aria-label={t('Legal')} className="mt-3 flex flex-wrap gap-x-6 text-[15px] text-pitch">
          <Link href="/terms" className={link}>{t('Terms of use')}</Link>
          <Link href="/privacy" className={link}>{t('Privacy policy')}</Link>
          <Link href="/responsible-gaming" className={link}>{t('Responsible play')}</Link>
        </nav>
        <p className="mt-3 text-[14px] text-ink-muted">© 2026 ZahTech LLC</p>
      </div>
    </footer>
  );
}

/**
 * Public page for visitors: what OnzScore does in one sentence, how to read a probability,
 * the features with real screenshots, how it works, the plans with their real prices, how to
 * install the app, and the 18+ notice.
 */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Header />
      <main>
        <Hero />
        <ReadingGuide />
        <Features />
        <Steps />
        <Plans />
        <Install />
      </main>
      <Legal />
    </div>
  );
}
