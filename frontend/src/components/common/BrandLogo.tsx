import Image from 'next/image';
import { cn } from '@/lib/utils';

type BrandLogoProps = { className?: string; compact?: boolean; light?: boolean };

/**
 * OnzScore logo: a football with a rising data curve, then the italic
 * "Onz" + "Score" wordmark. Drawn from PNGs in /public/brand:
 *   - dark screens (the app): "Onz" and the arc in white;
 *   - `light` for white backgrounds: the original black + green.
 * `compact` shows the round mark only.
 */
export function BrandLogo({ className, compact = false, light = false }: BrandLogoProps) {
  return <span className={cn('inline-flex items-center', className)}>
    {compact
      ? <Image src={light ? '/brand/onzscore-mark.png' : '/brand/onzscore-mark-dark.png'} alt="OnzScore" width={28} height={28} className="h-7 w-7" priority />
      : <Image src={light ? '/brand/onzscore-logo.png' : '/brand/onzscore-wordmark-dark.png'} alt="OnzScore" width={137} height={32} className="h-8 w-auto" priority />}
  </span>;
}
