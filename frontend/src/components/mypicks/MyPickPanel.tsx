'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Lock, Loader2, Target } from 'lucide-react';
import { myPicksApi } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { outcomeLabel } from '@/lib/trackRecord';
import { cn } from '@/lib/utils';
import type { MatchOutcome, MyPick } from '@/types';
import { tk } from '@/i18n/translate';

const OUTCOMES: MatchOutcome[] = ['HOME_WIN', 'DRAW', 'AWAY_WIN'];

function apiError(err: unknown): string | null {
  const data = (err as { response?: { data?: { detail?: string } } })?.response?.data;
  return data?.detail ?? null;
}

/**
 * Your own call on this match, next to the model's. Saved picks lock at
 * kick-off and are graded with the same ledger as the public track record.
 */
export function MyPickPanel({
  fixtureId, homeTeam, awayTeam, modelPick, started,
}: { fixtureId: number; homeTeam: string; awayTeam: string; modelPick: MatchOutcome | null; started: boolean }) {
  const { t } = useLocale();
  const { isAuthenticated, initialized } = useAuth();
  const [pick, setPick] = useState<MyPick | null>(null);
  const [saving, setSaving] = useState<MatchOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    let alive = true;
    void myPicksApi.get(fixtureId)
      .then(({ data }) => { if (alive) setPick(data && typeof data === 'object' ? (data as MyPick) : null); })
      .catch(() => {});
    return () => { alive = false; };
  }, [fixtureId, isAuthenticated]);

  const choose = useCallback(async (outcome: MatchOutcome) => {
    setSaving(outcome);
    setError(null);
    try {
      if (pick?.pick === outcome) {
        await myPicksApi.remove(fixtureId);
        setPick(null);
      } else {
        const { data } = await myPicksApi.set(fixtureId, outcome);
        setPick(data as MyPick);
      }
    } catch (err) {
      setError(apiError(err) ?? tk("We couldn't save your pick. Please try again."));
    } finally {
      setSaving(null);
    }
  }, [fixtureId, pick]);

  if (!initialized) return null;

  const locked = started || pick?.locked === true;
  const name = (o: MatchOutcome) => t(outcomeLabel(o, homeTeam, awayTeam));

  return (
    <section className="rounded-2xl border border-chalk bg-surface p-5 lg:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold  text-pitch">{t('My pick')}</p>
          <h2 className="mt-2 text-xl font-semibold">{t('Your call on this match')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('Locked at kick-off and graded after the final whistle, like the model.')} {t('10 points if you are right, no money involved.')}</p>
        </div>
        <Link href="/my-picks" className="inline-flex items-center gap-1.5 text-sm text-pitch hover:text-ink"><Target className="h-3.5 w-3.5" aria-hidden="true" /> {t('My picks')}</Link>
      </div>

      {!isAuthenticated ? (
        <p className="mt-5 text-sm text-ink-muted">
          <Link href="/login" className="text-pitch hover:underline">{t('Sign in')}</Link> {t('to make your own pick and track your hit rate.')}
        </p>
      ) : (
        <>
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {OUTCOMES.map((o) => {
              const selected = pick?.pick === o;
              return (
                <button
                  key={o}
                  type="button"
                  disabled={locked || saving !== null}
                  onClick={() => void choose(o)}
                  aria-pressed={selected}
                  className={cn(
                    'flex items-center justify-between rounded-lg border px-3 py-3 text-left text-sm transition disabled:cursor-not-allowed',
                    selected ? 'border-pitch bg-tint' : 'border-chalk bg-field hover:border-pitch disabled:opacity-60',
                  )}
                >
                  <span className="min-w-0 truncate">{name(o)}</span>
                  <span className="ml-2 flex shrink-0 items-center gap-1.5">
                    {modelPick === o && <span className="rounded bg-field px-1.5 py-0.5 text-[13px]  text-ink-muted">{t('Model')}</span>}
                    {saving === o ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : selected ? <Check className="h-3.5 w-3.5 text-pitch" aria-hidden="true" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 text-xs text-ink-muted">
            {locked ? (
              <span className="inline-flex items-center gap-1.5"><Lock className="h-3 w-3" aria-hidden="true" />
                {pick ? t('Picks are locked. Yours: {pick}.', { pick: name(pick.pick) }) : t('Picks are locked: this match has started.')}
                {pick && pick.status !== 'pending' && <span className={cn('ml-1 font-semibold', pick.status === 'correct' ? 'text-pitch' : pick.status === 'missed' ? 'text-down' : '')}>{t(pick.status === 'correct' ? 'Correct' : pick.status === 'missed' ? 'Missed' : 'Void')}</span>}
              </span>
            ) : pick ? t('Tap your pick again to remove it. You can change it until kick-off.') : t('Choose an outcome. You can change it until kick-off.')}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-down">{t(error)}</p>}
        </>
      )}
    </section>
  );
}
