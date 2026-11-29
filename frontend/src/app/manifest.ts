import type { MetadataRoute } from 'next';
import { PWA_BACKGROUND, PWA_THEME } from '@/lib/pwa';

// Makes OnzScore installable from the browser ("Add to Home screen"), which
// for most of our users — on mobile, often on limited data — is the app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'OnzScore',
    short_name: 'OnzScore',
    description: 'The probability of every football match, explained / La probabilité de chaque match de football, expliquée',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: PWA_BACKGROUND,
    theme_color: PWA_THEME,
    categories: ['sports'],
    icons: [
      { src: '/icons/icon-192.png?v=11', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=11', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png?v=11', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
