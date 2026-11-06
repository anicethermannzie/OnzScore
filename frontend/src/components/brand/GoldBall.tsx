import { useId } from 'react';
import { BALL_PATCH, BALL_SEAMS } from './BallIcon';

const EDGE = '#5E420B';

export interface GoldBallProps {
  /** Rendered width and height in px (the halo is included). */
  size?: number;
  className?: string;
}

/**
 * The metallic gold ball of the VIP page: the brand ball (same geometry as BallIcon) with a radial
 * gold gradient, pentagon and seams in dark bronze, and a soft gold halo around it. Decorative.
 */
export function GoldBall({ size = 132, className }: GoldBallProps) {
  const id = useId();
  return (
    <svg viewBox="-9 -9 50 50" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-body`} cx="36%" cy="30%" r="78%">
          <stop offset="0" stopColor="#FFF3CC" />
          <stop offset="0.5" stopColor="#E2BC5E" />
          <stop offset="1" stopColor="#9C7016" />
        </radialGradient>
        <radialGradient id={`${id}-halo`} cx="50%" cy="50%" r="50%">
          <stop offset="0.55" stopColor="#E2BC5E" stopOpacity="0.5" />
          <stop offset="1" stopColor="#E2BC5E" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="24" fill={`url(#${id}-halo)`} />
      <circle cx="16" cy="16" r="14.6" fill={`url(#${id}-body)`} stroke={EDGE} strokeWidth="1.2" />
      <path d={BALL_PATCH} fill={EDGE} stroke={EDGE} strokeWidth="1.2" strokeLinejoin="round" />
      <path d={BALL_SEAMS} fill="none" stroke={EDGE} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
