'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Star, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/hooks/useHydrated';
import { useFavoritesStore } from '@/stores/favoritesStore';
import { useT } from '@/i18n/LocaleProvider';

interface FavoritesSectionProps {
  /** Render nothing, rather than a hint, when no league is starred yet. */
  hideWhenEmpty?: boolean;
  className?: string;
}

/** Row of the starred leagues, each linking to its page, with a button to unstar it. */
export function FavoritesSection({ hideWhenEmpty = false, className }: FavoritesSectionProps) {
  const t = useT();
  const hydrated = useHydrated();
  const leagues = useFavoritesStore((state) => state.leagues);
  const removeLeague = useFavoritesStore((state) => state.removeLeague);

  // Favourites live in localStorage; draw nothing until hydrated so the server HTML matches.
  if (!hydrated) return null;
  if (leagues.length === 0 && hideWhenEmpty) return null;

  return (
    <section aria-label={t('Your favorites')} className={cn('rounded-lg border border-border bg-card px-3 py-2.5', className)}>
      <div className="flex items-center gap-2">
        <Star className="h-4 w-4 fill-current text-amber-400" aria-hidden="true" />
        <h2 className="label">{t('Your favorites')}</h2>
        {leagues.length > 0 && <span className="num text-[13px] text-muted-foreground">{leagues.length}</span>}
      </div>

      {leagues.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">{t('Tap the star next to a league to pin it here.')}</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {leagues.map((league) => (
            <li key={league.id} className="flex items-center rounded-full border border-border bg-background">
              <Link href={`/leagues/${league.id}`} className="flex items-center gap-1.5 py-1 pl-2.5 pr-1.5 text-xs hover:text-primary">
                {league.logo ? (
                  <Image src={league.logo} alt="" width={16} height={16} className="h-4 w-4 object-contain" />
                ) : (
                  <span aria-hidden="true">{league.flag ?? '⚽'}</span>
                )}
                <span className="max-w-[10rem] truncate">{league.name}</span>
              </Link>
              <button
                type="button"
                onClick={() => removeLeague(league.id)}
                aria-label={t('Remove {name} from favorites', { name: league.name })}
                className="mr-1 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
