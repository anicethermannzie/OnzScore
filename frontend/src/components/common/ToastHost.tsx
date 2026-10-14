'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { useToastStore, type ToastMessage } from '@/stores/toastStore';
import { useT } from '@/i18n/LocaleProvider';

export function ToastHost() {
  const { toasts, dismissToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 right-4 z-[100] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={() => dismissToast(toast.id)} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const t = useT();
  useEffect(() => {
    const timer = setTimeout(onDismiss, 5000);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <div className="bg-card border border-primary/30 rounded-lg shadow-lg p-4 flex items-start gap-3 animate-in slide-in-from-bottom-4 fade-in">
      <div className="h-6 w-6 shrink-0 rounded-full bg-primary/10 border border-primary flex items-center justify-center text-primary">
        <Check className="h-3.5 w-3.5" />
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-xs font-bold text-foreground">{t(toast.message)}</p>
        {toast.href && (
          <Link
            href={toast.href}
            onClick={onDismiss}
            className="inline-block text-xs font-semibold text-primary hover:underline underline-offset-2"
          >
            {t(toast.linkLabel ?? 'View')} &rarr;
          </Link>
        )}
      </div>
      <button
        onClick={onDismiss}
        aria-label={t('Dismiss notification')}
        className="p-1 -m-1 rounded-full hover:bg-muted text-muted-foreground transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
