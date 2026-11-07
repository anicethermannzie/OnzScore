'use client';

import { useState } from 'react';
import { HeartHandshake, Moon, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWellbeing } from '@/hooks/useWellbeing';
import { useLocale } from '@/i18n/LocaleProvider';
import { CURRENCY_LABEL, formatBudget } from '@/stores/wellbeingStore';
import type { BudgetCurrency } from '@/types';

const PAUSES = [1, 3, 7, 30] as const;

/**
 * Profile card: the monthly budget the user sets for themselves, what they
 * noted spending this month, and the "mode calme" pause.
 */
/** A labelled field: the label stays visible while typing (a placeholder alone does not). */
function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-1 sm:w-auto">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-muted">{label}</label>
      <div className="sm:w-48">{children}</div>
    </div>
  );
}

export function WellbeingCard() {
  const { t, intlLocale, locale } = useLocale();
  const { data, loaded, error, calm, setBudget, addSpend, deleteSpend, startCalm } = useWellbeing();
  const [budgetInput, setBudgetInput] = useState('');
  const [spendInput, setSpendInput] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDays, setConfirmDays] = useState<(typeof PAUSES)[number] | null>(null);
  // FCFA by default in French, US dollars in English; an existing budget keeps its own.
  const [currencyChoice, setCurrencyChoice] = useState<BudgetCurrency | null>(null);

  // Whole units only. "15.000" / "15 000" FCFA are thousands; "$12.50" is refused.
  const toInt = (s: string, cur: BudgetCurrency) => {
    const n = Number(s.replace(cur === 'XOF' ? /[\s.,\u202f]/g : /[\s,$]/g, ''));
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  const run = async (fn: () => Promise<boolean>, after?: () => void) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok && after) after();
  };

  if (!loaded) return <section id="wellbeing" className="h-40 animate-pulse border-t border-chalk bg-muted/60 scroll-mt-24" />;

  const budget = data?.monthlyBudget ?? null;
  const stored: BudgetCurrency = data?.currency ?? 'XOF';
  const currency: BudgetCurrency = currencyChoice ?? (budget ? stored : locale === 'fr' ? 'XOF' : 'USD');
  const money = (n: number) => formatBudget(n, stored, intlLocale);
  const ratio = data?.usedRatio ?? 0;
  const calmDate = data?.calmUntil
    ? new Intl.DateTimeFormat(intlLocale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(data.calmUntil))
    : null;

  return (
    <section id="wellbeing" className="scroll-mt-24 border-t border-chalk py-6">
      <p className="flex items-center gap-2 text-[14px] font-bold text-pitch"><HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" /> {t('Play in control')}</p>
      <h2 className="mt-2 text-xl font-semibold">{t('My budget and pauses')}</h2>
      <p className="mt-1 text-sm text-ink-muted">{t('OnzScore never takes bets. If you bet elsewhere, set yourself a monthly budget: we remind you at 80% and 100%.')}</p>

      {/* ── Monthly budget ── */}
      <div className="mt-6">
        {budget ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-2 text-sm">
              <span>{t('{spent} noted out of {budget}.', { spent: money(data!.spentThisMonth), budget: money(budget) })}</span>
              <span className={cn('tabular-nums font-semibold', ratio >= 1 ? 'text-down' : ratio >= 0.8 ? 'text-hold' : 'text-pitch')}>{Math.round(ratio * 100)}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-chalk" aria-hidden="true">
              <div className={cn('h-full', ratio >= 1 ? 'bg-down' : ratio >= 0.8 ? 'bg-hold' : 'bg-pitch')} style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
            </div>
          </>
        ) : (
          <p className="text-sm text-ink">{t('No budget set yet.')}</p>
        )}

        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const n = toInt(budgetInput, currency); if (n && n >= (currency === 'XOF' ? 100 : 1)) void run(() => setBudget(n, currency), () => { setBudgetInput(''); setCurrencyChoice(null); }); }}>
          <div role="radiogroup" aria-label={t('Currency')} className="inline-flex overflow-hidden rounded-lg border border-chalk-strong text-[15px]">
            {(['XOF', 'USD'] as const).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => setCurrencyChoice(c)}
                className={cn('h-11 min-w-14 px-4', currency === c ? 'bg-pitch font-semibold text-primary-foreground' : 'text-ink-muted hover:text-ink')}>
                {CURRENCY_LABEL[c]}
              </button>
            ))}
          </div>
          <Field id="budget" label={t('Monthly budget ({cur})', { cur: CURRENCY_LABEL[currency] })}>
            <input id="budget" inputMode="numeric" value={budgetInput} onChange={(e) => setBudgetInput(e.target.value)} className="h-11 w-full rounded-lg border border-chalk-strong bg-white px-3 text-[16px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
          </Field>
          <button type="submit" disabled={busy} className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch border border-pitch/50 font-semibold text-pitch hover:bg-pitch/5 disabled:opacity-60">{budget ? t('Change') : t('Set my budget')}</button>
          {budget && <button type="button" disabled={busy} onClick={() => void run(() => setBudget(null))} className="flex min-h-11 items-center text-[14px] text-ink-muted underline hover:text-ink">{t('Remove the budget')}</button>}
        </form>
        {budget && currency !== stored && (
          <p className="mt-2 text-[13px] text-ink-muted">{t('Changing currency starts a new count for the month. Amounts noted in the other currency are kept.')}</p>
        )}

        {budget && (
          <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const n = toInt(spendInput, stored); if (n) void run(() => addSpend(n, note.trim() || undefined), () => { setSpendInput(''); setNote(''); }); }}>
            <Field id="spend" label={t('Amount spent ({cur})', { cur: CURRENCY_LABEL[stored] })}>
              <input id="spend" inputMode="numeric" value={spendInput} onChange={(e) => setSpendInput(e.target.value)} className="h-11 w-full rounded-lg border border-chalk-strong bg-white px-3 text-[16px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
            </Field>
            <Field id="spend-note" label={t('Note (optional)')}>
              <input id="spend-note" value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} className="h-11 w-full rounded-lg border border-chalk-strong bg-white px-3 text-[16px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
            </Field>
            <button type="submit" disabled={busy} className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch border border-chalk-strong font-semibold hover:border-pitch/50 disabled:opacity-60">{t('Note it')}</button>
          </form>
        )}

        {(data?.entries.length ?? 0) > 0 && (
          <ul className="mt-4 divide-y divide-chalk text-sm">
            {data!.entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-1">
                <span className="text-ink-muted">{new Intl.DateTimeFormat(intlLocale, { day: '2-digit', month: 'short' }).format(new Date(e.created_at))}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{e.note}</span>
                <span className="tabular-nums">{money(e.amount)}</span>
                <button type="button" onClick={() => void run(() => deleteSpend(e.id))} disabled={busy} aria-label={t('Delete')} className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted hover:text-down"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ── Mode calme ── */}
      <div className="mt-8 border-t border-chalk pt-6">
        <h3 className="flex items-center gap-2 font-semibold"><Moon className="h-4 w-4 text-pitch" aria-hidden="true" /> {t('Calm mode')}</h3>
        <p className="mt-1 text-sm text-ink-muted">{t('Take a break: coupons, prices and the free pick are hidden on all your devices. A pause cannot be shortened once started.')}</p>
        {calm && calmDate && <p className="mt-3 rounded-lg border border-pitch/30 bg-pitch/5 p-3 text-sm">{t('Calm mode until {date}', { date: calmDate })}</p>}
        {confirmDays ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-[15px]">
            <span>{t('Pause for {n} day(s)? You will not be able to cancel it.', { n: confirmDays })}</span>
            <button type="button" disabled={busy} onClick={() => void run(() => startCalm(confirmDays), () => setConfirmDays(null))} className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch bg-pitch font-semibold text-primary-foreground disabled:opacity-60">{t('Start the pause')}</button>
            <button type="button" onClick={() => setConfirmDays(null)} className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch border border-chalk-strong">{t('Cancel')}</button>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {PAUSES.map((d) => (
              <button key={d} type="button" onClick={() => setConfirmDays(d)} className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch border border-chalk-strong hover:border-pitch/50">
                {d === 1 ? t('24 hours') : d === 30 ? t('1 month') : t('{n} days', { n: d })}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-4 text-[13px] text-destructive">{t(error)}</p>}
      <p className="mt-6 text-[13px] text-ink-muted">{t('Need to talk to someone? See our responsible gaming page.')} <a href="/responsible-gaming" className="underline">{t('Responsible gaming')}</a></p>
    </section>
  );
}
