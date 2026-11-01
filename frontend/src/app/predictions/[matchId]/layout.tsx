import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { LOCALE_COOKIE, resolveLocale } from '@/i18n/config';

/**
 * Link previews (WhatsApp, X, Facebook) of a match page show its share card.
 * The page itself is a client component, so the metadata lives here.
 */
export async function generateMetadata({ params }: { params: Promise<{ matchId: string }> }): Promise<Metadata> {
  const { matchId } = await params;
  if (!/^\d{1,9}$/.test(matchId)) return {};
  const h = await headers();
  const host = (h.get('x-forwarded-host') || h.get('host') || '').split(',')[0].trim();
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return {};
  // Public links are https; plain http only for a local dev server.
  const proto = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https';
  const lang = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value, h.get('accept-language'));
  const image = `${proto}://${host}/og/match/${matchId}?lang=${lang}`;
  const title = 'OnzScore';
  const description = lang === 'fr'
    ? 'Probabilités du modèle OnzScore pour ce match. Analyse statistique, aucun résultat garanti. 18+'
    : 'OnzScore model probabilities for this match. Statistical analysis, no outcome guaranteed. 18+';
  return {
    openGraph: { title, description, siteName: 'OnzScore', type: 'website', images: [{ url: image, width: 1080, height: 1350, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default function MatchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
