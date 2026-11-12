'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface CountryFlagProps {
  /** API-Football flag URL (country.flag). Missing or broken = neutral disc. */
  src?: string | null;
  /** Country name: the image description. */
  name: string;
  /** 20 to 22 px in the design; any size is accepted. */
  size?: number;
  className?: string;
}

/** Round flag with a thin ink rim. */
export function CountryFlag({ src, name, size = 20, className }: CountryFlagProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const ring = 'inline-block shrink-0 rounded-full ring-1 ring-inset ring-ink/25';

  if (src && failedSrc !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote API-Football flags, fixed size
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
        className={cn(ring, 'object-cover', className)}
        style={{ width: size, height: size }}
      />
    );
  }

  return <span role="img" aria-label={name} className={cn(ring, 'bg-chalk', className)} style={{ width: size, height: size }} />;
}
