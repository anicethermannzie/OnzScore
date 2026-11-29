import type { Metadata, Viewport } from 'next';
import type { CSSProperties } from 'react';
import { cookies, headers } from 'next/headers';
import { Manrope } from 'next/font/google';
import '@/styles/globals.css';
import { MainLayout } from '@/components/layout/MainLayout';
import { NavigationTracker } from '@/lib/navigation';
import { ServiceWorkerRegistrar } from '@/components/pwa/ServiceWorkerRegistrar';
import { SessionGuard } from '@/components/auth/SessionGuard';
import { VersionWatcher } from '@/components/pwa/VersionWatcher';
import { ReferralCapture } from '@/components/referral/ReferralCapture';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { IdleSessionGuard } from '@/components/auth/IdleSessionGuard';
import { LOCALE_COOKIE, resolveLocale } from '@/i18n/config';
import { AppSplash } from '@/components/pwa/AppSplash';
import { PWA_BACKGROUND, PWA_THEME, SPLASH_BOOTSTRAP_SCRIPT } from '@/lib/pwa';

// Manrope is shared by interface text and headings, matching the public landing.
// Latin-ext covers club and player names (Beşiktaş, Łódź, Újpest).
const body = Manrope({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

const COPY = {
  fr: {
    title: 'OnzScore - La probabilité de chaque match de football',
    description: 'Les probabilités de chaque match de football, expliquées : forme, face-à-face, buts. Statistiques à titre informatif, aucun résultat n’est garanti. Réservé aux 18 ans et plus.',
  },
  en: {
    title: 'OnzScore - The probability of every football match',
    description: 'The probability of every football match, explained: form, head-to-head, goals. Statistics for information only, no result is guaranteed. 18 and over.',
  },
} as const;

// The title and descriptions follow the visitor's language, like the rest of the page.
export async function generateMetadata(): Promise<Metadata> {
  const jar = await cookies();
  const locale = resolveLocale(jar.get(LOCALE_COOKIE)?.value, (await headers()).get('accept-language'));
  const { title, description } = COPY[locale === 'fr' ? 'fr' : 'en'];
  return {
    title,
    description,
    applicationName: 'OnzScore',
    icons: {
      icon: '/brand/favicon.png?v=11',
      shortcut: '/brand/favicon.png?v=11',
      apple: '/icons/apple-touch-icon.png?v=11',
    },
    appleWebApp: { capable: true, title: 'OnzScore', statusBarStyle: 'default' },
    // Next emits the standard mobile-web-app-capable tag; iOS also needs this name.
    other: { 'apple-mobile-web-app-capable': 'yes' },
    openGraph: { title, description, siteName: 'OnzScore', type: 'website' },
    twitter: { card: 'summary', title, description },
    keywords: ['football', 'soccer', 'probabilities', 'live scores', 'match analysis', 'OnzScore', 'ZahTech'],
  };
}

export const viewport: Viewport = {
  themeColor: PWA_THEME,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Language chosen on the server so the first paint is already in it:
  // the visitor's FR/EN choice (cookie), else their browser language.
  const jar = await cookies();
  const locale = resolveLocale(jar.get(LOCALE_COOKIE)?.value, (await headers()).get('accept-language'));
  const hasSession = jar.has('betaction-session');
  return (
    <html
      lang={locale}
      className={body.variable}
      style={{ '--pwa-background': PWA_BACKGROUND, backgroundColor: PWA_BACKGROUND } as CSSProperties}
      suppressHydrationWarning
    >
      <head>
        <script id="onzscore-splash-bootstrap" dangerouslySetInnerHTML={{ __html: SPLASH_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        <LocaleProvider initialLocale={locale}>
          <AppSplash />
          <IdleSessionGuard />
          <TooltipProvider delayDuration={300}>
            <NavigationTracker />
            <ServiceWorkerRegistrar />
            <SessionGuard />
            <VersionWatcher />
            <ReferralCapture />
            <MainLayout hasSession={hasSession}>
              {children}
            </MainLayout>
          </TooltipProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}



