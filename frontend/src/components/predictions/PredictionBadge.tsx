'use client';

import { cn, getPredictionColors } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import type { Prediction } from '@/types';

interface PredictionBadgeProps {
  prediction: Prediction['prediction'];
  homeTeam?: string;
  awayTeam?: string;
  className?: string;
}

const LABELS: Record<Prediction['prediction'], string> = {
  HOME_WIN: tk('Home Win'),
  DRAW:     tk('Draw'),
  AWAY_WIN: tk('Away Win'),
};

const GLYPH: Record<Prediction['prediction'], string> = {
  HOME_WIN: '1',
  DRAW:     'X',
  AWAY_WIN: '2',
};

export function PredictionBadge({
  prediction,
  homeTeam,
  awayTeam,
  className,
}: PredictionBadgeProps) {
  const t = useT();
  const colors = getPredictionColors(prediction);

  const label =
    prediction === 'HOME_WIN' && homeTeam
      ? t('{team} win', { team: homeTeam })
      : prediction === 'AWAY_WIN' && awayTeam
      ? t('{team} win', { team: awayTeam })
      : t(LABELS[prediction]);

  return (
    <span className={cn('tick border', colors.text, colors.bg, colors.border, className)}>
      <span className="opacity-60">{GLYPH[prediction]}</span>
      {label}
    </span>
  );
}

