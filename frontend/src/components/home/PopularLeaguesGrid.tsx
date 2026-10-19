'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { POPULAR_LEAGUES } from '@/types';
import { LeagueLogo } from '@/components/leagues/LeagueLogo';
import { FavoriteButton } from '@/components/common/FavoriteButton';
import { useT } from '@/i18n/LocaleProvider';

export function PopularLeaguesGrid() {
  const t = useT();
  return (
    <section>
      <h2 className="section-title mb-4">{t('Popular Leagues')}</h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {POPULAR_LEAGUES.map((league) => (
          // The star sits beside the link, not inside it: a button inside an anchor is invalid HTML.
          <div key={league.id} className="relative">
          <Link
            href={`/leagues/${league.id}`}
            className="group flex items-center gap-3 rounded-lg border border-border bg-card p-4 pr-16 hover:border-primary/50 hover:bg-primary/5 hover-glow transition-colors duration-200"
          >
            <LeagueLogo src={league.logo} fallback={league.flag} country={league.country} />

            {/* Text */}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground truncate leading-tight">
                {league.name}
              </p>
              <p className="text-xs text-muted-foreground truncate">{league.country}</p>
            </div>

            {/* Arrow */}
            <ChevronRight className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary transition-colors shrink-0" />
          </Link>
          <FavoriteButton
            league={{ id: league.id, name: league.name, country: league.country, flag: league.flag, logo: league.logo }}
            className="absolute right-9 top-1/2 -translate-y-1/2"
          />
          </div>
        ))}
      </div>
    </section>
  );
}

