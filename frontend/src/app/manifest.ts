import type { MetadataRoute } from 'next';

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
    background_color: '#E4ECE7',
    theme_color: '#0A4F3A',
    categories: ['sports'],
    icons: [
      { src: '/icons/icon-192.png?v=3', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
