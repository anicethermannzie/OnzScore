import { cn } from '@/lib/utils';

export interface ProbabilityBarProps {
  /** Whole percentages. */
  home: number;
  draw: number;
  away: number;
  /** Spoken summary, e.g. "Domicile 52 %, nul 25 %, extérieur 23 %". */
  label: string;
  /** What sits between a figure and its % sign: a no-break space in French, nothing in English. */
  gap?: string;
  className?: string;
}

/**
 * Full-width probability bar: home in pitch, the draw in the pale middle, away in mint, each
 * figure written inside its zone, and the pitch's halfway line and centre circle in the middle.
 * A zone never gets narrower than its figure needs, so small probabilities stay readable.
 */
export function ProbabilityBar({ home, draw, away, label, gap = ' ', className }: ProbabilityBarProps) {
  const top = Math.max(home, draw, away);
  // Where the pitch's centre (50 %) falls inside the draw zone, from 0 (its left edge) to 1.
  // When it lands on the figure, the figure moves to the freer side instead of sitting under the circle.
  const centre = draw > 0 ? (50 - home) / draw : -1;
  const drawAlign = centre > 0.25 && centre < 0.75 ? (centre >= 0.5 ? 'justify-start' : 'justify-end') : 'justify-center';
  const zone = 'flex h-full min-w-[52px] items-center px-2 text-[13.5px] tabular-nums';
  return (
    <div
      role="img"
      aria-label={label}
      className={cn('relative flex h-[26px] overflow-hidden rounded-[7px] border border-pitch', className)}
    >
      <span aria-hidden="true" style={{ flexGrow: home }} className={cn(zone, 'basis-0 justify-start bg-pitch text-white', home === top ? 'font-bold' : 'font-medium')}>
        {home}{gap}%
      </span>
      <span aria-hidden="true" style={{ flexGrow: draw }} className={cn(zone, drawAlign, 'basis-0 bg-[#EEF4F1] text-ink', draw === top ? 'font-bold' : 'font-medium')}>
        {draw}{gap}%
      </span>
      <span aria-hidden="true" style={{ flexGrow: away }} className={cn(zone, 'basis-0 justify-end bg-mint text-ink', away === top ? 'font-bold' : 'font-medium')}>
        {away}{gap}%
      </span>
      {/* Halfway line and centre circle: the bar is a pitch seen from above. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ink/20" />
      <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink/30" />
    </div>
  );
}
