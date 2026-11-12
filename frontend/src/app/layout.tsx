import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import '@/styles/globals.css';
import { MainLayout } from '@/components/layout/MainLayout';
import { NavigationTracker } from '@/lib/navigation';
import { ServiceWorkerRegistrar } from '@/components/pwa/ServiceWorkerRegistrar';
import { VersionWatcher } from '@/components/pwa/VersionWatcher';
import { ReferralCapture } from '@/components/referral/ReferralCapture';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { LOCALE_COOKIE, resolveLocale } from '@/i18n/config';

// Text: Plus Jakarta Sans, a rounded geometric sans with real tabular figures.
// Titles: Fraunces, a soft serif with an optical-size axis, used only at heading sizes.
// Latin-ext covers club and player names (Beşiktaş, Łódź, Újpest).
const body = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});
const display = Fraunces({
  subsets: ['latin', 'latin-ext'],
  axes: ['opsz'],
  variable: '--font-display',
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
      icon: '/brand/favicon.png?v=3',
      shortcut: '/brand/favicon.png?v=3',
      apple: '/icons/apple-touch-icon.png?v=3',
    },
    appleWebApp: { capable: true, title: 'OnzScore', statusBarStyle: 'default' },
    openGraph: { title, description, siteName: 'OnzScore', type: 'website' },
    twitter: { card: 'summary', title, description },
    keywords: ['football', 'soccer', 'probabilities', 'live scores', 'match analysis', 'OnzScore', 'ZahTech'],
  };
}

export const viewport: Viewport = {
  themeColor: '#0A4F3A',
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
      className={`${body.variable} ${display.variable}`}
      suppressHydrationWarning
    >
      <body>
        <LocaleProvider initialLocale={locale}>
          <TooltipProvider delayDuration={300}>
            <NavigationTracker />
            <ServiceWorkerRegistrar />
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



