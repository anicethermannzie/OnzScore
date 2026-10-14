'use client';

import Link from 'next/link';
import { ArrowRight, Gift } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { PredictionBadge } from '@/components/predictions/PredictionBadge';
import { formatProbability } from '@/lib/utils';
import { useFreePick } from './useFreePick';
import { PushOptIn } from '@/components/pwa/PushOptIn';

/**
 * Today's free pick: the one match whose full analysis — every market, the
 * factor breakdown, deep analysis — is open to everyone. Renders nothing when
 * no fixture qualifies today.
 */
export function FreePickCard({ className, wrapperClassName }: { className?: string; wrapperClassName?: string }) {
  const { t, intlLocale } = useLocale();
  const data = useFreePick();
  if (!data?.pick) return null;
  const { pick, prediction } = data;
  const kickoff = pick.kickoff
    ? new Date(pick.kickoff).toLocaleTimeString(intlLocale, { hour: '2-digit', minute: '2-digit' })
    : null;
  const top = prediction ? Math.max(prediction.home_win, prediction.draw, prediction.away_win) : null;

  const card = (
    <Link
      href={`/predictions/${pick.fixture_id}`}
      className={`group block rounded-lg border border-primary/40 bg-primary/[0.06] p-4 transition-colors hover:border-primary md:p-5 ${className ?? ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 label text-primary">
          <Gift className="h-3.5 w-3.5" aria-hidden="true" /> {t('Free pick of the day')}
        </div>
        <span className="label">{pick.league_name}{kickoff ? ` · ${kickoff}` : ''}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate font-display text-xl font-semibold">
            {pick.home_team} <span className="text-muted-foreground">{t('vs')}</span> {pick.away_team}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('Full analysis unlocked for everyone today: every market and the factor breakdown.')}</p>
        </div>
        <div className="flex items-center gap-3">
          {prediction && <PredictionBadge prediction={prediction.prediction} homeTeam={prediction.home_team} awayTeam={prediction.away_team} />}
          {top !== null && <span className="num text-lg font-semibold text-primary">{formatProbability(top)}</span>}
          <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </div>
      </div>
    </Link>
  );
  return (
    <div className={wrapperClassName}>
      {card}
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
      {t('Free pick of the day: the full analysis of this match is unlocked for everyone.')}
    </div>
  );
}
