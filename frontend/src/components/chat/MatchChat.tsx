'use client';
import { BrandText } from '@/components/common/BrandText';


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
  if (res?.status === 401) return tk('Sign in to chat with OnzScore AI.');
  return tk('OnzScore AI is not available right now.');
}

/**
 * "Ask OnzScore AI" about one match. The backend grounds the assistant on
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
    <section className="rounded-2xl border border-chalk bg-surface p-5 lg:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold  text-pitch"><BrandText>{t('Ask OnzScore AI')}</BrandText></p>
          <h2 className="mt-2 text-xl font-semibold">{t('{home} vs {away}', { home: homeTeam, away: awayTeam })}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('Answers use this match’s model data only. They can be wrong, and probabilities are estimates, not guarantees.')}</p>
        </div>
        {turns.length > 0 && (
          <button type="button" onClick={() => { setTurns([]); setError(null); }} className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> {t('New conversation')}
          </button>
        )}
      </div>

      {!isAuthenticated ? (
        <p className="mt-5 text-sm text-ink-muted">
          <Link href="/login" className="text-pitch hover:underline">{t('Sign in')}</Link> <BrandText>{t('to ask OnzScore AI about this match.')}</BrandText>
        </p>
      ) : (
        <>
          <div className="mt-5 max-h-[460px] space-y-4 overflow-y-auto pr-1" aria-live="polite">
            {turns.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" disabled={sending} onClick={() => void ask(t(s))}
                    className="rounded-full border border-chalk px-3 py-1.5 text-sm text-ink transition hover:border-pitch hover:text-ink disabled:opacity-50">
                    {t(s)}
                  </button>
                ))}
              </div>
            )}
            {turns.map((turn, i) => (
              <div key={i} className={cn('flex gap-3', turn.role === 'user' && 'flex-row-reverse')}>
                <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', turn.role === 'user' ? 'bg-field' : 'bg-tint text-pitch')} aria-hidden="true">
                  {turn.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                </span>
                <p className={cn('max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed', turn.role === 'user' ? 'bg-field text-ink' : 'bg-surface text-ink')}>
                  <span className="sr-only">{turn.role === 'user' ? t('You') : 'OnzScore AI'}: </span>{turn.content}
                </p>
              </div>
            ))}
            {sending && (
              <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> <BrandText>{t('OnzScore AI is thinking…')}</BrandText></p>
            )}
            <div ref={endRef} />
          </div>

          {error && <p role="alert" className="mt-3 text-sm text-down">{t(error)}</p>}

          <form onSubmit={onSubmit} className="mt-4 flex gap-2">
            <label htmlFor="match-chat-input" className="sr-only">{t('Your question')}</label>
            <input id="match-chat-input" value={input} maxLength={MAX_CHARS} onChange={(e) => setInput(e.target.value)}
              placeholder={t('Ask about this match…')} disabled={sending || quota?.remaining === 0}
              className="min-w-0 flex-1 rounded-xl border border-chalk bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-pitch focus:outline-none disabled:opacity-50" />
            <button type="submit" disabled={sending || !input.trim() || quota?.remaining === 0} aria-label={t('Send')}
              className="inline-flex items-center justify-center rounded-xl bg-pitch px-4 text-white transition hover:bg-pitch-2 disabled:opacity-40">
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
          <p className="mt-2 text-xs text-ink-muted">
            {quota && t('{remaining} of {limit} messages left today.', { remaining: quota.remaining, limit: quota.limit })}{' '}
            <Link href="/responsible-gaming" className="hover:text-ink hover:underline">{t('Play responsibly. 18+.')}</Link>
          </p>
        </>
      )}
    </section>
  );
}
