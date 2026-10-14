'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Bot, Loader2, RotateCcw, Send, User } from 'lucide-react';
import { predictionApi, type ChatTurn } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { cn } from '@/lib/utils';

const SUGGESTIONS = [
  tk('Who is the favourite, and why?'),
  tk('Will both teams score?'),
  tk('How many goals should we expect?'),
  tk('What is the main risk in this prediction?'),
];

const MAX_CHARS = 1000;

function apiError(err: unknown): string {
  const res = (err as { response?: { status?: number; data?: { detail?: unknown } } })?.response;
  if (typeof res?.data?.detail === 'string') return res.data.detail;
  if (res?.status === 401) return tk('Sign in to chat with MatchWise AI.');
  return tk('MatchWise AI is not available right now.');
}

/**
 * "Ask MatchWise AI" about one match. The backend grounds the assistant on
 * this match's prediction, limited to what the user's plan includes, and caps
 * messages per day. Render with key={fixtureId} so another match starts a new
 * conversation.
 */
export function MatchChat({ fixtureId, homeTeam, awayTeam }: { fixtureId: number; homeTeam: string; awayTeam: string }) {
  const { t, locale } = useLocale();
  const { isAuthenticated, initialized } = useAuth();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<{ remaining: number; limit: number } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [turns, sending]);

  const ask = async (question: string) => {
    const text = question.trim().slice(0, MAX_CHARS);
    if (!text || sending) return;
    const history: ChatTurn[] = [...turns, { role: 'user', content: text }];
    setTurns(history);
    setInput('');
    setError(null);
    setSending(true);
    try {
      const { data } = await predictionApi.chat(fixtureId, history, locale);
      setTurns([...history, { role: 'assistant', content: data.reply }]);
      setQuota({ remaining: data.remaining, limit: data.limit });
    } catch (err) {
      setError(apiError(err));
      setTurns(turns); // drop the unanswered question
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  const onSubmit = (e: FormEvent) => { e.preventDefault(); void ask(input); };

  if (!initialized) return null;

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0b1714] p-5 lg:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#00d084]">{t('Ask MatchWise AI')}</p>
          <h2 className="mt-2 text-xl font-semibold">{t('{home} vs {away}', { home: homeTeam, away: awayTeam })}</h2>
          <p className="mt-1 text-sm text-white/45">{t('Answers use this match’s model data only. They can be wrong, and probabilities are estimates, not guarantees.')}</p>
        </div>
        {turns.length > 0 && (
          <button type="button" onClick={() => { setTurns([]); setError(null); }} className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> {t('New conversation')}
          </button>
        )}
      </div>

      {!isAuthenticated ? (
        <p className="mt-5 text-sm text-white/60">
          <Link href="/login" className="text-[#00d084] hover:underline">{t('Sign in')}</Link> {t('to ask MatchWise AI about this match.')}
        </p>
      ) : (
        <>
          <div className="mt-5 max-h-[460px] space-y-4 overflow-y-auto pr-1" aria-live="polite">
            {turns.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" disabled={sending} onClick={() => void ask(t(s))}
                    className="rounded-full border border-white/15 px-3 py-1.5 text-sm text-white/75 transition hover:border-[#00d084] hover:text-white disabled:opacity-50">
                    {t(s)}
                  </button>
                ))}
              </div>
            )}
            {turns.map((turn, i) => (
              <div key={i} className={cn('flex gap-3', turn.role === 'user' && 'flex-row-reverse')}>
                <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', turn.role === 'user' ? 'bg-white/10' : 'bg-[#00d084]/15 text-[#00d084]')} aria-hidden="true">
                  {turn.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                </span>
                <p className={cn('max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed', turn.role === 'user' ? 'bg-white/10 text-white' : 'bg-[#07100e] text-white/85')}>
                  <span className="sr-only">{turn.role === 'user' ? t('You') : 'MatchWise AI'}: </span>{turn.content}
                </p>
              </div>
            ))}
            {sending && (
              <p className="flex items-center gap-2 text-sm text-white/50"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {t('MatchWise AI is thinking…')}</p>
            )}
            <div ref={endRef} />
          </div>

          {error && <p role="alert" className="mt-3 text-sm text-down">{t(error)}</p>}

          <form onSubmit={onSubmit} className="mt-4 flex gap-2">
            <label htmlFor="match-chat-input" className="sr-only">{t('Your question')}</label>
            <input id="match-chat-input" value={input} maxLength={MAX_CHARS} onChange={(e) => setInput(e.target.value)}
              placeholder={t('Ask about this match…')} disabled={sending || quota?.remaining === 0}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#07100e] px-4 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#00d084] focus:outline-none disabled:opacity-50" />
            <button type="submit" disabled={sending || !input.trim() || quota?.remaining === 0} aria-label={t('Send')}
              className="inline-flex items-center justify-center rounded-xl bg-[#00d084] px-4 text-[#04110c] transition hover:bg-[#00e894] disabled:opacity-40">
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
          <p className="mt-2 text-xs text-white/40">
            {quota && t('{remaining} of {limit} messages left today.', { remaining: quota.remaining, limit: quota.limit })}{' '}
            <Link href="/responsible-gaming" className="hover:text-white/70 hover:underline">{t('Play responsibly. 18+.')}</Link>
          </p>
        </>
      )}
    </section>
  );
}
