import Image from 'next/image';
import { cn } from '@/lib/utils';

type BrandLogoProps = { className?: string; compact?: boolean };

/**
 * OnzScore logo: a football with a rising data curve, then the italic "Onz" + "Score" wordmark,
 * black and green (/public/brand). The app is light only, so there is a single variant: the old
 * white-"Onz" version made the word fade out on a white header.
 * `compact` shows the round mark only.
 */
export function BrandLogo({ className, compact = false }: BrandLogoProps) {
  return <span className={cn('inline-flex items-center', className)}>
    {compact
      ? <Image src="/brand/onzscore-mark.png" alt="OnzScore" width={28} height={28} className="h-7 w-7" priority />
      : <Image src="/brand/onzscore-logo.png" alt="OnzScore" width={137} height={32} className="h-8 w-auto" priority />}
  </span>;
}
