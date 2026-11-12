'use client';
import { BrandText } from '@/components/common/BrandText';


import { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { Copy, Download, ExternalLink, PlusSquare, Share, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useLocale } from '@/i18n/LocaleProvider';
import { chromeIntentUrl, installMode, isAndroid, promptInstall, subscribeInstall, type InstallMode } from '@/lib/installPrompt';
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
 * "Install the OnzScore app": one tap on Android/Chrome (the browser's own
 * install dialog), the three Safari steps on iPhone, and — inside WhatsApp,
 * TikTok, Facebook… where installing is impossible — a way out to Chrome
 * (Android) or Safari (iPhone). Hidden once installed,
 * where installing is impossible, and for two weeks after "Not now".
 */
export function InstallAppBanner({ className }: { className?: string }) {
  const { t } = useLocale();
  const mode = useInstallMode();
  const [hidden, setHidden] = useState(true); // decided after mount: localStorage is client-only
  const [iosOpen, setIosOpen] = useState(false);
  const [inappOpen, setInappOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setHidden(dismissedRecently()), 0);
    return () => window.clearTimeout(id);
  }, []);

  if (hidden || (mode !== 'prompt' && mode !== 'ios' && mode !== 'inapp')) return null;

  const android = typeof navigator !== 'undefined' && isAndroid(navigator.userAgent);
  const inapp = mode === 'inapp';

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
    setHidden(true);
  };

  const install = async () => {
    if (inapp) {
      // Android: hand the page to Chrome, which then offers the install.
      if (android) window.location.href = chromeIntentUrl(window.location.href);
      else setInappOpen(true);
    } else if (mode === 'ios') setIosOpen(true);
    else await promptInstall();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch { /* clipboard blocked: the steps still work */ }
  };

  return (
    <>
      <div className={cn('flex items-center gap-3 rounded-xl border border-primary/30 bg-card p-3 md:p-4', className)}>
        <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold"><BrandText>{t('Install the OnzScore app')}</BrandText></p>
          <p className="text-xs text-muted-foreground">
            {inapp
              ? (android ? t('Open this page in Chrome to install it on your phone.') : t('Open this page in Safari to install it on your iPhone.'))
              : t('On your home screen, free, with the free pick notification every day.')}
          </p>
        </div>
        <button type="button" onClick={() => void install()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          {inapp && android
            ? <><ExternalLink className="h-4 w-4" aria-hidden="true" /> {t('Open in Chrome')}</>
            : <><Download className="h-4 w-4" aria-hidden="true" /> {t('Install')}</>}
        </button>
        <button type="button" onClick={dismiss} aria-label={t('Not now')} className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <Sheet open={iosOpen} onOpenChange={setIosOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-10">
          <SheetTitle><BrandText>{t('Install OnzScore on your iPhone')}</BrandText></SheetTitle>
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

      <Sheet open={inappOpen} onOpenChange={setInappOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-10">
          <SheetTitle><BrandText>{t('Open OnzScore in Safari')}</BrandText></SheetTitle>
          <SheetDescription>{t('You are in the browser of another app (WhatsApp, TikTok, Facebook…). It cannot install apps, Safari can.')}</SheetDescription>
          <ol className="mt-2 space-y-4 text-sm">
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">1</span>
              <span className="pt-1">{t('Tap the menu (•••) or the Share icon of this screen.')}</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">2</span>
              <span className="pt-1">{t('Choose')} <strong>{t('Open in Safari')}</strong> {t('(or “Open in browser”).')}</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">3</span>
              <span className="pt-1">{t('In Safari, tap Install on this banner and follow the three steps.')}</span>
            </li>
          </ol>
          <button type="button" onClick={() => void copyLink()}
            className="mt-5 inline-flex items-center gap-1.5 rounded border border-border px-3 py-2 text-sm font-semibold hover:bg-muted">
            <Copy className="h-4 w-4" aria-hidden="true" /> {copied ? t('Link copied: paste it in Safari') : t('Copy the link')}
          </button>
        </SheetContent>
      </Sheet>
    </>
  );
}
