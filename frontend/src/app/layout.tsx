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

export const metadata: Metadata = {
  title:       'OnzScore - AI-powered football predictions',
  description: 'AI-powered football predictions: match probabilities, model-implied price, and statistical analysis. Built by ZahTech LLC.',
  applicationName: 'OnzScore',
  icons: {
    icon: '/brand/favicon.png?v=3',
    shortcut: '/brand/favicon.png?v=3',
    apple: '/icons/apple-touch-icon.png?v=3',
  },
  appleWebApp: { capable: true, title: 'OnzScore', statusBarStyle: 'default' },
  openGraph: {
    title:       'OnzScore - AI-powered football predictions',
    description: 'AI-powered football predictions: match probabilities, model-implied price, and statistical analysis.',
    siteName:    'OnzScore',
    type:        'website',
  },
  twitter: {
    card:        'summary',
    title:       'OnzScore - AI-powered football predictions',
    description: 'AI-powered football predictions: match probabilities, model-implied price, and statistical analysis.',
  },
  keywords:    ['football', 'soccer', 'predictions', 'live scores', 'match analysis', 'OnzScore', 'ZahTech'],
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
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



