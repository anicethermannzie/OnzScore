// One value per build, inlined into both the browser bundle and the server: the
// app compares the two to notice a new release (see components/pwa/VersionWatcher).
const APP_VERSION = process.env.APP_VERSION || `${Date.now().toString(36)}`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow an isolated local preview alongside the main development server.
  distDir: process.env.ONZSCORE_DEV_DIST_DIR || '.next',
  env: { NEXT_PUBLIC_APP_VERSION: APP_VERSION },
  // Required for the Docker standalone build (copies only what's needed to run)
  output: 'standalone',
  // /tickets was renamed /picks; keep old links, bookmarks and shared URLs working.
  async redirects() {
    return [{ source: '/tickets', destination: '/picks', permanent: true }];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'media.api-sports.io' },
      { protocol: 'https', hostname: 'media-3.api-sports.io' },
      { protocol: 'https', hostname: 'media-2.api-sports.io' },
    ],
  },
};

export default nextConfig;
