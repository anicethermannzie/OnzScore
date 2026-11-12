import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { HomeSwitch } from './HomeSwitch';
vi.mock('next/font/google', () => ({ Manrope: () => ({ variable: 'test-manrope' }) }));

// useAuth reads the router; a static render has none.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const render = (visitorHint: boolean) =>
  renderToStaticMarkup(<LocaleProvider initialLocale="fr"><HomeSwitch visitorHint={visitorHint} /></LocaleProvider>);

describe('front door', () => {
  it('serves the public page to a visitor on the very first paint', () => {
    const html = render(true);
    expect(html.replace(/<[^>]*>/g, '')).toContain('OnzScore calcule la probabilité de chaque match de football');
    expect(html).toContain('href="/matches"'); // the way to the list stays one tap away
  });

  it('serves the shape of the match list, not the public page, to a member', () => {
    const html = render(false);
    expect(html.replace(/<[^>]*>/g, '')).not.toContain('OnzScore calcule la probabilité');
  });
});
