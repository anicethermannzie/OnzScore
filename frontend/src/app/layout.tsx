import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import localFont from 'next/font/local';
import '@/styles/globals.css';
import { MainLayout } from '@/components/layout/MainLayout';
import { NavigationTracker } from '@/lib/navigation';
import { ServiceWorkerRegistrar } from '@/components/pwa/ServiceWorkerRegistrar';
import { VersionWatcher } from '@/components/pwa/VersionWatcher';
import { ReferralCapture } from '@/components/referral/ReferralCapture';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { LOCALE_COOKIE, resolveLocale } from '@/i18n/config';

// Display + UI face — technical, geometric, not a default.
const display = localFont({
  src: '../assets/fonts/SpaceGrotesk-Variable.woff2',
  variable: '--font-display',
  display:  'swap',
  weight: '100 900',
  style: 'normal',
});

// Every number, price, score, timestamp renders in this. The terminal voice.
const mono = localFont({
  src: '../assets/fonts/JetBrainsMono-Variable.woff2',
  variable: '--font-mono',
  display:  'swap',
  weight: '100 800',
  style: 'normal',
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
  appleWebApp: { capable: true, title: 'OnzScore', statusBarStyle: 'black-translucent' },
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
  themeColor: '#0A0C0F',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Language chosen on the server so the first paint is already in it:
  // the visitor's FR/EN choice (cookie), else their browser language.
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get('accept-language'));
  return (
    <html
      lang={locale}
      className={`${display.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <LocaleProvider initialLocale={locale}>
          <TooltipProvider delayDuration={300}>
            <NavigationTracker />
            <ServiceWorkerRegistrar />
            <VersionWatcher />
            <ReferralCapture />
            <MainLayout>
              {children}
            </MainLayout>
          </TooltipProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}



