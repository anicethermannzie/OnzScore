'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface TeamCrestProps {
  /** API-Football team logo URL (team.logo). Missing or broken = fallback shield. */
  src?: string | null;
  /** Team name: used as the image description, and for the fallback's accessible name. */
  name: string;
  size?: number;
  /** On a pitch background: lifts the crest with a soft shadow. */
  onPitch?: boolean;
  className?: string;
}

const SHIELD = 'M4 3h24v13c0 7-5 11-12 14C9 27 4 23 4 16z';

export function TeamCrest({ src, name, size = 32, onPitch = false, className }: TeamCrestProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  const style = onPitch ? { filter: 'drop-shadow(0 6px 8px rgba(0,0,0,.35))' } : undefined;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote API-Football logos, fixed size
      <img
        src={src as string}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src as string)}
        className={cn('inline-block shrink-0 object-contain', className)}
        style={style}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      role="img"
      aria-label={name}
      className={cn('inline-block shrink-0', className)}
      style={style}
    >
      <path d={SHIELD} fill="#E3ECE7" stroke="#54645E" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}
