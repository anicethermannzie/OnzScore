'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { TeamCrest } from '@/components/brand';
import { matchApi } from '@/lib/api';
import { isSearchable, type TeamSearchResponse } from '@/lib/search';
import { useLocale } from '@/i18n/LocaleProvider';

export function TeamMatchesSearch({ query }: { query: string }) {
  const { t } = useLocale();
  const [result, setResult] = useState<{ query: string; data?: TeamSearchResponse; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!isSearchable(query)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void matchApi.searchTeams(query.trim()).then(({ data }) => {
        if (!cancelled) setResult({ query, data });
      }).catch(() => { if (!cancelled) setResult({ query, failed: true }); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);
  if (!isSearchable(query)) return null;
  const current = result?.query === query ? result : null;
  return (
    <section aria-label={t('Teams across all dates')} className="mx-3.5 mt-3 rounded-xl border border-chalk bg-surface p-4">
      <h2 className="text-sm font-semibold text-ink">{t('Teams across all dates')}</h2>
      <p className="mt-1 text-xs text-ink-muted">{t('Open a team to see its next 7 days.')}</p>
      {!current && <p role="status" className="mt-3 text-sm text-ink-muted">{t('Searching…')}</p>}
      {current?.failed && <p className="mt-3 text-sm text-ink-muted">{t('Team search is unavailable right now. Please try again in a moment.')}</p>}
      {current?.data && <ul className="mt-2 divide-y divide-chalk">
        {current.data.teams.map((team) => <li key={team.id}>
          <Link href={`/teams/${team.id}`} className="flex min-h-14 items-center gap-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pitch">
            <TeamCrest src={team.logo} name="" size={30} />
            <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-ink">{team.name}</span>
              <span className="block truncate text-xs text-ink-muted">{team.leagues.join(' · ')}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-pitch" aria-hidden="true" />
          </Link>
        </li>)}
      </ul>}
      {current?.data && !current.data.ready && <p className="mt-2 text-xs text-ink-muted">{t('The team list is still loading; some teams may be missing for a few minutes.')}</p>}
      {current?.data?.ready && current.data.teams.length === 0 && <p className="mt-2 text-sm text-ink-muted">{t('No matching team in the available list. Try fewer letters.')}</p>}
    </section>
  );
}
