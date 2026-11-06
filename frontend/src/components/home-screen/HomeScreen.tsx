'use client';

import { useMemo, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';
import { BottomBar } from './BottomBar';
import { BudgetLine } from './BudgetLine';
import { CalmNoticeGate } from './CalmLine';
import { DayTabs } from './DayTabs';
import { EmptyDay, EmptyFilter, HeroSkeleton, ListSkeleton, LoadError } from './HomeStates';
import { HomeFilters } from './HomeFilters';
import { HomeHeader } from './HomeHeader';
import { HomeLegal } from './HomeLegal';
import { MatchHero } from './MatchHero';
import { MatchList } from './MatchList';
import { TrialLine } from './TrialLine';
import { buildDayTabs, filterFixtures, groupByCompetition, pickHero, type DayTab, type HomeFilter } from './homeModel';
import { useHomeFeed } from './useHomeFeed';

/**
 * The signed-in home: header, day tabs, the match to watch, filters, matches grouped by
 * competition, bottom bar. Content is one column, at most 560px wide, centred on desktop.
 */
export function HomeScreen() {
  const username = useAuthStore((s) => s.user?.username ?? null);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const favorites = useFavoritesStore((s) => s.leagues);
  const tabs = useMemo(() => buildDayTabs(), []);
  const [offset, setOffset] = useState<DayTab['offset']>(0);
  const [filter, setFilter] = useState<HomeFilter>('all');

  const selected = tabs.find((tab) => tab.offset === offset) ?? tabs[1];
  const isToday = selected.offset === 0;
  const feed = useHomeFeed(selected.date, isToday);

  const favoriteIds = useMemo(() => favorites.map((l) => l.id), [favorites]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const hero = useMemo(
    () => (feed.status === 'ready' ? pickHero(feed.fixtures, feed.predictions, feed.freePick, favoriteIds) : null),
    [feed.status, feed.fixtures, feed.predictions, feed.freePick, favoriteIds],
  );
  const visible = useMemo(
    () => filterFixtures(feed.fixtures, filter, feed.predictions, favoriteSet),
    [feed.fixtures, filter, feed.predictions, favoriteSet],
  );
  const groups = useMemo(() => groupByCompetition(visible, favoriteIds), [visible, favoriteIds]);
  // Visitors are sent to sign up from a match; members open the match page (VIP parts stay locked there).
  const hrefFor = (fixtureId: number) => (signedIn ? `/predictions/${fixtureId}` : '/register');

  return (
    <div className="bg-white text-ink">
      <div className="mx-auto w-full max-w-[560px]">
        <HomeHeader username={username} />
        <DayTabs tabs={tabs} selected={offset} onSelect={setOffset} />
        {signedIn && <TrialLine />}

        {feed.status === 'loading' && (
          <>
            {isToday && <HeroSkeleton />}
            {signedIn && <BudgetLine />}
            <ListSkeleton />
          </>
        )}

        {feed.status === 'error' && (
          <>
            {signedIn && <BudgetLine />}
            <LoadError onRetry={feed.retry} />
          </>
        )}

        {feed.status === 'ready' && feed.fixtures.length === 0 && (
          <>
            {signedIn && <BudgetLine />}
            <EmptyDay onSeeTomorrow={offset <= 0 ? () => setOffset(1) : undefined} />
          </>
        )}

        {feed.status === 'ready' && feed.fixtures.length > 0 && (
          <>
            {signedIn ? <CalmNoticeGate>{hero && <MatchHero hero={hero} href={hrefFor(hero.fixture.fixture.id)} />}</CalmNoticeGate> : hero && <MatchHero hero={hero} href={hrefFor(hero.fixture.fixture.id)} />}
            {signedIn && <BudgetLine />}
            <HomeFilters value={filter} onChange={setFilter} />
            {groups.length === 0
              ? <EmptyFilter onShowAll={() => setFilter('all')} />
              : <MatchList groups={groups} predictions={feed.predictions} hrefFor={hrefFor} />}
          </>
        )}
        <HomeLegal />
      </div>
      <BottomBar active="matches" signedIn={signedIn} />
    </div>
  );
}
