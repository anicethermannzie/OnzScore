import { cn } from '@/lib/utils';

type BrandLogoProps = { className?: string; compact?: boolean; light?: boolean };

/**
 * OnzScore mark: the "11" (a football eleven) holding a ball with an S.
 * The PNG is used as a mask, so the mark takes the current text colour
 * (app green on dark screens) like the old inline SVG did.
 */
export function BrandLogo({ className, compact = false }: BrandLogoProps) {
  return <span className={cn('inline-flex items-center gap-2', className)} aria-label="OnzScore">
    <span
      aria-hidden="true"
      className={cn('inline-block shrink-0 bg-current', compact ? 'h-7 w-7' : 'h-8 w-8')}
      style={{
        WebkitMaskImage: 'url(/brand/onzscore-mark.png)', maskImage: 'url(/brand/onzscore-mark.png)',
        WebkitMaskSize: 'contain', maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center', maskPosition: 'center',
      }}
    />
    {!compact && <span className="font-display text-[18px] font-semibold tracking-tight"><span className="text-foreground">Onz</span><span className="text-primary">Score</span></span>}
  </span>;
}
