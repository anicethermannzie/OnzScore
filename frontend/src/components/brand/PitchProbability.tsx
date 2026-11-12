import { useId } from 'react';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';

const W = 88;
const H = 30;

export interface PitchProbabilityProps {
  /** Probabilities in percent (0-100): home win, draw, away win. */
  home: number;
  draw: number;
  away: number;
  /** Overrides the spoken description (e.g. for another language). */
  label?: string;
  className?: string;
}

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);

/**
 * A mini pitch read as a bar: home win fills from the left (pitch), away win from
 * the right (mint), the draw is the space left in the middle. The three figures
 * sit underneath; the highest is the only one in bold.
 */
export function PitchProbability({ home, draw, away, label, className }: PitchProbabilityProps) {
  const clipId = useId();
  const { locale } = useLocale();
  const gap = locale === 'fr' ? '\u00A0' : '';
  const h = clamp(home);
  const d = clamp(draw);
  const a = clamp(away);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const homeW = round2((h / 100) * W);
  const awayW = round2((a / 100) * W);
  const top = Math.max(h, d, a);
  const description = label ?? `Victoire domicile ${Math.round(h)}\u00A0%, nul ${Math.round(d)}\u00A0%, victoire extérieur ${Math.round(a)}\u00A0%`;

  const figure = (value: number, align: string) => (
    <span className={cn('flex-1 tabular-nums', align, value === top ? 'font-bold text-ink' : 'font-medium text-ink-muted')}>
      {Math.round(value)}{gap}%
    </span>
  );

  return (
    <div role="img" aria-label={description} className={cn('inline-block', className)} style={{ width: W }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false" className="block">
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={W} height={H} rx="6" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width={W} height={H} fill="#EEF4F1" />
          <rect x="0" y="0" width={homeW} height={H} fill="#0A4F3A" />
          <rect x={W - awayW} y="0" width={awayW} height={H} fill="#12C892" />
        </g>
        <rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="6" fill="none" stroke="#0A4F3A" strokeOpacity={0.7} strokeWidth="1" />
        <line x1={W / 2} y1="0" x2={W / 2} y2={H} stroke="#10231C" strokeOpacity={0.45} strokeWidth="1" />
        <circle cx={W / 2} cy={H / 2} r="5" fill="none" stroke="#10231C" strokeOpacity={0.45} strokeWidth="1" />
      </svg>
      <div aria-hidden="true" className="mt-1 flex text-[12px] leading-none">
        {figure(h, 'text-left')}
        {figure(d, 'text-center')}
        {figure(a, 'text-right')}
      </div>
    </div>
  );
}
