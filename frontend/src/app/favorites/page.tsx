'use client';

import { useMemo } from 'react';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton, LoadError } from '@/components/home-screen/HomeStates';
import { MatchList } from '@/components/home-screen/MatchList';
import { buildDayTabs, groupByCompetition } from '@/components/home-screen/homeModel';
import { useHomeFeed } from '@/components/home-screen/useHomeFeed';
import { StateBlock } from '@/components/screens/Block';
import { useHydrated } from '@/hooks/useHydrated';
import { useT } from '@/i18n/LocaleProvider';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';

/**
 * Favourites: today's matches of the competitions the person starred, shown like the Matches list.
 * Stars on single matches and their notifications arrive with phase B of the redesign.
 */
export default function FavoritesPage() {
  const t = useT();
  const hydrated = useHydrated();
  const favorites = useFavoritesStore((s) => s.leagues);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const vip = useAuthStore((s) => s.isAuthenticated && s.user?.plan === 'vip');
  const today = useMemo(() => buildDayTabs()[1].date, []);
  const feed = useHomeFeed(today, true);

  const ids = useMemo(() => favorites.map((l) => l.id), [favorites]);
  const groups = useMemo(() => {
    const set = new Set(ids);
    return groupByCompetition(feed.fixtures.filter((f) => set.has(f.league.id)), ids);
  }, [feed.fixtures, ids]);
  const hrefFor = (id: number) => (signedIn ? `/predictions/${id}` : '/register');

  if (!hydrated || feed.status === 'loading') return <ListSkeleton groups={2} />;

  return (
    <>
      {ids.length === 0 ? (
        <StateBlock
          title={t('No favorite yet.')}
          text={t('Open a competition and touch its star: its matches will be listed here every day.')}
          action={{ label: t('Choose competitions'), href: '/leagues' }}
        />
      ) : feed.status === 'error' ? <LoadError onRetry={feed.retry} />
        : groups.length === 0 ? (
          <StateBlock
            title={t('None of your favorites plays today.')}
            action={{ label: t("See today's matches"), href: '/' }}
          />
        ) : <MatchList groups={groups} predictions={feed.predictions} hrefFor={hrefFor} vip={vip} />}
      <HomeLegal />
    </>
  );
}
