'use client';

import Link from 'next/link';
import { format } from 'date-fns';
import { PitchBackground, TeamCrest } from '@/components/brand';
import { countryName } from '@/lib/countryName';
import { formatTime } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import { kickoffCaption, percentagesOf, type HeroPick } from './homeModel';

// French sets a non-breaking space before %, so a figure never wraps away from its sign.
function Figure({ value, top, gap }: { value: number; top: boolean; gap: string }) {
  return top ? (
    <span className="font-bold leading-none tabular-nums text-pitch">
      <span className="text-[34px]">{value}</span>
      <span className="text-[18px]">{gap}%</span>
    </span>
  ) : (
    <span className="text-[20px] font-medium leading-none tabular-nums text-ink-muted">{value}{gap}%</span>
  );
}

/**
 * The match to watch: a pitch with both crests and the kick-off time in the middle, then the names,
 * the competition and the three probabilities. The whole block is one link to the match page.
 * `analysis` is only shown when the data carries a sentence; nothing is invented.
 */
export function MatchHero({ hero, href, analysis }: { hero: HeroPick; href: string; analysis?: string | null }) {
  const { t, dateLocale, locale, intlLocale } = useLocale();
  const { fixture, prediction } = hero;
  const { home, away } = fixture.teams;
  const caption = kickoffCaption(fixture);
  const captionText =
    caption.kind === 'live' ? t('Live')
      : caption.kind === 'finished' ? t('Full time')
        : caption.kind === 'tonight' ? t('tonight')
          : caption.kind === 'today' ? t('today')
            : format(caption.date, 'EEE d MMM', { locale: dateLocale });
  const p = prediction ? percentagesOf(prediction) : null;
  const gap = locale === 'fr' ? '\u00A0' : '';
  const country = fixture.league.country ? countryName(fixture.league.country, fixture.league.flag, intlLocale, t) : '';
  const topValue = p ? Math.max(p.home, p.draw, p.away) : 0;

  return (
    <section aria-label={t('Match to watch')} className="px-5 pt-4">
      <p className="mb-2 text-[13.5px] text-ink-muted">{t('Match to watch')}</p>
      <Link
        href={href}
        className="block rounded-hero focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch"
      >
        <PitchBackground className="h-[178px] rounded-hero shadow-hero">
          <div className="relative grid h-full grid-cols-2 place-items-center">
            <TeamCrest src={home.logo} name={home.name} size={54} onPitch />
            <TeamCrest src={away.logo} name={away.name} size={54} onPitch />
            <div className="absolute left-1/2 top-1/2 flex h-[72px] w-[72px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-[1.5px] border-white/40 bg-pitch">
              <span className="text-[20px] font-bold leading-none tabular-nums text-white">{formatTime(fixture.fixture.date)}</span>
              <span className="mt-1 text-[11.5px] leading-none text-white">{captionText}</span>
            </div>
          </div>
        </PitchBackground>

        <div className="mt-3 flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[18px] font-bold text-ink">{home.name}</span>
          <span className="min-w-0 truncate text-right text-[18px] font-bold text-ink">{away.name}</span>
        </div>
        <p className="mt-0.5 flex gap-2 text-[13.5px]">
          <span className="min-w-0 truncate text-ink">{t(fixture.league.name)}</span>
          {country && <span className="shrink-0 text-ink-muted">{country}</span>}
        </p>

        {p && (
          <div className="mt-4 grid grid-cols-3 text-center">
            {([['home', home.name, p.home], ['draw', t('Draw'), p.draw], ['away', away.name, p.away]] as const).map(([key, label, value]) => (
              <div key={key} className="flex min-w-0 flex-col items-center gap-1.5 px-1">
                <Figure value={value} top={value === topValue} gap={gap} />
                <span className="max-w-full truncate text-[13px] text-ink-muted">{label}</span>
              </div>
            ))}
          </div>
        )}
        {analysis ? <p className="mt-3 text-[15px] leading-snug text-ink">{analysis}</p> : null}
      </Link>
    </section>
  );
}
