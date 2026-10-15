'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useLocale } from '@/i18n/LocaleProvider';
import { installMode, promptInstall, subscribeInstall, type InstallMode } from '@/lib/installPrompt';
import { cn } from '@/lib/utils';

const DISMISS_KEY = 'mw-install-dismissed-at';
const DISMISS_DAYS = 14;

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_DAYS * 86400000;
  } catch {
    return false;
  }
}

function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribeInstall, installMode, () => 'unsupported');
}

/**
 * "Install the MatchWise app": one tap on Android/Chrome (the browser's own
 * install dialog), the three Safari steps on iPhone. Hidden once installed,
 * where installing is impossible, and for two weeks after "Not now".
 */
export function InstallAppBanner({ className }: { className?: string }) {
  const { t } = useLocale();
  const mode = useInstallMode();
  const [hidden, setHidden] = useState(true); // decided after mount: localStorage is client-only
  const [iosOpen, setIosOpen] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setHidden(dismissedRecently()), 0);
    return () => window.clearTimeout(id);
  }, []);

  if (hidden || (mode !== 'prompt' && mode !== 'ios')) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
    setHidden(true);
  };

  const install = async () => {
    if (mode === 'ios') setIosOpen(true);
    else await promptInstall();
  };

  return (
    <>
      <div className={cn('flex items-center gap-3 rounded-xl border border-primary/30 bg-card p-3 md:p-4', className)}>
        <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{t('Install the MatchWise app')}</p>
          <p className="text-xs text-muted-foreground">{t('On your home screen, free, with the free pick notification every day.')}</p>
        </div>
        <button type="button" onClick={() => void install()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          <Download className="h-4 w-4" aria-hidden="true" /> {t('Install')}
        </button>
        <button type="button" onClick={dismiss} aria-label={t('Not now')} className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <Sheet open={iosOpen} onOpenChange={setIosOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-10">
          <SheetTitle>{t('Install MatchWise on your iPhone')}</SheetTitle>
          <SheetDescription>{t('Three taps, in Safari. The app then opens full screen from your home screen.')}</SheetDescription>
          <ol className="mt-2 space-y-4 text-sm">
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">1</span>
              <span className="pt-1">{t('Tap the Share button')} <Share className="inline h-4 w-4 align-text-bottom text-primary" aria-label={t('Share')} /> {t('at the bottom of Safari (at the top on iPad).')}</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">2</span>
              <span className="pt-1">{t('Scroll down and tap')} <strong>{t('Add to Home Screen')}</strong> <PlusSquare className="inline h-4 w-4 align-text-bottom text-primary" aria-hidden="true" />.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">3</span>
              <span className="pt-1">{t('Tap')} <strong>{t('Add')}</strong>{t(', top right. Done!')}</span>
            </li>
          </ol>
          <p className="mt-5 text-xs text-muted-foreground">{t('Not in Safari? Open this page in Safari first: other browsers on iPhone may not offer this option.')}</p>
        </SheetContent>
      </Sheet>
    </>
  );
}
