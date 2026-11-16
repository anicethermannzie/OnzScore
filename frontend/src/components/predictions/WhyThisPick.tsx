'use client';

import Link from 'next/link';
import { Lightbulb, Lock } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { recentForm, headToHead, type WhyReason } from '@/lib/whyThisPick';
import type { H2HMatch, Prediction } from '@/types';
import { VipText } from '@/components/common/VipText';

/**
 * "Why this pick?" in a few plain sentences a beginner can check: recent
 * form, home/away record, goals expected, head-to-head. Built only from the
 * data behind the prediction — nothing generated, nothing invented.
 */
export function WhyThisPick({ prediction, h2h, home, away, competition }: { prediction: Prediction; h2h: H2HMatch[]; home: string; away: string; competition: string }) {
  const { t, intlLocale } = useLocale();
  const f = prediction.factors;
  const reasons: WhyReason[] = [];
  const num = (x: number, d = 1) => x.toLocaleString(intlLocale, { maximumFractionDigits: d, minimumFractionDigits: d });

  if (f) {
    for (const side of ['home', 'away'] as const) {
      const evidence = f.evidence?.[side];
      const team = side === 'home' ? home : away;
      if (!evidence) continue; // Legacy/frozen scores cannot establish historical counts.
      const form = recentForm(evidence.form);
      if (form.played) reasons.push({ key: `form-${side}`, text: t('Recent form: {team} {points}/{max} points from {played} matches.', {
        team, points: form.points, max: form.max, played: form.played,
      }) });
      if (evidence.venue) {
        const { wins, played } = evidence.venue;
        reasons.push({ key: `venue-${side}`, text: t(side === 'home'
          ? 'Home record: {team} won {wins}/{played} matches ({rate}%).'
          : 'Away record: {team} won {wins}/{played} matches ({rate}%).', {
          team, wins, played, rate: Math.round(wins / played * 100),
        }) });
      }
    }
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
    <section className="rounded-2xl border border-chalk bg-surface p-5 lg:p-7">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-pitch"><Lightbulb className="h-3.5 w-3.5" aria-hidden="true" /> {t('Why this pick?')}</p>
      {f?.evidence && <p className="mt-2 text-xs text-ink-muted">{t('Records in {competition} ({season}). Home/away records only count games at that venue.', { competition, season: prediction.season })}</p>}
      <ul className="mt-3 space-y-2 text-sm leading-6 text-ink">
        {reasons.map((r) => <li key={r.key} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-pitch" aria-hidden="true" />{r.text}</li>)}
      </ul>
      {!f && (
        <p className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
          <Lock className="h-3.5 w-3.5 text-vip" aria-hidden="true" /> <VipText>{t('Form, home/away record and goals expected are in VIP.')}</VipText>{' '}
          <Link href="/vip" className="font-semibold text-vip hover:underline"><VipText>{t('See VIP')}</VipText></Link>
        </p>
      )}
      <p className="mt-3 text-xs text-ink-muted">{t('Expected goals are model estimates, not guaranteed scores.')}</p>
    </section>
  );
}
