'use client';

import { useMemo, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';
import { preferencesOf, usePreferencesStore, userKeyOf } from '@/stores/preferencesStore';
import { useHydrated } from '@/hooks/useHydrated';
import { BudgetLine } from './BudgetLine';
import { CalmNoticeGate } from './CalmLine';
import { DayPills, MatchSearch, ProbabilityToggle } from './HomeControls';
import { EmptyDay, EmptyFilter, EmptySearch, HeroSkeleton, ListSkeleton, LoadError } from './HomeStates';
import { HomeLegal } from './HomeLegal';
import { TeamMatchesSearch } from '@/components/search/TeamMatchesSearch';
import { CouponUpdates } from '@/components/tickets/CouponUpdates';
import { PushOptIn } from '@/components/pwa/PushOptIn';
import { ProbabilityFinder } from './ProbabilityFinder';
import { MatchHero } from './MatchHero';
import { MatchList } from './MatchList';
import { TrialLine } from './TrialLine';
import { buildDayTabs, filterFixtures, groupByCompetition, pickHero, searchFixtures, type DayTab, type HomeFilter } from './homeModel';
import { useHomeFeed } from './useHomeFeed';
import workspace from '@/components/shell/workspace.module.css';
import { useT } from '@/i18n/LocaleProvider';

/**
 * Matches, the first screen of the app (the header and the bottom bar come from the shell).
 * In order: day pills and filter, the "show probabilities" switch, the search field, the match
 * to watch, then one block per competition.
 */
export function HomeScreen() {
  const t = useT();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const favorites = useFavoritesStore((s) => s.leagues);
  const hydrated = useHydrated();
  const userKey = userKeyOf(signedIn ? user?.id : null);
  // Read after hydration: the stored choice is not known while the server renders.
  const showProbabilities = usePreferencesStore((s) => (hydrated ? preferencesOf(s, userKey).showProbabilities : true));
  const setPreference = usePreferencesStore((s) => s.set);
  const vip = signedIn && user?.plan === 'vip';

  const tabs = useMemo(() => buildDayTabs(), []);
  const [offset, setOffset] = useState<DayTab['offset']>(0);
  const [filter, setFilter] = useState<HomeFilter>('all');
  const [query, setQuery] = useState('');

  const selected = tabs.find((tab) => tab.offset === offset) ?? tabs[1];
  const isToday = selected.offset === 0;
  const feed = useHomeFeed(selected.date, isToday);

  const favoriteIds = useMemo(() => favorites.map((l) => l.id), [favorites]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const hero = useMemo(
    () => (feed.status === 'ready' ? pickHero(feed.fixtures, feed.predictions, feed.freePick, favoriteIds) : null),
    [feed.status, feed.fixtures, feed.predictions, feed.freePick, favoriteIds],
  );
  const filtered = useMemo(
    () => filterFixtures(feed.fixtures, filter, feed.predictions, favoriteSet),
    [feed.fixtures, filter, feed.predictions, favoriteSet],
  );
  const visible = useMemo(() => searchFixtures(filtered, query), [filtered, query]);
  const groups = useMemo(() => groupByCompetition(visible, favoriteIds), [visible, favoriteIds]);
  // Visitors are sent to sign up from a match; members open the match page (VIP parts stay locked there).
  const hrefFor = (fixtureId: number) => (signedIn ? `/predictions/${fixtureId}` : '/register');
  const searching = query.trim() !== '';
  const heroBlock = hero && !searching ? <MatchHero hero={hero} href={hrefFor(hero.fixture.fixture.id)} /> : null;

  return (
    <div className="text-ink">
      <div className={workspace.homeControls}>
      <DayPills tabs={tabs} selected={offset} onSelect={setOffset} filter={filter} onFilter={setFilter} />
      <ProbabilityToggle checked={showProbabilities} onChange={(value) => setPreference(userKey, { showProbabilities: value })} />
      <MatchSearch value={query} onChange={setQuery} />
      {isToday && <CalmNoticeGate><ProbabilityFinder key={`${selected.date}:${signedIn ? user?.id : 'visitor'}:${vip}`}
        fixtures={feed.fixtures} predictions={feed.predictions} vip={vip} signedIn={signedIn}
        status={feed.status === 'error' || feed.predictionStatus === 'error' ? 'error' : feed.status === 'loading' || feed.predictionStatus === 'loading' ? 'loading' : 'ready'}
        onRetry={feed.predictionStatus === 'error' ? feed.retryPredictions : feed.retry} /></CalmNoticeGate>}
      </div>
      {signedIn && <div className="mx-3.5 mt-3 overflow-hidden rounded-card empty:hidden"><TrialLine /></div>}
      <TeamMatchesSearch query={query} />
      <CalmNoticeGate><CouponUpdates /></CalmNoticeGate>
      {feed.status === 'ready' && <CalmNoticeGate><PushOptIn welcome className="mx-3.5 mt-3" /></CalmNoticeGate>}

      {feed.status === 'loading' && (
        <>
          {isToday && <HeroSkeleton />}
          <ListSkeleton showProbabilities={showProbabilities && isToday} />
        </>
      )}

      {feed.status === 'error' && <LoadError onRetry={feed.retry} />}

      {isToday && feed.status === 'ready' && feed.predictionStatus === 'loading' && (
        <p role="status" className="mx-3.5 my-3 text-sm text-ink-muted">{t('Loading predictions…')}</p>
      )}
      {isToday && feed.status === 'ready' && feed.predictionStatus === 'error' && (
        <div role="alert" className="mx-3.5 my-3 rounded-card border border-line p-3 text-sm text-ink">
          <p>{t('Predictions could not be loaded. The match schedule is still available.')}</p>
          <button type="button" onClick={feed.retryPredictions} className="mt-2 min-h-11 text-primary underline">{t('Retry predictions')}</button>
        </div>
      )}

      {feed.status === 'ready' && feed.fixtures.length === 0 && (
        <EmptyDay onSeeTomorrow={offset <= 0 ? () => setOffset(1) : undefined} />
      )}

      {feed.status === 'ready' && feed.fixtures.length > 0 && (
        <>
          {signedIn ? <CalmNoticeGate>{heroBlock}</CalmNoticeGate> : heroBlock}
          {groups.length === 0
            ? searching ? <EmptySearch query={query.trim()} /> : <EmptyFilter onShowAll={() => setFilter('all')} />
            : <MatchList groups={groups} predictions={feed.predictions} hrefFor={hrefFor} vip={vip} showProbabilities={showProbabilities} />}
        </>
      )}

      {signedIn && <BudgetLine />}
      <HomeLegal />
    </div>
  );
}
