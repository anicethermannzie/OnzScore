/**
 * "Install the app" support.
 *
 * Chrome/Edge on Android (and desktop) fire `beforeinstallprompt` once, early,
 * often before any React component has mounted — so the event is captured at
 * module load (this module is imported by ServiceWorkerRegistrar, which the
 * root layout renders) and kept until a button asks for it.
 *
 * iPhone/iPad never fire it: Safari only installs through Share → "Add to
 * Home Screen", so the UI shows those steps instead.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallMode = 'prompt' | 'ios' | 'inapp' | 'installed' | 'unsupported';

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep it for our own button instead of the mini-infobar
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  // iPadOS 13+ reports itself as a Mac; touch support gives it away.
  return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

export function isAndroid(userAgent: string): boolean {
  return /Android/i.test(userAgent);
}

/**
 * Browsers built into other apps (WhatsApp, TikTok, Facebook, Instagram…)
 * cannot install a web app: neither the Android prompt nor Safari's
 * "Add to Home Screen" exists there. Most of our visitors arrive through
 * such links, so they are told to open the page in Chrome or Safari first.
 */
export function isInAppBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Bytedance|WhatsApp|Snapchat|Line\/|Twitter|LinkedInApp|GSA\//i.test(userAgent)
    || (isAndroid(userAgent) && /; wv\)/.test(userAgent));
}

/** Android intent link that reopens the current page in Chrome. */
export function chromeIntentUrl(href: string): string {
  const url = new URL(href);
  const scheme = url.protocol.replace(':', '');
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
}

export function installMode(): InstallMode {
  if (typeof window === 'undefined') return 'unsupported';
  if (installed || isStandalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isInAppBrowser(navigator.userAgent)) return 'inapp';
  if (isIos(navigator.userAgent, navigator.maxTouchPoints)) return 'ios';
  return 'unsupported';
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Shows the browser's install dialog. Resolves true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null; // a prompt event can be used only once
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') installed = true;
  notify();
  return outcome === 'accepted';
}
