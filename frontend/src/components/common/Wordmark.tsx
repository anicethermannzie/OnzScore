import { cn } from '@/lib/utils';
import { BrandLogo } from './BrandLogo';

/** The one place the brand is drawn: black "Onz", green "Score". */
export function WordmarkText({ className }: { className?: string }) {
  return <BrandLogo className={cn(className)} />;
}

