import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { PredictionWorkspace } from './PredictionWorkspace';
import type { ComponentProps } from 'react';
import type { ApiFixture, Prediction } from '@/types';

vi.mock('@/components/freepick/FreePickCard', () => ({ FreePickBanner: () => null }));
vi.mock('@/components/predictions/WhyThisPick', () => ({ WhyThisPick: () => null }));

const fixture = {
  fixture: { id: 7, date: '2026-12-20T15:00:00Z', status: { short: 'NS', elapsed: null } },
  league: { id: 78, name: 'Bundesliga', season: 2026 },
  teams: { home: { id: 1, name: 'Frankfurt' }, away: { id: 2, name: 'Bremen' } },
  goals: { home: null, away: null },
} as ApiFixture;
const prediction = { home_win: .5, draw: .25, away_win: .25, prediction: 'HOME_WIN' } as Prediction;
function render(overrides: Partial<ComponentProps<typeof PredictionWorkspace>> = {}, locale: 'fr' | 'en' = 'en') {
  return renderToStaticMarkup(<LocaleProvider initialLocale={locale}><PredictionWorkspace
    fixture={fixture} fixtureId={7} prediction={null} markets={[]} h2h={[]} copied={false} tab="overview"
    onShare={() => {}} onTab={() => {}} isSelected={() => false} onSelect={() => {}} {...overrides}
  /></LocaleProvider>);
}

describe('match availability and VIP promotion', () => {
  it('does not turn missing analysis into an upgrade offer', () => {
    const html = render();
    expect(html).toContain('The model has no reading for this match.');
    expect(html).not.toContain('Go VIP');
  });
  it('offers retry for a failed request rather than claiming the model has no reading', () => {
    const html = render({ predictionFailed: true, onRetryPrediction: () => {} });
    expect(html).toContain('The analysis could not be loaded. Please try again.');
    expect(html).toContain('>Retry</button>');
    expect(html).not.toContain('The model has no reading for this match.');
    expect(html).not.toContain('Go VIP');
  });
  it('shows an upgrade only for an available analysis actually restricted by the server', () => {
    expect(render({ prediction, marketsLocked: true })).toContain('Go VIP');
    expect(render({ prediction, marketsLocked: true, viewerIsVip: true })).not.toContain('Go VIP');
    expect(render({ prediction, marketsLocked: false })).not.toContain('Go VIP');
    expect(render({ prediction, marketsLocked: true, predictionPending: true })).not.toContain('Go VIP');
    expect(render({ prediction, marketsLocked: true, predictionFailed: true })).not.toContain('Go VIP');
  });
  it('translates the request failure into French', () => {
    expect(render({ predictionFailed: true }, 'fr')).toContain('L’analyse n’a pas pu être chargée. Veuillez réessayer.');
  });
});
