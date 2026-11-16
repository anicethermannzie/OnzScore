'use client';

import { Info, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { Prediction } from '@/types';
import { useT } from '@/i18n/LocaleProvider';
import { VipText } from '@/components/common/VipText';

// ── Factor config ─────────────────────────────────────────────────────────────

interface Factor {
  key:     string;
  label:   string;
  weight:  number;
  home:    number;
  away:    number;
  tooltip: string;
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface AlgorithmBreakdownProps {
  prediction: Prediction;
  className?: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function AlgorithmBreakdown({ prediction, className }: AlgorithmBreakdownProps) {
  const t = useT();
  const { factors, home_team, away_team } = prediction;

  // The server withholds the factor breakdown from free plans — it is a VIP row
  // on the pricing page — so the data genuinely is not in this response. Say so
  // plainly instead of rendering a chart full of zeroes.
  if (!factors) {
    return (
      <div
        className={cn(
          'flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card/50 py-8 px-4 text-center',
          className,
        )}
      >
        <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground"><VipText>{t('Factor breakdown is a VIP feature')}</VipText></p>
        <p className="text-xs text-muted-foreground max-w-[280px]">
          {t('See exactly how form, head-to-head, venue, expected goals and market consensus combine into this prediction.')}
        </p>
      </div>
    );
  }

  const factorList: Factor[] = [
    {
      key:     'form',
      label:   t('Recent Form'),
      weight:  30,
      home:    factors.home_form_score,
      away:    factors.away_form_score,
      tooltip: t('Points from up to 5 available matches: 3 per win, 1 per draw, divided by the points possible in that sample.'),
    },
    {
      key:     'h2h',
      label:   t('Head to Head'),
      weight:  20,
      home:    factors.home_h2h_score,
      away:    factors.away_h2h_score,
      tooltip: t('Win/draw/loss record across last 10 head-to-head meetings.'),
    },
    {
      key:     'venue',
      label:   t('Home / Away Advantage'),
      weight:  15,
      home:    factors.home_home_win_rate,
      away:    factors.away_away_win_rate,
      tooltip: t("Home team's home win rate vs away team's away win rate this season."),
    },
    {
      key:     'goals',
      label:   t('Expected Goals'),
      weight:  20,
      home:    factors.home_expected_goals,
      away:    factors.away_expected_goals,
      tooltip: t('Goal estimate from season scoring and conceding averages, adjusted for sample size.'),
    },
    {
      key:     'odds',
      label:   t('Bookmaker Consensus'),
      weight:  15,
      home:    factors.home_odds_probability ?? 0,
      away:    factors.away_odds_probability ?? 0,
      tooltip: t('Bookmaker-implied probabilities from available match odds.'),
    },
  ].filter(f => f.key !== 'odds' || (factors.home_odds_probability != null && factors.away_odds_probability != null));

  return (
    <div className={cn('space-y-5', className)}>
      {/* Team labels */}
      <div className="flex items-center justify-between text-[12px] font-semibold">
        <span className="text-primary truncate">{home_team}</span>
        <span className="label shrink-0 px-2">{t('vs')}</span>
        <span className="text-down truncate text-right">{away_team}</span>
      </div>

      {factorList.map((f) => {
        const homeKnown = f.key === 'form' ? Boolean(factors.evidence?.home.form)
          : f.key === 'venue' ? Boolean(factors.evidence?.home.venue) : true;
        const awayKnown = f.key === 'form' ? Boolean(factors.evidence?.away.form)
          : f.key === 'venue' ? Boolean(factors.evidence?.away.venue) : true;
        const total     = f.home + f.away || 1;
        const homeW     = (f.home / total) * 100;
        const awayW     = (f.away / total) * 100;
        const homeleads = f.home >= f.away;
        const delta     = Math.abs(f.home - f.away);
        const isEven    = delta < 0.04;

        return (
          <div key={f.key} className="space-y-1.5">
            {/* Header row */}
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-medium flex-1">{f.label}</span>
              <span className="num text-[13px] text-muted-foreground bg-muted rounded-sm px-1.5 py-0.5 shrink-0">
                {f.weight}%
              </span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label={t('About {topic}', { topic: f.label })} className="shrink-0">
                    <Info className="h-3 w-3 text-muted-foreground/50 cursor-help" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[220px] text-xs">
                  {f.tooltip}
                </TooltipContent>
              </Tooltip>
            </div>

            {/* Score values */}
            <div className="flex items-center justify-between">
              <span className={cn('num text-[13px] font-semibold', homeleads ? 'text-primary' : 'text-muted-foreground')}>
                {!homeKnown ? t('Not available') : f.key === 'goals' ? f.home.toFixed(1) : `${(f.home * 100).toFixed(0)}%`}
              </span>
              <span className={cn('num text-[13px] font-semibold', !homeleads ? 'text-down' : 'text-muted-foreground')}>
                {!awayKnown ? t('Not available') : f.key === 'goals' ? f.away.toFixed(1) : `${(f.away * 100).toFixed(0)}%`}
              </span>
            </div>

            {/* Dual bar — abutting, hard edges */}
            {homeKnown && awayKnown && <div className="flex h-1.5 overflow-hidden bg-muted">
              <div className={cn('h-full', homeleads ? 'bg-primary' : 'bg-primary/30')} style={{ width: `${homeW}%` }} />
              <div className={cn('h-full', !homeleads ? 'bg-down' : 'bg-down/30')} style={{ width: `${awayW}%` }} />
            </div>}

            {/* Favour label */}
            <p className="label normal-case tracking-normal text-muted-foreground/70">
              {!homeKnown || !awayKnown ? (factors.evidence ? t('Missing records use a neutral model input.') : t('Historical sample unavailable for this saved prediction.')) : isEven ? t('Evenly matched') : t('Favours {team}', { team: homeleads ? home_team : away_team })}
            </p>
          </div>
        );
      })}
    </div>
  );
}

