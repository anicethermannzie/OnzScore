'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { GoldButton, TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { MatchList } from '@/components/home-screen/MatchList';
import { groupByCompetition, percentagesOf } from '@/components/home-screen/homeModel';
import { useTodayPredictions } from '@/components/home-screen/useHomeFeed';
import { Block, StateBlock } from '@/components/screens/Block';
import { useLiveMatches } from '@/hooks/useLiveMatches';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn, isMatchHalftime } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';
import type { ApiFixture, Prediction } from '@/types';

type Tab = 'featured' | 'reading';
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';
const pill = (active: boolean) => cn(
  'h-11 whitespace-nowrap rounded-full px-4 text-[15px] transition-colors motion-reduce:transition-none',
  focusRing,
  active ? 'bg-pitch font-bold text-white' : 'bg-[#E4EAE7] font-medium text-ink-muted',
);

/**
 * One live match read against what the model said before kick-off: is the score going the way
 * of the most likely result, or against it? Facts only (the published reading and the score).
 * The model does not recompute probabilities during a match yet, so none is shown as "live".
 */
function ReadingRow({ fixture, prediction, href }: { fixture: ApiFixture; prediction?: Prediction; href: string }) {
  const { t, locale } = useLocale();
  const gap = locale === 'fr' ? ' ' : '';
  const { home, away } = fixture.teams;
  const hg = fixture.goals.home ?? 0;
  const ag = fixture.goals.away ?? 0;
  const status = fixture.fixture.status;
  const minute = isMatchHalftime(status.short) ? t('HT') : status.elapsed !== null ? `${status.elapsed}′` : t('Live');
  const p = prediction ? percentagesOf(prediction) : null;
  const call = prediction?.prediction;
  const now = hg > ag ? 'HOME_WIN' : hg < ag ? 'AWAY_WIN' : 'DRAW';
  const callName = call === 'HOME_WIN' ? home.name : call === 'AWAY_WIN' ? away.name : t('Draw');
  const callPct = !p ? 0 : call === 'HOME_WIN' ? p.home : call === 'AWAY_WIN' ? p.away : p.draw;

  return (
    <li className="border-b border-chalk last:border-b-0">
      <Link href={href} className={cn('block px-3 py-3', focusRing)}>
        <span className="flex items-center gap-2">
          <span className="shrink-0 rounded-md bg-down px-1.5 py-1 text-[12.5px] font-bold leading-none tabular-nums text-white">{minute}</span>
          <TeamCrest src={home.logo} name="" size={22} />
          <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-ink">{home.name} – {away.name}</span>
          <TeamCrest src={away.logo} name="" size={22} />
          <span className="shrink-0 pl-1 text-[15px] font-bold tabular-nums text-ink">{hg} – {ag}</span>
        </span>
        {p && call ? (
          <span className="mt-2 block text-[14.5px] leading-snug text-ink-muted">
            {t('Before kick-off the model saw: {call} ({pct}{gap}%).', { call: callName, pct: callPct, gap })}{' '}
            <span className={cn('font-semibold', now === call ? 'text-pitch' : 'text-ink')}>
              {now === call ? t('The score is going that way.') : t('The score is not going that way for now.')}
            </span>
          </span>
        ) : (
          <span className="mt-2 block text-[14.5px] text-ink-muted">{t('The model has no reading for this match.')}</span>
        )}
      </Link>
    </li>
  );
}

/** Live: the matches being played (scores over Socket.IO), and the live reading for VIP members. */
export default function LivePage() {
  const { t } = useLocale();
  const [tab, setTab] = useState<Tab>('featured');
  const { fixtures, loading, failed, retry } = useLiveMatches();
  const predictions = useTodayPredictions();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const vip = useAuthStore((s) => s.isAuthenticated && s.user?.plan === 'vip');
  const favorites = useFavoritesStore((s) => s.leagues);
  // "À la une": starred competitions first, then the leading leagues (the list order used everywhere).
  const groups = useMemo(() => groupByCompetition(fixtures, favorites.map((l) => l.id)), [fixtures, favorites]);
  const ordered = useMemo(() => groups.flatMap((g) => g.fixtures), [groups]);
  const hrefFor = (id: number) => (signedIn ? `/predictions/${id}` : '/register');

  const empty = (
    <StateBlock
      title={t('No match is being played right now.')}
      text={t('Live matches appear here as soon as they kick off.')}
      action={{ label: t("See today's matches"), href: '/' }}
    />
  );

  return (
    <>
      <div role="group" aria-label={t('Live sections')} className="grid grid-cols-2 gap-2 px-3.5 pt-3">
        <button type="button" aria-pressed={tab === 'featured'} onClick={() => setTab('featured')} className={pill(tab === 'featured')}>{t('Featured')}</button>
        <button type="button" aria-pressed={tab === 'reading'} onClick={() => setTab('reading')} className={pill(tab === 'reading')}>{t('Live reading')}</button>
      </div>

      {tab === 'reading' && !vip ? (
        // One explanation, not a wall of identical locked rows.
        <section className="mx-3.5 mt-3">
          <div className="flex items-center gap-4 rounded-card border border-dashed border-gold bg-gold-bg p-4">
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold text-gold-text">
              <Lock className="h-5 w-5" strokeWidth={2} />
            </span>
            <div>
              <h2 className="text-[17px] font-bold text-ink">{t('The live reading is for VIP members')}</h2>
              <p className="mt-0.5 text-[14.5px] leading-snug text-ink-muted">{t('For each match in play: what the model saw before kick-off, set against the score as it changes.')}</p>
            </div>
          </div>
          <GoldButton href="/vip" className="mt-3 w-full">{t('Go VIP')}</GoldButton>
        </section>
      ) : loading && fixtures.length === 0 ? <ListSkeleton groups={2} />
        : failed ? <StateBlock alert title={t('We could not load the live matches.')} action={{ label: t('Try again'), onClick: retry }} />
          : groups.length === 0 ? empty
            : tab === 'featured' ? <MatchList groups={groups} predictions={predictions} hrefFor={hrefFor} vip={vip} />
              : (
                <Block as="div">
                  <ul>
                    {ordered.map((fixture) => (
                      <ReadingRow key={fixture.fixture.id} fixture={fixture} prediction={predictions.get(fixture.fixture.id)} href={hrefFor(fixture.fixture.id)} />
                    ))}
                  </ul>
                </Block>
              )}
      <HomeLegal />
    </>
  );
}
