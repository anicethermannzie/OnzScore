import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { WhyThisPick } from './WhyThisPick';
import { AlgorithmBreakdown } from './AlgorithmBreakdown';
import { TooltipProvider } from '@/components/ui/tooltip';
import { recentForm } from '@/lib/whyThisPick';
import type { Prediction } from '@/types';

const prediction: Prediction = {
  fixture_id: 1, home_team: 'Gibraltar', away_team: 'Malta', home_team_id: 1, away_team_id: 2,
  league_id: 5, season: 2026, home_win: .27, draw: .3, away_win: .43,
  prediction: 'AWAY_WIN', confidence: 'medium', cached: false, generated_at: '',
  factors: {
    home_form_score: 2 / 9, away_form_score: 7 / 9,
    home_h2h_score: .5, away_h2h_score: .5, home_expected_goals: .9, away_expected_goals: 1.3,
    home_home_win_rate: 0, away_away_win_rate: 1,
    evidence: { home: { form: 'DDL', venue: { wins: 0, played: 2 } }, away: { form: 'WDW', venue: { wins: 1, played: 1 } } },
  },
};

function render(value = prediction, locale: 'en' | 'fr' = 'en') {
  return renderToStaticMarkup(<LocaleProvider initialLocale={locale}>
    <WhyThisPick prediction={value} home={value.home_team} away={value.away_team} h2h={[]} competition="UEFA Nations League" />
  </LocaleProvider>);
}

describe('prediction explanation samples', () => {
  it('shows expected goals as goals and never invents a bookmaker consensus', () => {
    const renderModel = (value: Prediction) => renderToStaticMarkup(<LocaleProvider initialLocale="en"><TooltipProvider><AlgorithmBreakdown prediction={value} /></TooltipProvider></LocaleProvider>);
    const html = renderModel(prediction);
    expect(html).toContain('1.3');
    expect(html).not.toContain('130%');
    expect(html).not.toContain('Bookmaker Consensus');
    const value = structuredClone(prediction);
    value.factors!.home_odds_probability = .6;
    value.factors!.away_odds_probability = .2;
    expect(renderModel(value)).toContain('Bookmaker Consensus');
    expect(renderModel(value)).toContain('60%');
    value.factors!.evidence = null;
    expect(renderModel(value)).toContain('Historical sample unavailable for this saved prediction.');
  });
  it('describes the same three results as the form row, without inventing five games', () => {
    expect(recentForm('WDW')).toEqual({ results: ['V', 'N', 'V'], points: 7, played: 3, max: 9 });
    const html = render();
    expect(html).toContain('Malta 7/9 points from 3 matches');
    expect(html).toContain('Gibraltar 2/9 points from 3 matches');
    expect(html).not.toContain('12/15');
    expect(html).toContain('UEFA Nations League (2026)');
    expect(html).toContain('Gibraltar won 0/2 matches (0%)');
  });

  it('translates the actual counts into French', () => {
    expect(render(prediction, 'fr')).toContain('Malta, 7/9 points en 3 matchs');
  });

  it('distinguishes a genuine zero at home from the overall five-game form', () => {
    const value = structuredClone(prediction);
    value.home_team = 'Greece';
    value.factors!.evidence!.home = { form: 'WWDDL', venue: { wins: 0, played: 3 } };
    const html = render(value);
    expect(html).toContain('Greece 8/15 points from 5 matches');
    expect(html).toContain('Greece won 0/3 matches (0%)');
    expect(html).toContain('only count games at that venue');
  });

  it('does not infer facts from neutral scores or legacy/frozen predictions without evidence', () => {
    const value = structuredClone(prediction);
    value.factors!.evidence = null;
    const html = render(value);
    expect(html).not.toContain('Recent form:');
    expect(html).not.toContain('Home record:');
    expect(html).not.toContain('Away record:');
    expect(html).toContain('Goals expected:');
    value.factors!.evidence = { home: { form: '', venue: null }, away: { form: '', venue: null } };
    expect(render(value)).not.toContain('(0%)');
  });

  it('uses only known results and the last five available games', () => {
    expect(recentForm('L-WXwddl')).toEqual({ results: ['V', 'V', 'N', 'N', 'D'], points: 8, played: 5, max: 15 });
    expect(recentForm('XXX').played).toBe(0);
  });
});
