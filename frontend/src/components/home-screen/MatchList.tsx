'use client';

import Link from 'next/link';
import { CountryFlag, PitchProbability, TeamCrest } from '@/components/brand';
import { countryName } from '@/lib/countryName';
import { formatTime, isMatchInProgress } from '@/lib/utils';
import { useLocale, useT } from '@/i18n/LocaleProvider';
import { percentagesOf, type CompetitionGroup } from './homeModel';
import type { ApiFixture, Prediction } from '@/types';

/** One match: kick-off time, both teams, and the three probabilities. The whole row is the link. */
export function MatchRow({ fixture, prediction, href }: { fixture: ApiFixture; prediction?: Prediction; href: string }) {
  const t = useT();
  const { home, away } = fixture.teams;
  const status = fixture.fixture.status;
  const live = isMatchInProgress(status.short);
  const time = formatTime(fixture.fixture.date);
  const p = prediction ? percentagesOf(prediction) : null;

  return (
    <li className="border-b border-chalk last:border-b-0">
      <Link
        href={href}
        aria-label={t('{home} vs {away}, {time}', { home: home.name, away: away.name, time })}
        className="flex min-h-[72px] items-center gap-3 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch"
      >
        <span className="w-[46px] shrink-0 text-[15px] font-bold tabular-nums text-ink">
          {live && status.elapsed !== null ? `${status.elapsed}′` : time}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          {([[home, fixture.goals.home], [away, fixture.goals.away]] as const).map(([team, goals]) => (
            <span key={team.id} className="flex items-center gap-2.5">
              <TeamCrest src={team.logo} name={team.name} size={20} />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{team.name}</span>
              {goals !== null && <span className="text-[15px] font-bold tabular-nums text-ink">{goals}</span>}
            </span>
          ))}
        </span>
        {p && <PitchProbability home={p.home} draw={p.draw} away={p.away} label={t('Home win {h} %, draw {d} %, away win {a} %', { h: p.home, d: p.draw, a: p.away })} className="shrink-0" />}
      </Link>
    </li>
  );
}

/** Matches grouped by competition: a header (flag, name, country), then plain rows separated by a chalk line. */
export function MatchList({ groups, predictions, hrefFor }: { groups: CompetitionGroup[]; predictions: Map<number, Prediction>; hrefFor: (fixtureId: number) => string }) {
  const { t, intlLocale } = useLocale();
  return (
    <div className="px-5 pb-6">
      {groups.map((group) => {
        const country = countryName(group.country, group.flag, intlLocale, t);
        return (
        <section key={group.leagueId} aria-label={t(group.name)}>
          <div className="flex items-center gap-3 pb-2 pt-6">
            <CountryFlag src={group.flag} name={country} size={22} />
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-bold leading-tight text-ink">{t(group.name)}</h2>
              <p className="truncate text-[13.5px] leading-tight text-ink-muted">{country}</p>
            </div>
          </div>
          <ul className="border-t border-chalk">
            {group.fixtures.map((fixture) => (
              <MatchRow key={fixture.fixture.id} fixture={fixture} prediction={predictions.get(fixture.fixture.id)} href={hrefFor(fixture.fixture.id)} />
            ))}
          </ul>
        </section>
        );
      })}
    </div>
  );
}
