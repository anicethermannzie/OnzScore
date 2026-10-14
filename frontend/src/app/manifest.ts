import type { MetadataRoute } from 'next';

// Makes MatchWise installable from the browser ("Add to Home screen"), which
// for most of our users — on mobile, often on limited data — is the app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MatchWise',
    short_name: 'MatchWise',
    description: 'AI-powered football predictions / Pronostics football par IA',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0A0C0F',
    theme_color: '#0A0C0F',
    categories: ['sports'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
