'use client';

import Link from 'next/link';
import { ChevronRight, Lock } from 'lucide-react';
import { CountryFlag, ProbabilityBar, TeamCrest } from '@/components/brand';
import { countryName } from '@/lib/countryName';
import { cn, formatTime, isMatchFinished, isMatchHalftime, isMatchInProgress } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import { marketPills, percentagesOf, type CompetitionGroup, type MarketKey, type MarketPill } from './homeModel';
import type { ApiFixture, Prediction } from '@/types';
import workspace from '@/components/shell/workspace.module.css';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';

/** Short label on the pill and its full name for screen readers. */
function useMarketLabels(): Record<MarketKey, { short: string; full: string }> {
  const { t, locale } = useLocale();
  const line = locale === 'fr' ? '2,5' : '2.5';
  return {
    home: { short: '1', full: t('Home win') },
    draw: { short: locale === 'fr' ? 'N' : 'X', full: t('Draw') },
    away: { short: '2', full: t('Away win') },
    under: { short: `−${line}`, full: t('Under 2.5 goals') },
    over: { short: `+${line}`, full: t('Over 2.5 goals') },
    btts: { short: 'BTTS', full: t('Both teams score') },
  };
}

const pillBox = 'flex h-11 flex-col items-center justify-center rounded-[10px] leading-none';

function Pill({ pill, label, gap }: { pill: MarketPill; label: { short: string; full: string }; gap: string }) {
  return (
    <li className={cn(pillBox, pill.strong ? 'bg-tint-strong' : 'bg-field')}>
      <span aria-hidden="true" className="text-[11.5px] text-ink-muted">{label.short}</span>
      <span className="sr-only">{label.full} </span>
      <span className={cn('mt-1 text-[16px] tabular-nums', pill.strong ? 'font-bold text-pitch' : 'font-semibold text-ink')}>
        {pill.value ?? '–'}
        {pill.value !== null && <span className="sr-only">{gap}%</span>}
      </span>
    </li>
  );
}

/**
 * The six figures of a match, in percent. Free members see the three results; the three goal
 * figures are one gold padlock group that leads to the plans (one link, not three).
 */
export function MarketPills({ prediction, vip }: { prediction: Prediction; vip: boolean }) {
  const { t, locale } = useLocale();
  const labels = useMarketLabels();
  const gap = locale === 'fr' ? ' ' : '';
  const pills = marketPills(prediction, vip);
  const open = pills.filter((pill) => !pill.locked);
  const locked = pills.filter((pill) => pill.locked);

  return (
    <div className="mt-2 grid grid-cols-6 gap-1.5">
      <ul aria-label={t('Model probabilities, in percent')} className="grid gap-1.5" style={{ gridColumn: `span ${open.length}`, gridTemplateColumns: `repeat(${open.length}, minmax(0, 1fr))` }}>
        {open.map((pill) => <Pill key={pill.key} pill={pill} label={labels[pill.key]} gap={gap} />)}
      </ul>
      {locked.length > 0 && (
        <Link
          href="/vip"
          aria-label={t('Goal figures are for VIP members. See the plans.')}
          className={cn('relative z-10 grid gap-1.5 rounded-[10px]', focusRing)}
          style={{ gridColumn: `span ${locked.length}`, gridTemplateColumns: `repeat(${locked.length}, minmax(0, 1fr))` }}
        >
          {locked.map((pill) => (
            <span key={pill.key} aria-hidden="true" className={cn(pillBox, 'bg-gold-bg')}>
              <span className="text-[11.5px] text-gold-text">{labels[pill.key].short}</span>
              <Lock className="mt-1 h-4 w-4 text-gold-text" strokeWidth={2} />
            </span>
          ))}
        </Link>
      )}
    </div>
  );
}

/**
 * One match. Line 1: live minute, crest, "Home – Away", crest, kick-off time (or the score once
 * it has started). Line 2: the probability bar. Line 3: the six figures. Lines 2 and 3 are
 * hidden when the member switched probabilities off, or when the model has none for this match.
 * The whole row opens the match; the padlocks sit above that link and open the plans.
 */
export function MatchRow({ fixture, prediction, href, vip = false, showProbabilities = true }: {
  fixture: ApiFixture; prediction?: Prediction; href: string; vip?: boolean; showProbabilities?: boolean;
}) {
  const { t, locale } = useLocale();
  const { home, away } = fixture.teams;
  const status = fixture.fixture.status;
  const live = isMatchInProgress(status.short);
  const started = live || isMatchFinished(status.short);
  const time = formatTime(fixture.fixture.date);
  const hasScore = started && fixture.goals.home !== null && fixture.goals.away !== null;
  const gap = locale === 'fr' ? ' ' : '';
  const p = prediction && showProbabilities ? percentagesOf(prediction) : null;
  const minute = isMatchHalftime(status.short) ? t('HT') : status.elapsed !== null ? `${status.elapsed}′` : t('Live');

  return (
    <li className={cn(workspace.fixture, 'relative border-b border-chalk transition-colors last:border-b-0 motion-reduce:transition-none')}>
      <div className={workspace.desktopFixture}>
        <Link href={href} className={workspace.desktopTeams}>
          <span className={workspace.fixtureTime}>{live ? `${t('Live')} · ${minute}` : time}{hasScore ? ` · ${fixture.goals.home} – ${fixture.goals.away}` : ''}</span>
          <span><TeamCrest src={home.logo} name="" size={36} />{home.name}</span>
          <span><TeamCrest src={away.logo} name="" size={36} />{away.name}</span>
        </Link>
        {showProbabilities && <div className={workspace.marketColumns}>
          {([
            [t('Home win'), p?.home], [t('Draw'), p?.draw], [t('Away win'), p?.away],
          ] as const).map(([label, value]) => <div key={label}>
            <span>{label}</span>
            <Link href={href} aria-label={`${home.name} – ${away.name}: ${label}${value === undefined ? '' : ` ${value}%`}`} data-favorite={value !== undefined && value === Math.max(p!.home,p!.draw,p!.away)}>{value === undefined ? '—' : `${value}${gap}%`}</Link>
          </div>)}
        </div>}
      </div>
      <div className={workspace.mobileFixture}>
      <div className="flex min-h-[32px] items-center gap-2">
        {live && (
          <span className="shrink-0 rounded-md bg-down px-1.5 py-1 text-[12.5px] font-bold leading-none tabular-nums text-white">
            <span className="sr-only">{t('Live')} </span>{minute}
          </span>
        )}
        <Link
          href={href}
          aria-label={hasScore
            ? t('{home} {hg}, {away} {ag}', { home: home.name, away: away.name, hg: fixture.goals.home!, ag: fixture.goals.away! })
            : t('{home} vs {away}, {time}', { home: home.name, away: away.name, time })}
          className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-md after:absolute after:inset-0 after:content-[""]', focusRing)}
        >
          <TeamCrest src={home.logo} name="" size={22} />
          <span className="flex min-w-0 items-baseline text-[16px] font-semibold tracking-snug text-ink">
            <span className="truncate">{home.name}</span>
            <span aria-hidden="true" className="shrink-0 px-1.5 text-ink-muted">–</span>
            <span className="truncate">{away.name}</span>
          </span>
          <TeamCrest src={away.logo} name="" size={22} />
        </Link>
        <span className={cn('shrink-0 pl-1 text-[15px] tabular-nums text-ink', hasScore ? 'font-bold' : 'font-semibold')}>
          {hasScore ? `${fixture.goals.home} – ${fixture.goals.away}` : time}
        </span>
      </div>

      {p && prediction && (
        <>
          <ProbabilityBar
            home={p.home} draw={p.draw} away={p.away} gap={gap} className="mt-2"
            label={t('Home win {h} %, draw {d} %, away win {a} %', { h: p.home, d: p.draw, a: p.away })}
          />
          <MarketPills prediction={prediction} vip={vip} />
        </>
      )}
      </div>
    </li>
  );
}

/**
 * Matches grouped by competition. One white block per competition (not one per match): a header
 * that opens the competition (flag, name, country, chevron), then its matches separated by a line.
 */
export function MatchList({ groups, predictions, hrefFor, vip = false, showProbabilities = true }: {
  groups: CompetitionGroup[]; predictions: Map<number, Prediction>; hrefFor: (fixtureId: number) => string;
  vip?: boolean; showProbabilities?: boolean;
}) {
  const { t, intlLocale } = useLocale();
  return (
    <div className="space-y-4 px-3.5 pb-2 pt-4">
      {groups.map((group) => {
        const country = group.country ? countryName(group.country, group.flag, intlLocale, t) : '';
        return (
          <section key={group.leagueId} aria-label={t(group.name)} className="overflow-hidden rounded-card border border-chalk bg-surface shadow-block">
            <Link
              href={`/leagues/${group.leagueId}`}
              className={cn('flex min-h-[52px] items-center gap-3 border-b border-chalk px-3', 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch')}
            >
              <CountryFlag src={group.flag} name="" size={22} />
              <h2 className="min-w-0 truncate text-[17px] font-bold tracking-snug text-ink">{t(group.name)}</h2>
              {country && <span className="shrink-0 text-[13.5px] text-ink-muted">{country}</span>}
              <ChevronRight className="ml-auto h-5 w-5 shrink-0 text-ink-muted" strokeWidth={2} aria-hidden="true" />
            </Link>
            <ul>
              {group.fixtures.map((fixture) => (
                <MatchRow
                  key={fixture.fixture.id}
                  fixture={fixture}
                  prediction={predictions.get(fixture.fixture.id)}
                  href={hrefFor(fixture.fixture.id)}
                  vip={vip}
                  showProbabilities={showProbabilities}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
