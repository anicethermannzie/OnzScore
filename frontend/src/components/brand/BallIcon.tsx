import { cn } from '@/lib/utils';

// Football drawn from above: outline, centre patch, five seams. The geometry is
// the brand's (DESIGN.md) — do not redraw it per use, change `patch` and `fill`.
export const BALL_SEAMS = 'M16 10.4V2M21.3 14.2l7.5-2.6M19.3 20.4l4.6 6.6M12.7 20.4 8.1 27M10.7 14.2 3.2 11.6';
export const BALL_PATCH = 'M16 10.4 21.3 14.2 19.3 20.4H12.7L10.7 14.2Z';

export interface BallIconProps {
  /** Rendered width and height in px. */
  size?: number;
  /** Ball body. */
  fill?: string;
  /** Centre pentagon. */
  patch?: string;
  /** Outline and seams (ink by default; `currentColor` lets a parent recolour the whole ball). */
  stroke?: string;
  className?: string;
  /** Set to describe the ball when it carries meaning on its own; omitted = decorative. */
  label?: string;
}

export function BallIcon({ size = 32, fill = '#FFFFFF', patch = 'var(--ink)', stroke = 'var(--ink)', className, label }: BallIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <circle cx="16" cy="16" r="14.6" fill={fill} stroke={stroke} strokeWidth="1.8" />
      <path d={BALL_PATCH} fill={patch} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
      <path d={BALL_SEAMS} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export type FormResult = 'V' | 'N' | 'D';

const FORM: Record<FormResult, { patch: string; label: string }> = {
  V: { patch: '#12C892', label: 'Victoire' },
  N: { patch: '#D9E1DD', label: 'Nul' },
  D: { patch: '#E4A29C', label: 'Défaite' },
};

export interface FormBallProps {
  result: FormResult;
  size?: number;
  /** Overrides the spoken label (e.g. for another language). */
  label?: string;
  className?: string;
}

/** One match of a team's form: a ball whose patch carries the result, the letter underneath. */
export function FormBall({ result, size = 26, label, className }: FormBallProps) {
  const { patch, label: defaultLabel } = FORM[result];
  return (
    <span role="img" aria-label={label ?? defaultLabel} className={cn('inline-flex flex-col items-center gap-0.5', className)}>
      <BallIcon size={size} patch={patch} />
      <span aria-hidden="true" className="text-[11px] font-semibold leading-none text-ink">
        {result}
      </span>
    </span>
  );
}
