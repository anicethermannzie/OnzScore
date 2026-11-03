'use client';

import { useState } from 'react';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';

interface Props {
  fixtureId: number;
  /** Text sent with the image when the phone's share sheet accepts both. */
  text: string;
  className?: string;
}

/**
 * Shares the match card PNG (/og/match/:id) through the phone's share sheet
 * — WhatsApp status, Instagram story, Facebook — or downloads it on desktop.
 */
export function ShareImageButton({ fixtureId, text, className }: Props) {
  const { t, locale } = useLocale();
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');

  async function onClick() {
    if (state === 'busy') return;
    setState('busy');
    try {
      const res = await fetch(`/og/match/${fixtureId}?lang=${locale === 'en' ? 'en' : 'fr'}`);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const file = new File([blob], `onzscore-${fixtureId}.png`, { type: 'image/png' });
      const message = `${text}\n${window.location.href}`;

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: message });
        } catch (err) {
          // Closing the share sheet is not an error.
          if ((err as Error)?.name !== 'AbortError') throw err;
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1_000);
      }
      setState('idle');
    } catch {
      setState('error');
      setTimeout(() => setState('idle'), 3_000);
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={state === 'busy'}
      aria-label={t('Share as image')}
      className={cn('inline-flex h-9 items-center gap-1.5 rounded-md border border-[#00d084]/40 bg-[#00d084]/10 px-3 text-xs font-semibold text-[#00d084] transition hover:bg-[#00d084]/20 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00d084]', className)}
    >
      {state === 'busy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />}
      <span className="hidden sm:inline">{state === 'error' ? t('Image unavailable') : t('Image')}</span>
    </button>
  );
}
