import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import raw from './__fixtures__/day.json';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { ProbabilityBar } from '@/components/brand';
import { ProbabilityToggle } from './HomeControls';
import { MatchHero } from './MatchHero';
import { MatchList, MatchRow } from './MatchList';
import { groupByCompetition, marketPills, pickHero, searchFixtures, STRONG_GOAL_FIGURE } from './homeModel';
import type { ApiFixture, FreePickResponse, Prediction } from '@/types';

const DAY = '2026-11-06';
const data = JSON.parse(JSON.stringify(raw).replaceAll('{{DATE}}', DAY)) as {
  fixtures: ApiFixture[]; predictions: Prediction[]; freePick: FreePickResponse;
};
const predictions = new Map(data.predictions.map((p) => [p.fixture_id, p]));
const fixture = (id: number) => data.fixtures.find((f) => f.fixture.id === id)!;
const withGoals = (p: Prediction, under: number, over: number, btts: number): Prediction =>
  ({ ...p, goals: { under_2_5: under, over_2_5: over, btts_yes: btts } });

const fr = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="fr">{node}</LocaleProvider>);
const en = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="en">{node}</LocaleProvider>);
const NBSP = ' ';

describe('marketPills', () => {
  const base = predictions.get(1001)!;

  it('gives the six figures in order, as whole percent', () => {
    const pills = marketPills(withGoals(base, 0.46, 0.54, 0.51), true);
    expect(pills.map((p) => p.key)).toEqual(['home', 'draw', 'away', 'under', 'over', 'btts']);
    expect(pills.slice(3).map((p) => p.value)).toEqual([46, 54, 51]);
    expect(pills.every((p) => !p.locked)).toBe(true);
  });

  it('highlights the most likely result, and a goal figure only from the threshold', () => {
    const pills = marketPills(withGoals(base, 0.41, 0.59, 0.54), true);
    const strong = pills.filter((p) => p.strong).map((p) => p.key);
    expect(strong).toHaveLength(2);
    expect(strong[1]).toBe('over');
    expect(STRONG_GOAL_FIGURE).toBe(55);
    expect(pills.slice(0, 3).filter((p) => p.strong)).toHaveLength(1);
  });

  it('locks the goal figures for a free member, and never invents a value', () => {
    const pills = marketPills(base, false);
    expect(pills.slice(0, 3).every((p) => !p.locked && p.value !== null)).toBe(true);
    expect(pills.slice(3).every((p) => p.locked && p.value === null && !p.strong)).toBe(true);
  });

  it('shows a dash, not a padlock, to a VIP member whose prediction has no goal figures', () => {
    const pills = marketPills(base, true);
    expect(pills.slice(3).every((p) => !p.locked && p.value === null)).toBe(true);
  });
});

describe('searchFixtures', () => {
  it('matches a team or a competition, ignoring case and accents', () => {
    expect(searchFixtures(data.fixtures, '  ARSENAL ').map((f) => f.fixture.id)).toContain(1001);
    expect(searchFixtures(data.fixtures, 'premier').length).toBeGreaterThan(0);
    expect(searchFixtures(data.fixtures, 'zzz')).toHaveLength(0);
    expect(searchFixtures(data.fixtures, '')).toHaveLength(data.fixtures.length);
  });
});

describe('ProbabilityBar', () => {
  it('writes each percentage in its zone and is announced as one image', () => {
    const out = fr(<ProbabilityBar home={52} draw={25} away={23} label="Domicile 52 %, nul 25 %, extérieur 23 %" />);
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="Domicile 52 %, nul 25 %, extérieur 23 %"');
    for (const figure of [`52${NBSP}%`, `25${NBSP}%`, `23${NBSP}%`]) expect(out).toContain(figure);
    expect(out).toContain('bg-pitch');
    expect(out).toContain('bg-mint text-ink'); // mint is a fill: its text is ink, never white
    expect(out).toContain('flex-grow:52');
  });
});

describe('MatchRow', () => {
  const vipPrediction = withGoals(predictions.get(1001)!, 0.46, 0.54, 0.51);

  it('links the whole row to the match and shows the kick-off time', () => {
    const out = fr(<MatchRow fixture={fixture(1001)} prediction={vipPrediction} href="/predictions/1001" vip />);
    expect((out.match(/<a [^>]*>/g) ?? []).every(link => link.includes('href="/predictions/1001"'))).toBe(true);
    expect(out).toContain('href="/predictions/1001"');
    expect(out).toContain('Manchester City');
    expect(out).toContain('>20:45<');
    expect(out).toContain('after:absolute');
  });

  it('shows six figures in percent for a VIP member, with French labels', () => {
    const out = fr(<MatchRow fixture={fixture(1001)} prediction={vipPrediction} href="/predictions/1001" vip />);
    for (const label of ['>1<', '>N<', '>2<', '>−2,5<', '>+2,5<', '>BTTS<']) expect(out).toContain(label);
    expect(out).toContain('Plus de 2,5 buts');
    expect(out).not.toContain('lucide-lock');
    expect(out).not.toMatch(/\d\.\d\d/); // a probability, never a decimal price
  });

  it('gives a free member one gold padlock link to the plans for the goal figures', () => {
    const out = fr(<MatchRow fixture={fixture(1001)} prediction={predictions.get(1001)} href="/predictions/1001" />);
    const links = (out.match(/<a [^>]*>/g) ?? []).filter(link => link.includes('href="/vip"'));
    expect(links).toHaveLength(1);
    expect(links[0]).toContain('aria-label="Les chiffres de buts sont réservés aux membres VIP. Voir les formules."');
    expect(out.match(/lucide-lock/g)).toHaveLength(3);
    expect(out).toContain('text-gold-text');
  });

  it('hides the bar and the figures when probabilities are switched off', () => {
    const out = fr(<MatchRow fixture={fixture(1001)} prediction={vipPrediction} href="/predictions/1001" vip showProbabilities={false} />);
    expect(out).not.toContain('role="img"');
    expect(out).not.toContain('BTTS');
    expect(out).toContain('Manchester City');
  });

  it('shows the minute and the score for a match in progress', () => {
    const out = fr(<MatchRow fixture={fixture(1003)} href="/predictions/1003" />);
    expect(out).toContain('bg-down');
    expect(out).toContain('En direct');
    expect(out).toMatch(/\d – \d/);
  });

  it('uses X and a decimal point in English, with no space before %', () => {
    const out = en(<MatchRow fixture={fixture(1001)} prediction={vipPrediction} href="/predictions/1001" vip />);
    expect(out).toContain('>X<');
    expect(out).toContain('>+2.5<');
    expect(out).toContain('>52%<');
  });
});

describe('MatchList', () => {
  const out = fr(<MatchList groups={groupByCompetition(data.fixtures)} predictions={predictions} hrefFor={(id) => `/predictions/${id}`} />);
  it('draws one white block per competition, whose header opens the competition', () => {
    const groups = groupByCompetition(data.fixtures);
    expect(out.match(/<section /g)).toHaveLength(groups.length);
    expect(out).toContain('rounded-card border border-chalk bg-surface');
    expect(out).toContain(`href="/leagues/${groups[0].leagueId}"`);
    expect(out).toContain('Angleterre');
  });
});

describe('MatchHero', () => {
  const hero = pickHero(data.fixtures, predictions, data.freePick)!;
  it('is one link on a 112px pitch with the time and the most likely result', () => {
    const out = fr(<MatchHero href="/predictions/1001" hero={hero} />);
    expect(out.match(/<a /g)).toHaveLength(1);
    expect(out).toContain('h-[112px]');
    expect(out).toContain('Le match à suivre');
    expect(out).toContain('>20:45<');
    expect(out).toContain(`52${NBSP}%`);
  });
  it('shows no figure when the model has no prediction', () => {
    const out = fr(<MatchHero href="/predictions/1005" hero={{ fixture: fixture(1005), prediction: null }} />);
    expect(out).not.toContain(`${NBSP}%`);
  });
});

describe('ProbabilityToggle', () => {
  it('is a labelled switch', () => {
    const out = fr(<ProbabilityToggle checked onChange={() => {}} />);
    expect(out).toContain('role="switch"');
    expect(out).toContain('aria-checked="true"');
    expect(out).toContain('Afficher les probabilités');
  });
});
