import { cn } from '@/lib/utils';
import { BrandLogo } from './BrandLogo';

/** "Onz" in white + "Score" in the brand green — the one place the brand is drawn. */
export function WordmarkText({ className }: { className?: string }) {
  return <BrandLogo className={cn(className)} />;
}

