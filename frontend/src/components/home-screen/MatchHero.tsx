'use client';

import Link from 'next/link';
import { format } from 'date-fns';
import { PitchBackground, TeamCrest } from '@/components/brand';
import { formatTime } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import { kickoffCaption, percentagesOf, type HeroPick } from './homeModel';
import workspace from '@/components/shell/workspace.module.css';

/**
 * The match to watch, on a small pitch (112px): a crest and a name on each side, and in the
 * middle the kick-off time with the model's most likely result. One link to the match page.
 * Without a prediction the middle shows the time only: no figure is made up.
 */
export function MatchHero({ hero, href }: { hero: HeroPick; href: string }) {
  const { t, dateLocale, locale } = useLocale();
  const { fixture, prediction } = hero;
  const { home, away } = fixture.teams;
  const caption = kickoffCaption(fixture);
  const gap = locale === 'fr' ? ' ' : '';

  const p = prediction ? percentagesOf(prediction) : null;
  const top = p ? Math.max(p.home, p.draw, p.away) : 0;
  const topLabel = !p ? '' : p.home === top ? home.name : p.away === top ? away.name : t('Draw');
  const when =
    caption.kind === 'live' ? t('Live')
      : caption.kind === 'finished' ? t('Full time')
        : caption.kind === 'date' ? format(caption.date, 'EEE d MMM', { locale: dateLocale })
          : null;

  const side = (team: typeof home) => (
    <div className="flex min-w-0 flex-col items-center justify-center gap-1.5 px-1">
      <TeamCrest src={team.logo} name="" size={34} onPitch />
      <span className="max-w-full truncate text-[14px] font-bold leading-none text-white">{team.name}</span>
    </div>
  );

  return (
    <section aria-label={t('Match to watch')} className={`px-3.5 pt-3 ${workspace.heroFeature}`}>
      <Link
        href={href}
        aria-label={t('Match to watch: {home} vs {away}, {time}', { home: home.name, away: away.name, time: formatTime(fixture.fixture.date) })}
        className="block rounded-block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch"
      >
        <PitchBackground orientation="wide" className="h-[112px] rounded-block shadow-hero">
          <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center gap-1 px-2">
            {side(home)}
            <div className="flex min-w-[124px] max-w-[150px] flex-col items-center rounded-[14px] border border-white/40 bg-pitch/80 px-3 py-2 text-center text-white">
              <span className="text-[12px] leading-none">{t('Match to watch')}</span>
              <span className="mt-1 text-[22px] font-bold leading-none tabular-nums">{formatTime(fixture.fixture.date)}</span>
              {p ? (
                <>
                  <span className="mt-1.5 text-[13px] leading-none tabular-nums">{top}{gap}%</span>
                  <span className="mt-1 max-w-full truncate text-[13px] font-semibold leading-none">{topLabel}</span>
                </>
              ) : when ? (
                <span className="mt-1.5 text-[13px] leading-none">{when}</span>
              ) : null}
            </div>
            {side(away)}
          </div>
        </PitchBackground>
      </Link>
    </section>
  );
}
