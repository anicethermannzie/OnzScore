import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import manifest from '@/app/manifest';
import Loading from '@/app/loading';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { ZahTechCredit } from '@/components/common/ZahTechCredit';
import { PWA_BACKGROUND, PWA_THEME, SPLASH_BOOTSTRAP_SCRIPT, SPLASH_SESSION_KEY } from '@/lib/pwa';
import { AppSplash } from './AppSplash';

function bootstrap(seen: string | null, blocked = false) {
  const dataset: Record<string, string> = {};
  runInNewContext(SPLASH_BOOTSTRAP_SCRIPT, {
    document: { documentElement: { dataset } },
    sessionStorage: { getItem: (key: string) => {
      expect(key).toBe(SPLASH_SESSION_KEY);
      if (blocked) throw new Error('Storage blocked');
      return seen;
    } },
  });
  return dataset.onzscoreSplash;
}

describe('launch behavior', () => {
  it('shows on a fresh session, skips returning sessions and tolerates blocked storage', () => {
    expect(bootstrap(null)).toBe('pending');
    expect(bootstrap('1')).toBe('skip');
    expect(bootstrap(null, true)).toBe('skip');
  });

  it.each(['en', 'fr'] as const)('server-renders matching accessible %s markup', (locale) => {
    const html = renderToStaticMarkup(<LocaleProvider initialLocale={locale}><AppSplash /></LocaleProvider>);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(locale === 'fr' ? 'Chargement...' : 'Loading...');
    expect(html.replace(/<[^>]*>/g, '')).toContain('OnzScore');
    expect(html).toContain('by ZahTech');
    expect(html).toContain('/brand/eleven-ball-256.png');
  });

  it('route loading uses translated skeletons without launch branding', () => {
    const html = renderToStaticMarkup(<LocaleProvider initialLocale="fr"><Loading /></LocaleProvider>);
    expect(html).toContain('Chargement...');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('OnzScore');
    expect(html).not.toContain('ZahTech');
  });

  it('the brand credit is a safe external link with exact spelling', () => {
    const html = renderToStaticMarkup(<LocaleProvider initialLocale="fr"><ZahTechCredit /></LocaleProvider>);
    expect(html).toContain('href="https://zahtech.org"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('>by ZahTech</a>');
  });

  it('keeps native launch colors, names and real icon dimensions consistent', () => {
    const data = manifest();
    expect(data.name).toBe('OnzScore');
    expect(data.short_name).toBe('OnzScore');
    expect(data.background_color).toBe(PWA_BACKGROUND);
    expect(data.theme_color).toBe(PWA_THEME);
    expect(data.icons?.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(data.icons?.some((icon) => icon.purpose === 'maskable')).toBe(true);
    for (const icon of data.icons || []) {
      const image = readFileSync(new URL(`../../../public${icon.src.split('?')[0]}`, import.meta.url));
      expect(`${image.readUInt32BE(16)}x${image.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });
});
