'use client';

import Link from 'next/link';
import { Lightbulb, Lock } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { FORM_MAX_POINTS, headToHead, type WhyReason } from '@/lib/whyThisPick';
import type { H2HMatch, Prediction } from '@/types';
import { VipText } from '@/components/common/VipText';

/**
 * "Why this pick?" in a few plain sentences a beginner can check: recent
 * form, home/away record, goals expected, head-to-head. Built only from the
 * data behind the prediction — nothing generated, nothing invented.
 */
export function WhyThisPick({ prediction, h2h, home, away }: { prediction: Prediction; h2h: H2HMatch[]; home: string; away: string }) {
  const { t, intlLocale } = useLocale();
  const f = prediction.factors;
  const reasons: WhyReason[] = [];
  const num = (x: number, d = 1) => x.toLocaleString(intlLocale, { maximumFractionDigits: d, minimumFractionDigits: d });

  if (f) {
    reasons.push({ key: 'form', text: t('Recent form: {home} {hp} points out of {max}, {away} {ap} out of {max} over their last 5 matches.', {
      home, away, hp: Math.round(f.home_form_score * FORM_MAX_POINTS), ap: Math.round(f.away_form_score * FORM_MAX_POINTS), max: FORM_MAX_POINTS,
    }) });
    reasons.push({ key: 'venue', text: t('{home} wins {h} % of home matches; {away} wins {a} % away.', {
      home, away, h: Math.round(f.home_home_win_rate * 100), a: Math.round(f.away_away_win_rate * 100),
    }) });
    reasons.push({ key: 'goals', text: t('Goals expected: about {h} for {home} and {a} for {away}.', {
      home, away, h: num(f.home_expected_goals), a: num(f.away_expected_goals),
    }) });
  }
  const hh = headToHead(h2h, home, away);
  if (hh) {
    reasons.push({ key: 'h2h', text: t('Last {n} meetings: {home} {w} wins, {d} draws, {away} {l} wins.', { n: hh.played, home, away, w: hh.homeWins, d: hh.draws, l: hh.awayWins }) });
  }

  if (reasons.length === 0 && f) return null;

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5 lg:p-7">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]"><Lightbulb className="h-3.5 w-3.5" aria-hidden="true" /> {t('Why this pick?')}</p>
      <ul className="mt-3 space-y-2 text-sm leading-6 text-white/80">
        {reasons.map((r) => <li key={r.key} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#00d084]" aria-hidden="true" />{r.text}</li>)}
      </ul>
      {!f && (
        <p className="mt-3 flex items-center gap-2 text-xs text-white/50">
          <Lock className="h-3.5 w-3.5 text-gold-text" aria-hidden="true" /> <VipText>{t('Form, home/away record and goals expected are in VIP.')}</VipText>{' '}
          <Link href="/vip" className="font-semibold text-gold-text hover:underline"><VipText>{t('See VIP')}</VipText></Link>
        </p>
      )}
      <p className="mt-3 text-xs text-white/40">{t('Check it yourself: these are the same numbers the model uses.')}</p>
    </section>
  );
}
