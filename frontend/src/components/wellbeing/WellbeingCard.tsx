'use client';
import { BrandText } from '@/components/common/BrandText';


import { useState } from 'react';
import { Moon, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWellbeing } from '@/hooks/useWellbeing';
import { useLocale } from '@/i18n/LocaleProvider';
import { CURRENCY_LABEL, formatBudget } from '@/stores/wellbeingStore';
import type { BudgetCurrency } from '@/types';

const PAUSES = [1, 3, 7, 30] as const;
function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="flex w-full flex-col gap-1.5 sm:w-48"><label htmlFor={id} className="text-[13px] font-medium text-ink-muted">{label}</label>{children}</div>;
}

/**
 * Profile card: the monthly budget the user sets for themselves, what they
 * noted spending this month, and the "mode calme" pause.
 */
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

  if (!loaded) return <section id="wellbeing" className="h-40 animate-pulse rounded-2xl border border-chalk bg-surface scroll-mt-24" />;

  const budget = data?.monthlyBudget ?? null;
  const stored: BudgetCurrency = data?.currency ?? 'XOF';
  const currency: BudgetCurrency = currencyChoice ?? (budget ? stored : locale === 'fr' ? 'XOF' : 'USD');
  const money = (n: number) => formatBudget(n, stored, intlLocale);
  const ratio = data?.usedRatio ?? 0;
  const calmDate = data?.calmUntil
    ? new Intl.DateTimeFormat(intlLocale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(data.calmUntil))
    : null;

  return (
    <section id="wellbeing" className="scroll-mt-24 rounded-2xl border border-chalk bg-surface p-5 sm:p-7">
      <h2 className="text-xl font-bold">{t('My budget and pauses')}</h2>
      <p className="mt-1 text-sm text-ink-muted"><BrandText>{t('OnzScore never takes bets. If you bet elsewhere, set yourself a monthly budget: we remind you at 80% and 100%.')}</BrandText></p>

      {/* ── Monthly budget ── */}
      <div className="mt-6">
        {budget ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-2 text-sm">
              <span>{t('{spent} noted out of {budget}.', { spent: money(data!.spentThisMonth), budget: money(budget) })}</span>
              <span className={cn('tabular-nums font-semibold', ratio >= 1 ? 'text-down' : ratio >= 0.8 ? 'text-hold' : 'text-pitch')}>{Math.round(ratio * 100)}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-field" aria-hidden="true">
              <div className={cn('h-full', ratio >= 1 ? 'bg-down' : ratio >= 0.8 ? 'bg-hold' : 'bg-pitch')} style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
            </div>
          </>
        ) : (
          <p className="text-sm text-ink">{t('No budget set yet.')}</p>
        )}

        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const n = toInt(budgetInput, currency); if (n && n >= (currency === 'XOF' ? 100 : 1)) void run(() => setBudget(n, currency), () => { setBudgetInput(''); setCurrencyChoice(null); }); }}>
          <div role="radiogroup" aria-label={t('Currency')} className="inline-flex rounded-lg border border-chalk p-0.5 text-sm">
            {(['XOF', 'USD'] as const).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => setCurrencyChoice(c)}
                className={cn('min-h-11 min-w-14 rounded-md px-3 py-1.5', currency === c ? 'bg-pitch font-semibold text-white' : 'text-ink-muted hover:text-ink')}>
                {CURRENCY_LABEL[c]}
              </button>
            ))}
          </div>
          <Field id="budget" label={t('Monthly budget ({cur})', { cur: CURRENCY_LABEL[currency] })}>
          <input id="budget" inputMode="numeric" value={budgetInput} onChange={(e) => setBudgetInput(e.target.value)} placeholder={t('Monthly budget ({cur})', { cur: CURRENCY_LABEL[currency] })}
            className="w-full h-11 rounded-btn border border-chalk bg-surface px-3 text-[16px] text-ink placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
          </Field>
          <button type="submit" disabled={busy} className="rounded-lg border border-pitch min-h-11 px-4 py-2 text-sm font-semibold text-pitch hover:bg-tint disabled:opacity-60">{budget ? t('Change') : t('Set my budget')}</button>
          {budget && <button type="button" disabled={busy} onClick={() => void run(() => setBudget(null))} className="min-h-11 px-2 text-[13px] text-ink-muted underline underline-offset-4 hover:text-ink">{t('Remove the budget')}</button>}
        </form>
        {budget && currency !== stored && (
          <p className="mt-2 text-xs text-ink-muted">{t('Changing currency starts a new count for the month. Amounts noted in the other currency are kept.')}</p>
        )}

        {budget && (
          <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const n = toInt(spendInput, stored); if (n) void run(() => addSpend(n, note.trim() || undefined), () => { setSpendInput(''); setNote(''); }); }}>
            <Field id="wellbeing-spend" label={t('Amount spent ({cur})', { cur: CURRENCY_LABEL[stored] })}>
            <input id="wellbeing-spend" inputMode="numeric" value={spendInput} onChange={(e) => setSpendInput(e.target.value)}
              className="w-full h-11 rounded-btn border border-chalk bg-surface px-3 text-[16px] text-ink placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
            </Field>
            <Field id="wellbeing-note" label={t('Note (optional)')}>
            <input id="wellbeing-note" value={note} maxLength={60} onChange={(e) => setNote(e.target.value)}
              className="w-full h-11 rounded-btn border border-chalk bg-surface px-3 text-[16px] text-ink placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pitch" />
            </Field>
            <button type="submit" disabled={busy} className="rounded-lg border border-chalk min-h-11 px-4 py-2 text-sm hover:border-pitch disabled:opacity-60">{t('Note it')}</button>
          </form>
        )}

        {(data?.entries.length ?? 0) > 0 && (
          <ul className="mt-4 divide-y divide-white/5 text-sm">
            {data!.entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-ink-muted">{new Intl.DateTimeFormat(intlLocale, { day: '2-digit', month: 'short' }).format(new Date(e.created_at))}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{e.note}</span>
                <span className="tabular-nums">{money(e.amount)}</span>
                <button type="button" onClick={() => void run(() => deleteSpend(e.id))} disabled={busy} aria-label={t('Delete')} className="flex h-11 w-11 items-center justify-center text-ink-muted hover:text-down"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ── Mode calme ── */}
      <div className="mt-8 border-t border-chalk pt-6">
        <h3 className="flex items-center gap-2 font-semibold"><Moon className="h-4 w-4 text-pitch" aria-hidden="true" /> {t('Calm mode')}</h3>
        <p className="mt-1 text-sm text-ink-muted">{t('Take a break: combos, prices and the free pick are hidden on all your devices. A pause cannot be shortened once started.')}</p>
        {calm && calmDate && <p className="mt-3 rounded-lg border border-pitch bg-tint p-3 text-sm">{t('Calm mode until {date}', { date: calmDate })}</p>}
        {confirmDays ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span>{t('Pause for {n} day(s)? You will not be able to cancel it.', { n: confirmDays })}</span>
            <button type="button" disabled={busy} onClick={() => void run(() => startCalm(confirmDays), () => setConfirmDays(null))} className="rounded-lg bg-pitch min-h-11 px-4 py-2 font-semibold text-white disabled:opacity-60">{t('Start the pause')}</button>
            <button type="button" onClick={() => setConfirmDays(null)} className="rounded-lg border border-chalk min-h-11 px-4 py-2">{t('Cancel')}</button>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {PAUSES.map((d) => (
              <button key={d} type="button" onClick={() => setConfirmDays(d)} className="rounded-lg border border-chalk min-h-11 px-4 py-2 text-sm hover:border-pitch">
                {d === 1 ? t('24 hours') : d === 30 ? t('1 month') : t('{n} days', { n: d })}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-4 text-xs text-red-300">{t(error)}</p>}
      <p className="mt-6 text-xs text-ink-muted">{t('Need to talk to someone? See our responsible gaming page.')} <a href="/responsible-gaming" className="underline">{t('Responsible gaming')}</a></p>
    </section>
  );
}
