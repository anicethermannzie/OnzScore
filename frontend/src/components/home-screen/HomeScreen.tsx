'use client';

import { useMemo, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';
import { BottomBar } from './BottomBar';
import { DayTabs } from './DayTabs';
import { EmptyDay, EmptyFilter, HeroSkeleton, ListSkeleton, LoadError } from './HomeStates';
import { HomeFilters } from './HomeFilters';
import { HomeHeader } from './HomeHeader';
import { HomeLegal } from './HomeLegal';
import { MatchHero } from './MatchHero';
import { MatchList } from './MatchList';
import { buildDayTabs, filterFixtures, groupByCompetition, pickHero, type DayTab, type HomeFilter } from './homeModel';
import { useHomeFeed } from './useHomeFeed';

/**
 * The signed-in home: header, day tabs, the match to watch, filters, matches grouped by
 * competition, bottom bar. Content is one column, at most 560px wide, centred on desktop.
 */
export function HomeScreen() {
  const username = useAuthStore((s) => s.user?.username ?? null);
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

  return (
    <div className="bg-white text-ink">
      <div className="mx-auto w-full max-w-[560px]">
        <HomeHeader username={username} />
        <DayTabs tabs={tabs} selected={offset} onSelect={setOffset} />

        {feed.status === 'loading' && (
          <>
            {isToday && <HeroSkeleton />}
            <ListSkeleton />
          </>
        )}

        {feed.status === 'error' && <LoadError onRetry={feed.retry} />}

        {feed.status === 'ready' && feed.fixtures.length === 0 && (
          <EmptyDay onSeeTomorrow={offset <= 0 ? () => setOffset(1) : undefined} />
        )}

        {feed.status === 'ready' && feed.fixtures.length > 0 && (
          <>
            {hero && <MatchHero hero={hero} />}
            <HomeFilters value={filter} onChange={setFilter} />
            {groups.length === 0
              ? <EmptyFilter onShowAll={() => setFilter('all')} />
              : <MatchList groups={groups} predictions={feed.predictions} />}
          </>
        )}
        <HomeLegal />
      </div>
      <BottomBar active="matches" />
    </div>
  );
}
