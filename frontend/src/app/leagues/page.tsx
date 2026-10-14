'use client';

import Link from 'next/link';
import { ArrowUpRight, Trophy } from 'lucide-react';
import { LeagueLogo } from '@/components/leagues/LeagueLogo';
import { useLocale } from '@/i18n/LocaleProvider';
import { CLUB_COMPETITIONS, FEATURED_COMPETITION, INTERNATIONAL_COMPETITIONS, competitionLogo, type CompetitionEntry } from '@/lib/competitions';

function Row({ c }: { c: CompetitionEntry }) {
  const { t } = useLocale();
  return (
    <Link href={`/leagues/${c.id}`} className="group flex items-center gap-3 border-t border-border/70 px-4 py-3 transition-colors first:border-t-0 hover:bg-muted/20">
      <LeagueLogo src={competitionLogo(c.id)} fallback={c.flag} country={c.country} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{c.name}</p>
        <p className="text-xs text-muted-foreground">{t(c.country)}</p>
      </div>
      <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
    </Link>
  );
}

/** Every competition MatchWise covers: tables and knockout brackets. */
export default function CompetitionsPage() {
  const { t } = useLocale();
  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-4 py-6 md:px-6 md:py-8">
        <p className="label text-primary">{t('Competitions')}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight md:text-3xl">{t('Tables and brackets')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('Live standings for every league we cover, and the knockout bracket for cup competitions.')}</p>

        <Link href={`/leagues/${FEATURED_COMPETITION.id}`} className="group mt-6 flex items-center gap-4 rounded-2xl border border-primary/40 bg-card p-5 transition-colors hover:border-primary md:p-6">
          <LeagueLogo src={competitionLogo(FEATURED_COMPETITION.id)} fallback={FEATURED_COMPETITION.flag} country={FEATURED_COMPETITION.country} />
          <div className="min-w-0 flex-1">
            <p className="label flex items-center gap-1.5 text-primary"><Trophy className="h-3.5 w-3.5" aria-hidden="true" /> {t('Featured')}</p>
            <p className="mt-1 font-display text-xl font-semibold">{FEATURED_COMPETITION.name}</p>
            <p className="text-sm text-muted-foreground">{t('League phase table and knockout bracket, from the play-offs to the final.')}</p>
          </div>
          <ArrowUpRight className="h-5 w-5 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <h2 className="border-b border-border px-4 py-3 font-display text-lg font-semibold">{t('Club competitions')}</h2>
            <div>{CLUB_COMPETITIONS.filter((c) => c.id !== FEATURED_COMPETITION.id).map((c) => <Row key={c.id} c={c} />)}</div>
          </section>
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <h2 className="border-b border-border px-4 py-3 font-display text-lg font-semibold">{t('National teams')}</h2>
            <div>{INTERNATIONAL_COMPETITIONS.map((c) => <Row key={c.id} c={c} />)}</div>
          </section>
        </div>
      </div>
    </main>
  );
}
