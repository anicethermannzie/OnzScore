'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { Star } from 'lucide-react';
import { TeamCrest } from '@/components/brand';
import { HomeLegal } from '@/components/home-screen/HomeLegal';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { MatchList } from '@/components/home-screen/MatchList';
import { buildDayTabs, groupByCompetition } from '@/components/home-screen/homeModel';
import { useHomeFeed } from '@/components/home-screen/useHomeFeed';
import { Block, StateBlock } from '@/components/screens/Block';
import { useHydrated } from '@/hooks/useHydrated';
import { useLocale } from '@/i18n/LocaleProvider';
import { useAuthStore } from '@/stores/authStore';
import { useFavoritesStore } from '@/stores/favoritesStore';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/**
 * Favourites: the matches marked with a star, shown like the Matches list when they are played
 * today, and as plain rows for the other days. Below them, today's matches of the starred
 * competitions. Stars are kept on this device.
 */
export default function FavoritesPage() {
  const { t, dateLocale } = useLocale();
  const hydrated = useHydrated();
  const starred = useFavoritesStore((s) => s.matches);
  const removeMatch = useFavoritesStore((s) => s.removeMatch);
  const leagues = useFavoritesStore((s) => s.leagues);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const vip = useAuthStore((s) => s.isAuthenticated && s.user?.plan === 'vip');
  const today = useMemo(() => buildDayTabs()[1].date, []);
  const feed = useHomeFeed(today, true);
  const hrefFor = (id: number) => (signedIn ? `/predictions/${id}` : '/register');

  const starredIds = useMemo(() => new Set(starred.map((m) => m.id)), [starred]);
  const leagueIds = useMemo(() => leagues.map((l) => l.id), [leagues]);
  // Starred matches played today come from the day's feed, so they carry the score and the figures.
  const todayStarred = useMemo(() => feed.fixtures.filter((f) => starredIds.has(f.fixture.id)), [feed.fixtures, starredIds]);
  const todayIds = useMemo(() => new Set(todayStarred.map((f) => f.fixture.id)), [todayStarred]);
  const otherDays = useMemo(
    () => starred.filter((m) => !todayIds.has(m.id)).sort((a, b) => a.date.localeCompare(b.date)),
    [starred, todayIds],
  );
  const fromLeagues = useMemo(() => {
    const set = new Set(leagueIds);
    return feed.fixtures.filter((f) => set.has(f.league.id) && !starredIds.has(f.fixture.id));
  }, [feed.fixtures, leagueIds, starredIds]);

  if (!hydrated) return <ListSkeleton groups={2} />;

  const nothing = starred.length === 0 && leagues.length === 0;
  const heading = 'px-5 pt-5 text-[13.5px] font-semibold text-ink-muted';

  return (
    <>
      {nothing && (
        <StateBlock
          title={t('No favorite yet.')}
          text={t('Open a match and touch the star at the top right: it will be listed here. You can also star a whole competition.')}
          action={{ label: t("See today's matches"), href: '/' }}
        />
      )}

      {todayStarred.length > 0 && (
        <>
          <h2 className={heading}>{t('Your matches today')}</h2>
          <MatchList groups={groupByCompetition(todayStarred, leagueIds)} predictions={feed.predictions} hrefFor={hrefFor} vip={vip} />
        </>
      )}

      {otherDays.length > 0 && (
        <>
          <h2 className={heading}>{feed.status === 'ready' ? t('Your other matches') : t('Your matches')}</h2>
          <Block as="div">
            <ul>
              {otherDays.map((m) => (
                <li key={m.id} className="flex items-center border-b border-chalk last:border-b-0">
                  <Link href={hrefFor(m.id)} className={`flex min-h-[60px] min-w-0 flex-1 items-center gap-2 px-3 py-2 ${focusRing}`}>
                    <TeamCrest src={m.home.logo} name="" size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15.5px] font-semibold text-ink">{m.home.name} – {m.away.name}</span>
                      <span className="block truncate text-[13.5px] text-ink-muted">
                        {format(new Date(m.date), 'EEE d MMM, HH:mm', { locale: dateLocale })}, {m.league.name}
                      </span>
                    </span>
                    <TeamCrest src={m.away.logo} name="" size={22} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeMatch(m.id)}
                    aria-label={t('Remove {name} from favorites', { name: `${m.home.name} – ${m.away.name}` })}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pitch ${focusRing}`}
                  >
                    <Star className="h-5 w-5 fill-current" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </Block>
        </>
      )}

      {leagues.length > 0 && (
        <>
          <h2 className={heading}>{t('Your competitions today')}</h2>
          {feed.status === 'loading' ? <ListSkeleton groups={1} />
            : feed.status === 'error' ? <StateBlock alert title={t('We could not load the matches.')} action={{ label: t('Try again'), onClick: feed.retry }} />
              : fromLeagues.length === 0 ? <p className="px-5 pt-2 text-[15px] text-ink-muted">{t('None of your competitions plays today.')}</p>
                : <MatchList groups={groupByCompetition(fromLeagues, leagueIds)} predictions={feed.predictions} hrefFor={hrefFor} vip={vip} />}
        </>
      )}

      <HomeLegal />
    </>
  );
}
