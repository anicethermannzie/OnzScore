'use client';

import Link from 'next/link';
import { ArrowRight, Check, Gift, Minus, X } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn, formatProbability } from '@/lib/utils';
import { useFreePick } from './useFreePick';
import { PushOptIn } from '@/components/pwa/PushOptIn';
import { WinsInWords } from '@/components/common/PlainOdds';
import type { FreePickResult, MatchOutcome } from '@/types';

function useCallLabel() {
  const { t } = useLocale();
  return (outcome: MatchOutcome, home: string, away: string) =>
    outcome === 'HOME_WIN' ? t('{team} win', { team: home })
      : outcome === 'AWAY_WIN' ? t('{team} win', { team: away })
        : t('Draw');
}

/**
 * The last free picks and how they ended — losses included. Visitors judge
 * the product on this, so it is shown as it is.
 */
export function FreePickHistory({ results }: { results: FreePickResult[] }) {
  const { t } = useLocale();
  const callLabel = useCallLabel();
  const finished = results.filter((r) => r.outcome === 'won' || r.outcome === 'lost');
  if (results.length === 0) return null;
  const won = finished.filter((r) => r.outcome === 'won').length;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="label">{t('Our last free picks')}</p>
        {finished.length > 0 && <p className="text-xs text-muted-foreground">{t('{won} won out of {total}', { won, total: finished.length })}</p>}
      </div>
      <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {results.map((r) => {
          const icon = r.outcome === 'won' ? <Check className="h-3.5 w-3.5" aria-hidden="true" />
            : r.outcome === 'lost' ? <X className="h-3.5 w-3.5" aria-hidden="true" />
              : <Minus className="h-3.5 w-3.5" aria-hidden="true" />;
          const status = r.outcome === 'won' ? t('Won') : r.outcome === 'lost' ? t('Lost') : r.outcome === 'void' ? t('Void') : t('Pending');
          return (
            <li key={r.fixture_id} className={cn('min-w-[150px] shrink-0 rounded-md border px-3 py-2 text-xs',
              r.outcome === 'won' ? 'border-primary/40 bg-primary/[0.06]' : r.outcome === 'lost' ? 'border-down/40 bg-down/[0.06]' : 'border-border')}>
              <div className={cn('flex items-center gap-1 font-semibold', r.outcome === 'won' ? 'text-primary' : r.outcome === 'lost' ? 'text-down' : 'text-muted-foreground')}>
                {icon} {status}
                {r.home_goals !== null && r.away_goals !== null && <span className="num ml-auto text-foreground">{r.home_goals}–{r.away_goals}</span>}
              </div>
              <p className="mt-1 truncate text-foreground">{r.home_team} – {r.away_team}</p>
              {r.predicted && <p className="truncate text-muted-foreground">{t('Our pick')}: {callLabel(r.predicted, r.home_team, r.away_team)}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Today's free pick, shown first on the home page: the one match whose full
 * analysis is open to everyone, with yesterday's results underneath.
 */
export function FreePickCard({ className, wrapperClassName }: { className?: string; wrapperClassName?: string }) {
  const { t, intlLocale } = useLocale();
  const callLabel = useCallLabel();
  const data = useFreePick();
  if (!data?.pick && !data?.history?.length) return null;
  const pick = data.pick;
  const prediction = data.prediction;
  const kickoff = pick?.kickoff
    ? new Date(pick.kickoff).toLocaleTimeString(intlLocale, { hour: '2-digit', minute: '2-digit' })
    : null;
  const top = prediction ? Math.max(prediction.home_win, prediction.draw, prediction.away_win) : null;

  return (
    <div id="free-pick" className={cn('scroll-mt-20', wrapperClassName)}>
      {pick ? (
        <Link
          href={`/predictions/${pick.fixture_id}`}
          className={cn('group block rounded-xl border border-primary/40 bg-primary/[0.06] p-5 transition-colors hover:border-primary md:p-6', className)}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-primary">
              <Gift className="h-4 w-4" aria-hidden="true" /> {t('Free pick of the day')}
            </div>
            <span className="label">{pick.league_name}{kickoff ? ` · ${kickoff}` : ''}</span>
          </div>
          <h2 className="mt-3 font-display text-2xl font-semibold leading-tight md:text-3xl">
            {pick.home_team} <span className="text-muted-foreground">–</span> {pick.away_team}
          </h2>
          {prediction ? (
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
              <div>
                <p className="label">{t('Our pick')}</p>
                <p className="mt-0.5 text-lg font-semibold">{callLabel(prediction.prediction, prediction.home_team, prediction.away_team)}</p>
              </div>
              {top !== null && (
                <div>
                  <p className="label">{t('Probability')}</p>
                  <p className="num mt-0.5 text-lg font-semibold text-primary">{formatProbability(top)}</p>
                </div>
              )}
              {top !== null && <WinsInWords p={top} className="basis-full -mt-1" />}
              <span className="ml-auto inline-flex items-center gap-2 rounded bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">
                {t('See the full analysis')} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{t('Unlocked for everyone today: both teams score, total goals and the factor breakdown.')}</p>
          )}
        </Link>
      ) : (
        <p className="rounded-xl border border-border p-5 text-sm text-muted-foreground">{t('Today’s free pick will appear here once today’s matches are analysed.')}</p>
      )}
      <FreePickHistory results={data.history ?? []} />
      <PushOptIn className="mt-3" />
    </div>
  );
}

/** Small banner for the match page when this fixture is today's free pick. */
export function FreePickBanner({ fixtureId }: { fixtureId: number }) {
  const { t } = useLocale();
  const data = useFreePick();
  if (data?.pick?.fixture_id !== fixtureId) return null;
  return (
    <div className="mt-5 flex items-center gap-2 rounded-lg border border-[#00d084]/40 bg-[#00d084]/10 px-4 py-3 text-sm text-[#00d084]">
      <Gift className="h-4 w-4 shrink-0" aria-hidden="true" />
      {t('Free pick of the day: both teams score, total goals and the factor breakdown are unlocked for everyone on this match.')}
    </div>
  );
}
