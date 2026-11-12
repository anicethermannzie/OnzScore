'use client';

import Image from 'next/image';
import { useLocale } from '@/i18n/LocaleProvider';
import { zoneOf, type Zone } from '@/lib/competitions';
import { cn } from '@/lib/utils';
import type { Standing } from '@/types';

const ZONE_BAR: Record<Exclude<Zone, null>, string> = {
  top: 'bg-primary',
  playoff: 'bg-amber-400',
  europe: 'bg-sky-400',
  conference: 'bg-teal-400',
  relegation: 'bg-down',
};

function Crest({ src, name }: { src?: string; name: string }) {
  return src
    ? <Image src={src} alt="" width={24} height={24} className="h-6 w-6 object-contain" />
    : <span className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-muted text-[13px] font-semibold text-muted-foreground">{name.slice(0, 2).toUpperCase()}</span>;
}

function Form({ form }: { form?: string }) {
  const { t } = useLocale();
  if (!form) return null;
  const label: Record<string, string> = { W: t('W'), D: t('D'), L: t('L') };
  return (
    <span className="flex gap-0.5" aria-label={t('Last {count} results', { count: form.length })}>
      {form.slice(-5).split('').map((r, i) => (
        <span key={i} className={cn('flex h-4 w-4 items-center justify-center rounded-sm text-[13px] font-bold text-background',
          r === 'W' ? 'bg-primary' : r === 'D' ? 'bg-muted-foreground' : 'bg-down')}>{label[r] ?? r}</span>
      ))}
    </span>
  );
}

/**
 * Every table of the season: one for a league (or the Champions League
 * league phase), several for group stages. Rows are coloured by the
 * provider's qualification/relegation description, with a legend.
 */
export function StandingsTables({ groups, leagueId }: { groups: Standing[][]; leagueId: number }) {
  const { t } = useLocale();
  const legend = new Map<string, Exclude<Zone, null>>();
  for (const rows of groups) for (const row of rows) {
    const zone = zoneOf(row.description, leagueId);
    if (zone && row.description && !legend.has(row.description)) legend.set(row.description, zone);
  }

  return (
    <div className="space-y-6">
      {groups.map((rows, gi) => {
        const group = rows[0]?.group;
        const groupMatch = group?.match(/^Group\s+(\w+)$/i);
        return (
          <div key={gi}>
            {groups.length > 1 && group && (
              <h3 className="px-4 pb-2 pt-1 font-display text-sm font-semibold">{groupMatch ? t('Group {name}', { name: groupMatch[1] }) : group}</h3>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left label">
                    <th className="px-4 py-3">#</th>
                    <th className="px-2 py-3">{t('Team')}</th>
                    <th className="px-2 py-3 text-center" title={t('Played')}>{t('P')}</th>
                    <th className="hidden px-2 py-3 text-center sm:table-cell">{t('W')}</th>
                    <th className="hidden px-2 py-3 text-center sm:table-cell">{t('D')}</th>
                    <th className="hidden px-2 py-3 text-center sm:table-cell">{t('L')}</th>
                    <th className="px-2 py-3 text-center">{t('GD')}</th>
                    <th className="px-2 py-3 text-center">{t('Pts')}</th>
                    <th className="hidden px-4 py-3 md:table-cell">{t('Form')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const zone = zoneOf(row.description, leagueId);
                    return (
                      <tr key={row.team.id} className="border-b border-border/60 last:border-0 hover:bg-muted/20">
                        <td className="relative px-4 py-2.5 num text-muted-foreground">
                          {zone && <span className={cn('absolute inset-y-1 left-0 w-1 rounded-r', ZONE_BAR[zone])} aria-hidden="true" />}
                          {row.rank}
                        </td>
                        <td className="px-2 py-2.5"><div className="flex items-center gap-2"><Crest src={row.team.logo} name={row.team.name} /><span className="max-w-[180px] truncate font-medium">{row.team.name}</span></div></td>
                        <td className="num px-2 py-2.5 text-center text-muted-foreground">{row.all.played}</td>
                        <td className="num hidden px-2 py-2.5 text-center text-muted-foreground sm:table-cell">{row.all.win}</td>
                        <td className="num hidden px-2 py-2.5 text-center text-muted-foreground sm:table-cell">{row.all.draw}</td>
                        <td className="num hidden px-2 py-2.5 text-center text-muted-foreground sm:table-cell">{row.all.lose}</td>
                        <td className="num px-2 py-2.5 text-center text-muted-foreground">{row.goalsDiff > 0 ? '+' : ''}{row.goalsDiff}</td>
                        <td className="num px-2 py-2.5 text-center font-semibold">{row.points}</td>
                        <td className="hidden px-4 py-2.5 md:table-cell"><Form form={row.form} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {legend.size > 0 && (
        <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
          {Array.from(legend.entries()).map(([text, zone]) => (
            <li key={text} className="flex items-center gap-2"><span className={cn('h-3 w-1 rounded', ZONE_BAR[zone])} aria-hidden="true" />{text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
