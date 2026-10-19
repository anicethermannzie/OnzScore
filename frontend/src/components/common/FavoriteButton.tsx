'use client';

import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/hooks/useHydrated';
import { useFavoritesStore, type FavoriteLeague } from '@/stores/favoritesStore';
import { useT } from '@/i18n/LocaleProvider';

const SIZES = { sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-6 w-6' } as const;

interface FavoriteButtonProps {
  league: FavoriteLeague;
  size?: keyof typeof SIZES;
  className?: string;
}

/**
 * Star toggle for a league. Favourites come from localStorage, which the server render
 * cannot see, so the star is drawn empty until the client has hydrated: a starred league
 * would otherwise render differently on the server and in the browser.
 */
export function FavoriteButton({ league, size = 'md', className }: FavoriteButtonProps) {
  const t = useT();
  const hydrated = useHydrated();
  const active = useFavoritesStore((state) => state.leagues.some((item) => item.id === league.id));
  const toggleLeague = useFavoritesStore((state) => state.toggleLeague);
  const on = hydrated && active;

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? t('Remove {name} from favorites', { name: league.name }) : t('Add {name} to favorites', { name: league.name })}
      onClick={(event) => {
        // The button can sit near or inside links and clickable headers.
        event.preventDefault();
        event.stopPropagation();
        toggleLeague(league);
      }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md p-1 transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        on ? 'text-amber-400 hover:text-amber-300' : 'text-muted-foreground/60 hover:text-amber-400',
        className,
      )}
    >
      <Star className={cn(SIZES[size], on && 'fill-current')} aria-hidden="true" />
    </button>
  );
}
