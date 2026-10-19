'use client';

import { useEffect, useState } from 'react';
import { RefreshCw, Users } from 'lucide-react';
import { matchApi } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import { EmptyState, ErrorState } from '@/components/common/StateMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';

interface LineupPlayer { player: { id: number | null; name: string; number: number | null; pos: string | null } }
export interface TeamLineup {
  team: { id: number; name: string; logo?: string };
  coach?: { name?: string | null } | null;
  formation?: string | null;
  startXI?: LineupPlayer[];
  substitutes?: LineupPlayer[];
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; lineups: TeamLineup[] };

const POS_ORDER: Record<string, number> = { G: 0, D: 1, M: 2, F: 3 };
const POS_LABEL: Record<string, string> = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' };

/** Keep only usable rows: the provider sometimes sends a team with no players. */
export function usableLineups(raw: unknown): TeamLineup[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((l): l is TeamLineup => Boolean(l && typeof l === 'object' && (l as TeamLineup).team && ((l as TeamLineup).startXI?.length ?? 0) > 0));
}

function PlayerRow({ p }: { p: LineupPlayer }) {
  const pos = p.player.pos ?? '';
  return (
    <li className="flex items-center gap-3 py-1.5 text-sm">
      <span className="w-7 shrink-0 text-right font-mono text-xs text-[#00d084]">{p.player.number ?? '–'}</span>
      <span className="min-w-0 flex-1 truncate">{p.player.name}</span>
      {pos && <span className="shrink-0 font-mono text-[10px] text-white/35">{POS_LABEL[pos] ?? pos}</span>}
    </li>
  );
}

function TeamCard({ lineup }: { lineup: TeamLineup }) {
  const { t } = useLocale();
  const xi = [...(lineup.startXI ?? [])].sort((a, b) => (POS_ORDER[a.player.pos ?? ''] ?? 9) - (POS_ORDER[b.player.pos ?? ''] ?? 9));
  return (
    <section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {lineup.team.logo && <img src={lineup.team.logo} alt="" className="h-7 w-7 object-contain" />}
          <h3 className="truncate font-semibold">{lineup.team.name}</h3>
        </div>
        {lineup.formation && <span className="shrink-0 rounded-md bg-[#00d084]/10 px-2 py-1 font-mono text-xs text-[#00d084]">{lineup.formation}</span>}
      </div>
      {lineup.coach?.name && <p className="mt-1 text-xs text-white/45">{t('Coach: {name}', { name: lineup.coach.name })}</p>}
      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40">{t('Starting XI')}</p>
      <ul className="mt-1 divide-y divide-white/5">{xi.map((p, i) => <PlayerRow key={p.player.id ?? i} p={p} />)}</ul>
      {(lineup.substitutes?.length ?? 0) > 0 && <>
        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40">{t('Substitutes')}</p>
        <ul className="mt-1 divide-y divide-white/5 opacity-70">{lineup.substitutes!.map((p, i) => <PlayerRow key={p.player.id ?? `s${i}`} p={p} />)}</ul>
      </>}
    </section>
  );
}

/** Official line-ups. Mount with key={fixtureId} so a new fixture starts fresh. */
export function MatchLineups({ fixtureId, started }: { fixtureId: number; started: boolean }) {
  const { t } = useLocale();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    matchApi.lineups(fixtureId)
      .then((res) => { if (!cancelled) setState({ status: 'ready', lineups: usableLineups((res.data as { response?: unknown })?.response) }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [fixtureId, reload]);

  const refresh = () => { setState({ status: 'loading' }); setReload((n) => n + 1); };

  if (state.status === 'loading') return <div className="mt-6 grid gap-4 lg:grid-cols-2"><LoadingSkeleton variant="card" /><LoadingSkeleton variant="card" /></div>;
  if (state.status === 'error') return <div className="mt-6"><ErrorState title={t('Lineups are unavailable')} detail={t("We couldn't reach the match data provider. Try again in a moment.")} onRetry={refresh} /></div>;
  if (state.lineups.length === 0) {
    return (
      <div className="mt-6">
        <EmptyState
          icon={Users}
          title={started ? t('No official lineups for this match') : t('Lineups not published yet')}
          description={started ? t('The data provider did not publish the starting XIs for this match.') : t('Clubs announce their starting XI about 20 to 40 minutes before kick-off. Come back then.')}
        />
        {!started && <div className="mt-3 flex justify-center"><button onClick={refresh} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-white/70 hover:border-[#00d084]/50 hover:text-white"><RefreshCw className="h-4 w-4" />{t('Check again')}</button></div>}
      </div>
    );
  }
  return <div className="mt-6 grid gap-4 lg:grid-cols-2">{state.lineups.map((l) => <TeamCard key={l.team.id} lineup={l} />)}</div>;
}
