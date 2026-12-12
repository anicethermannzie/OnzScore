'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, Check, Loader2, SlidersHorizontal, X } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { myCouponsApi } from '@/lib/api';
import { probabilityMatches, type ProbabilityMarket, type ProbabilityMatch } from '@/lib/probabilitySearch';
import { formatTime } from '@/lib/utils';
import type { ApiFixture, Prediction } from '@/types';

interface Props {
  fixtures: ApiFixture[];
  predictions: Map<number, Prediction>;
  status: 'loading' | 'error' | 'ready';
  vip: boolean;
  signedIn: boolean;
  onRetry: () => void;
}
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** A filter over the loaded day, not another prediction/API-generation entry point. */
export function ProbabilityFinder({ fixtures, predictions, status, vip, signedIn, onRetry }: Props) {
  const { t, intlLocale } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [market, setMarket] = useState<ProbabilityMarket>('over');
  const [minimum, setMinimum] = useState('70');
  const [draft, setDraft] = useState<Record<number, ProbabilityMatch>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!open) return;
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [open]);
  const threshold = minimum.trim() ? Number(minimum) : NaN;
  const valid = Number.isFinite(threshold) && threshold >= 1 && threshold <= 100;
  const results = useMemo(() => probabilityMatches(fixtures, predictions, market, threshold, now),
    [fixtures, predictions, market, threshold, now]);
  const selected = Object.values(draft);
  const goalMarket = market !== 'win';
  const unavailableForPlan = goalMarket && !vip && !Array.from(predictions.values()).some(p => p.goals);
  const percent = (p: number) => new Intl.NumberFormat(intlLocale, { style: 'percent', maximumFractionDigits: 1 }).format(p);
  const choice = (row: ProbabilityMatch) => row.leg.market_key === 'over_2_5' ? t('Over 2.5 goals')
    : row.leg.market_key === 'btts_yes' ? t('Both teams score') : t('{team} win', { team: row.leg.selection });

  const toggle = (row: ProbabilityMatch) => {
    if (saving) return;
    setSaved(false); setError('');
    setDraft(previous => {
      const next = { ...previous };
      if (next[row.leg.fixture_id]?.leg.market_key === row.leg.market_key) delete next[row.leg.fixture_id];
      else if (next[row.leg.fixture_id] || Object.keys(next).length < 15) next[row.leg.fixture_id] = row;
      return next;
    });
  };
  const save = async () => {
    if (!selected.length || saving) return;
    if (selected.some(row => Date.parse(row.fixture.fixture.date) <= Date.now())) {
      setError(t('A selected match has started. Remove it before saving.')); return;
    }
    setSaving(true); setError('');
    try {
      await myCouponsApi.create(selected.map(row => row.leg));
      setDraft({}); setSaved(true);
    } catch { setError(t('Could not save the combo. Please try again.')); }
    finally { setSaving(false); }
  };

  return <Dialog.Root open={open} onOpenChange={value => { if (value) setNow(Date.now()); setOpen(value); }}>
    <div className="px-3.5 pb-2 pt-2">
      <Dialog.Trigger className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground ${focus}`}>
        <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />{t('Find by probability')}
      </Dialog.Trigger>
    </div>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
      <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-border bg-card text-foreground shadow-2xl outline-none sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
        <div className="shrink-0 border-b border-border px-5 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-widest text-primary">{t('Today’s matches')}</p>
              <Dialog.Title className="mt-1 text-xl font-bold">{t('Find by probability')}</Dialog.Title></div>
            <Dialog.Close aria-label={t('Close')} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border ${focus}`}><X className="h-5 w-5" /></Dialog.Close>
          </div>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-muted-foreground">{t('Choose a market and a minimum probability. Only upcoming matches with an available analysis are shown.')}</Dialog.Description>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_104px] gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
            <label htmlFor={`${id}-market`} className="text-xs font-semibold text-muted-foreground">{t('Market')}
              <select id={`${id}-market`} value={market} onChange={e => setMarket(e.target.value as ProbabilityMarket)} className={`mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground [color-scheme:dark] ${focus}`}>
                <option value="over">{t('Over 2.5 goals')}</option><option value="btts">{t('Both teams score')}</option><option value="win">{t('Win')}</option>
              </select></label>
            <label htmlFor={`${id}-minimum`} className="text-xs font-semibold text-muted-foreground">{t('Minimum (%)')}
              <input id={`${id}-minimum`} type="number" min={1} max={100} step={1} inputMode="numeric" value={minimum} aria-invalid={!valid} onChange={e => setMinimum(e.target.value)} className={`mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base text-foreground ${focus}`} /></label>
          </div>
          <div className="mt-3 flex gap-2" role="group" aria-label={t('Quick probability thresholds')}>
            {[50, 60, 70, 75, 80, 90].map(value => <button key={value} type="button" aria-pressed={threshold === value} onClick={() => setMinimum(String(value))} className={`min-h-11 flex-1 rounded-lg border border-border px-1 text-xs tabular-nums ${threshold === value ? 'bg-primary font-bold text-primary-foreground' : 'text-muted-foreground'} ${focus}`}>{value}%</button>)}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {status === 'loading' ? <p role="status" className="text-sm text-muted-foreground">{t('Loading predictions…')}</p>
            : status === 'error' ? <div role="alert"><p>{t('Predictions could not be loaded. The match schedule is still available.')}</p><button type="button" onClick={onRetry} className={`mt-2 min-h-11 text-primary underline ${focus}`}>{t('Retry predictions')}</button></div>
              : !valid ? <p role="alert" className="text-sm text-muted-foreground">{t('Enter a percentage between 1 and 100.')}</p>
                : unavailableForPlan ? <div className="rounded-xl border border-gold/40 bg-[#302919] p-4 text-sm"><p>{t('Goal probability filters are available with VIP.')}</p><Link href="/vip" className={`mt-3 inline-flex min-h-11 items-center font-semibold text-[#e0c984] underline ${focus}`}>{t('See VIP plans')}</Link></div>
                  : <>
                    <p role="status" aria-live="polite" className="mb-3 text-sm text-muted-foreground">{t(results.length === 1 ? '{n} match at {p}% or more' : '{n} matches at {p}% or more', { n: results.length, p: threshold })}</p>
                    {results.length === 0 && <p className="py-5 text-sm text-muted-foreground">{t('No available analysis meets this threshold. Try a lower percentage or another market.')}</p>}
                    <ul className="divide-y divide-chalk">{results.map(row => {
                      const checked = draft[row.leg.fixture_id]?.leg.market_key === row.leg.market_key;
                      return <li key={row.leg.fixture_id} className="py-3 first:pt-0">
                        <div className="flex items-start gap-3">
                          <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3">
                            <input type="checkbox" checked={checked} disabled={saving || (!checked && !draft[row.leg.fixture_id] && selected.length >= 15)} onChange={() => toggle(row)} aria-label={t('Select {match}', { match: row.leg.match })} className="mt-3 h-5 w-5 shrink-0 accent-emerald-500" />
                            <span className="min-w-0 pt-1"><span className="block text-xs text-muted-foreground">{row.fixture.league.name} · {formatTime(row.fixture.fixture.date)}</span><span className="mt-1 block break-words text-sm font-semibold">{row.leg.match}</span><span className="mt-1 block text-sm text-primary">{choice(row)}</span></span>
                          </label>
                          <strong className="pt-2 text-xl tabular-nums text-primary">{percent(row.probability)}</strong>
                        </div>
                        <Link href={signedIn ? `/predictions/${row.leg.fixture_id}` : '/register'} className={`ml-8 mt-1 inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground underline ${focus}`}>{t('See the full analysis')}<ArrowUpRight className="h-3 w-3" aria-hidden="true" /></Link>
                      </li>;
                    })}</ul>
                  </>}
          {selected.length > 0 && <section aria-label={t('Your selection')} className="mt-4 rounded-xl border border-border p-3">
            <h3 className="text-sm font-semibold">{t('Your selection')} · {selected.length}/15</h3>
            <ul className="mt-2">{selected.map(row => <li key={row.leg.fixture_id} className="flex items-center justify-between gap-2 border-t border-border text-xs first:border-0"><span className="py-2">{row.leg.match}<span className="mt-1 block text-muted-foreground">{choice(row)} · {percent(row.probability)}</span></span><button type="button" disabled={saving} onClick={() => toggle(row)} aria-label={t('Remove {match}', { match: row.leg.match })} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${focus}`}><X className="h-4 w-4" /></button></li>)}</ul>
          </section>}
          {error && <p role="alert" className="mt-3 text-sm text-down">{error}</p>}
          {saved && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-primary"><Check className="h-4 w-4" aria-hidden="true" />{t('Selection saved in My combos.')}</p>}
        </div>
        <div className="shrink-0 border-t border-border px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
          {signedIn ? <button type="button" disabled={!selected.length || saving} onClick={() => void save()} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40 ${focus}`}>{saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{t('Save selection')} · {selected.length}</button>
            : <Link href="/register" className={`flex min-h-12 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground ${focus}`}>{t('Create an account to save your selection')}</Link>}
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>{t('A probability is not a guarantee.')}</span><Link href="/my-coupons" className={`inline-flex min-h-11 shrink-0 items-center underline ${focus}`}>{t('See my combos')}</Link></div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
