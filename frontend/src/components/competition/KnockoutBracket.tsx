'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useLocale } from '@/i18n/LocaleProvider';
import { roundLabel } from '@/lib/competitions';
import { cn, formatTime } from '@/lib/utils';
import type { KnockoutRound, KnockoutTie, TieTeam } from '@/types';
import { format } from 'date-fns';

function TeamLine({ team, goals, won, decided }: { team: TieTeam; goals: number | null; won: boolean; decided: boolean }) {
  return (
    <div className={cn('flex items-center gap-2', decided && !won && 'opacity-50')}>
      {team.logo ? <Image src={team.logo} alt="" width={18} height={18} className="h-[18px] w-[18px] object-contain" /> : <span className="h-[18px] w-[18px]" />}
      <span className={cn('min-w-0 flex-1 truncate text-sm', won && 'font-semibold')}>{team.name}</span>
      <span className="num w-5 text-right text-sm font-semibold">{goals ?? ''}</span>
    </div>
  );
}

function TieCard({ tie }: { tie: KnockoutTie }) {
  const { t, dateLocale } = useLocale();
  const decided = tie.winnerId !== null;
  const next = tie.legs.find((leg) => leg.status === 'NS' || leg.status === 'TBD');
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="space-y-1.5">
        <TeamLine team={tie.teamA} goals={tie.aggregate?.a ?? null} won={tie.winnerId === tie.teamA.id} decided={decided} />
        <TeamLine team={tie.teamB} goals={tie.aggregate?.b ?? null} won={tie.winnerId === tie.teamB.id} decided={decided} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
        {tie.legs.map((leg, i) => (
          <Link key={leg.id} href={`/predictions/${leg.id}`} className="hover:text-primary">
            {tie.legs.length > 1 ? `${t('Leg {n}', { n: i + 1 })}: ` : ''}
            {leg.goals.home !== null && leg.status !== 'NS'
              ? `${leg.home.name.slice(0, 3).toUpperCase()} ${leg.goals.home}–${leg.goals.away} ${leg.away.name.slice(0, 3).toUpperCase()}${leg.penalty.home !== null ? ` (${t('pens')} ${leg.penalty.home}–${leg.penalty.away})` : ''}`
              : `${format(new Date(leg.date), 'd MMM', { locale: dateLocale })} · ${formatTime(leg.date)}`}
          </Link>
        ))}
        {!decided && !next && tie.aggregate && <span>{t('In progress')}</span>}
      </div>
    </div>
  );
}

/** Knockout rounds side by side (scroll sideways on small screens). */
export function KnockoutBracket({ rounds }: { rounds: KnockoutRound[] }) {
  const { t } = useLocale();
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-4 p-4">
        {rounds.map((round) => (
          <section key={round.name} className="w-64 shrink-0" aria-label={t(roundLabel(round.name))}>
            <h3 className="label mb-3 text-primary">{t(roundLabel(round.name))}</h3>
            <div className="flex h-full flex-col justify-around gap-3">
              {round.ties.map((tie) => <TieCard key={`${tie.teamA.id}-${tie.teamB.id}`} tie={tie} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
