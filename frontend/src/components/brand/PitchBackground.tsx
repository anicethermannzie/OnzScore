import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Pitch seen from above, 68 × 105 m at 5 units per metre. Markings are drawn
// inside a 8-unit margin so the touchlines never sit on the edge of the box.
const MARKINGS = [
  'M8 8H332V517H8Z',        // touchlines + goal lines
  'M8 262.5H332',           // halfway line
  'M119.5 8V90H220.5V8',    // penalty area, top
  'M149 8V36H191V8',        // goal area, top
  'M119.5 517V435H220.5V517', // penalty area, bottom
  'M149 517V489H191V517',   // goal area, bottom
].join('');

const STYLE: CSSProperties = {
  // Last layer on top: highlight, then vignette, then mowing stripes.
  background: [
    'radial-gradient(90% 70% at 50% 35%, rgba(255,255,255,.10), transparent 60%)',
    'radial-gradient(130% 100% at 50% 50%, transparent 55%, rgba(0,0,0,.32))',
    'repeating-linear-gradient(90deg, var(--pitch) 0 44px, var(--pitch-2) 44px 88px)',
  ].join(', '),
};

export interface PitchBackgroundProps {
  children?: ReactNode;
  className?: string;
}

/** Decorative pitch surface. Content passed as children is laid over it. */
export function PitchBackground({ children, className }: PitchBackgroundProps) {
  return (
    <div className={cn('relative overflow-hidden text-white', className)} style={STYLE}>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 340 525"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity={0.38}
        strokeWidth={1.2}
      >
        <path d={MARKINGS} vectorEffect="non-scaling-stroke" />
        <circle cx="170" cy="262.5" r="45.75" vectorEffect="non-scaling-stroke" />
        <circle cx="170" cy="262.5" r="1.8" fill="#FFFFFF" fillOpacity={0.38} stroke="none" />
      </svg>
      <div className="relative h-full">{children}</div>
    </div>
  );
}
