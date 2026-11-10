'use client';

import { useMemo } from 'react';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { MatchList } from '@/components/home-screen/MatchList';
import { groupByCompetition } from '@/components/home-screen/homeModel';
import { useTodayPredictions } from '@/components/home-screen/useHomeFeed';
import { StateBlock } from '@/components/screens/Block';
import { useLiveMatches } from '@/hooks/useLiveMatches';
import { useT } from '@/i18n/LocaleProvider';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';

/** Matches being played now, grouped by competition, scores updated over Socket.IO. */
export default function LivePage() {
  const t = useT();
  const { fixtures, loading, failed, retry } = useLiveMatches();
  const predictions = useTodayPredictions();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const vip = useAuthStore((s) => s.isAuthenticated && s.user?.plan === 'vip');
  const favorites = useFavoritesStore((s) => s.leagues);
  const groups = useMemo(() => groupByCompetition(fixtures, favorites.map((l) => l.id)), [fixtures, favorites]);
  const hrefFor = (id: number) => (signedIn ? `/predictions/${id}` : '/register');

  return (
    <>
      {loading && fixtures.length === 0 ? <ListSkeleton groups={2} />
        : failed ? <StateBlock alert title={t('We could not load the live matches.')} action={{ label: t('Try again'), onClick: retry }} />
          : groups.length === 0 ? (
            <StateBlock
              title={t('No match is being played right now.')}
              text={t('Live matches appear here as soon as they kick off.')}
              action={{ label: t("See today's matches"), href: '/' }}
            />
          ) : <MatchList groups={groups} predictions={predictions} hrefFor={hrefFor} vip={vip} />}
      <HomeLegal />
    </>
  );
}
