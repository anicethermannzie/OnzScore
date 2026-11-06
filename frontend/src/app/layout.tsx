import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import localFont from 'next/font/local';
import { Inter } from 'next/font/google';
import '@/styles/globals.css';
import { MainLayout } from '@/components/layout/MainLayout';
import { NavigationTracker } from '@/lib/navigation';
import { ServiceWorkerRegistrar } from '@/components/pwa/ServiceWorkerRegistrar';
import { VersionWatcher } from '@/components/pwa/VersionWatcher';
import { ReferralCapture } from '@/components/referral/ReferralCapture';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { LOCALE_COOKIE, resolveLocale } from '@/i18n/config';

// Fallback face for Android and desktop. The font stacks (tailwind.config.ts) put the
// system UI font first (SF on Apple); Inter only renders where that is missing.
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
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
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get('accept-language'));
  return (
    <html
      lang={locale}
      className={`${inter.variable} ${mono.variable}`}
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



