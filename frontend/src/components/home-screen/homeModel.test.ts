import { describe, expect, it } from 'vitest';
import raw from './__fixtures__/day.json';
import {
  buildDayTabs, filterFixtures, fixturesFromResponse, groupByCompetition, kickoffCaption,
  percentagesOf, pickHero, predictionsFromResponse,
} from './homeModel';
import type { ApiFixture, FreePickResponse, Prediction } from '@/types';

const DAY = '2026-11-06';
const load = (date = DAY) => JSON.parse(JSON.stringify(raw).replaceAll('{{DATE}}', date)) as {
  fixtures: ApiFixture[]; predictions: Prediction[]; freePick: FreePickResponse;
};
const mapOf = (list: Prediction[]) => new Map(list.map((p) => [p.fixture_id, p]));
const noon = (date = DAY) => new Date(`${date}T12:00:00`);

describe('buildDayTabs', () => {
  it('is yesterday, today, tomorrow and the day after, as yyyy-MM-dd', () => {
    const tabs = buildDayTabs(noon());
    expect(tabs.map((t) => t.offset)).toEqual([-1, 0, 1, 2, 3, 4, 5, 6]);
    expect(tabs.map((t) => t.date)).toEqual(['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12']);
  });
  it('crosses month and year ends', () => {
    expect(buildDayTabs(new Date('2026-12-31T12:00:00')).map((t) => t.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06']);
  });
});

describe('percentagesOf', () => {
  it('turns fractions into whole percent', () => {
    const [p] = load().predictions;
    expect(percentagesOf(p)).toEqual({ home: 52, draw: 24, away: 24 });
  });
});

describe('pickHero', () => {
  it("uses today's free pick when it is in the list, with its prediction", () => {
    const { fixtures, predictions, freePick } = load();
    const hero = pickHero(fixtures, mapOf(predictions), freePick);
    expect(hero?.fixture.fixture.id).toBe(1001);
    expect(hero?.prediction?.home_win).toBe(0.52);
  });

  it('falls back to the free pick prediction when the day map has none for it', () => {
    const { fixtures, freePick } = load();
    expect(pickHero(fixtures, new Map(), freePick)?.prediction?.fixture_id).toBe(1001);
  });

  it('without a free pick, takes the highest probability among the leading leagues, not finished', () => {
    const { fixtures, predictions } = load();
    // 1002 (Liverpool, 61%) is the highest of the day.
    expect(pickHero(fixtures, mapOf(predictions), null)?.fixture.fixture.id).toBe(1002);
  });

  it('ignores finished matches and leagues outside the leading tiers', () => {
    const { fixtures, predictions } = load();
    fixtures.find((f) => f.fixture.id === 1002)!.fixture.status.short = 'FT';
    // 1006 (PSG, 58%) is next. Eredivisie (tier 3) must never win even with a higher number.
    predictions.find((p) => p.fixture_id === 1007)!.home_win = 0.9;
    expect(pickHero(fixtures, mapOf(predictions), null)?.fixture.fixture.id).toBe(1006);
  });

  it('a free pick that is not in the list is skipped, not forced', () => {
    const { fixtures, predictions, freePick } = load();
    freePick.pick!.fixture_id = 999999;
    expect(pickHero(fixtures, mapOf(predictions), freePick)?.fixture.fixture.id).toBe(1002);
  });

  it('is null when there are no predictions and no free pick (another day)', () => {
    expect(pickHero(load().fixtures, new Map(), null)).toBeNull();
    expect(pickHero([], new Map(), null)).toBeNull();
  });
});

describe('filterFixtures', () => {
  const { fixtures, predictions } = load();
  const map = mapOf(predictions);
  const none = new Set<number>();

  it('all keeps everything', () => expect(filterFixtures(fixtures, 'all', map, none)).toHaveLength(7));
  it('live keeps matches in progress', () =>
    expect(filterFixtures(fixtures, 'live', map, none).map((f) => f.fixture.id)).toEqual([1003]));
  it('favorites keeps the starred leagues', () =>
    expect(filterFixtures(fixtures, 'favorites', map, new Set([140])).map((f) => f.fixture.id)).toEqual([1004, 1005]));
  it('favorites is empty with no star', () => expect(filterFixtures(fixtures, 'favorites', map, none)).toEqual([]));
  it('vip keeps the analysed matches', () =>
    expect(filterFixtures(fixtures, 'vip', map, none).map((f) => f.fixture.id)).toEqual([1001, 1002, 1003, 1004, 1006, 1007]));
});

describe('groupByCompetition', () => {
  const { fixtures } = load();

  it('orders by the existing tiers (popular, then Europe), kick-off order inside', () => {
    const groups = groupByCompetition(fixtures);
    expect(groups.map((g) => g.name)).toEqual(['Premier League', 'La Liga', 'Ligue 1', 'Eredivisie']);
    // La Liga, Ligue 1 and Premier League are all popular; a live group leads its tier, then alphabetical.
    const pl = groups.find((g) => g.name === 'Premier League')!;
    expect(pl.fixtures.map((f) => f.fixture.id)).toEqual([1003, 1002, 1001]);
    expect(pl.hasLive).toBe(true);
  });

  it('puts a starred league first', () => {
    expect(groupByCompetition(fixtures, [88])[0].name).toBe('Eredivisie');
  });

  it('carries country and flag', () => {
    const g = groupByCompetition(fixtures).find((x) => x.leagueId === 61)!;
    expect(g.country).toBe('France');
    expect(g.flag).toBe('https://media.api-sports.io/flags/fr.svg');
  });

  it('is empty for no fixtures', () => expect(groupByCompetition([])).toEqual([]));
});

describe('kickoffCaption', () => {
  const { fixtures } = load();
  const f = (id: number) => fixtures.find((x) => x.fixture.id === id)!;

  it('says tonight for an evening kick-off today and today for an earlier one', () => {
    expect(kickoffCaption(f(1001), noon())).toEqual({ kind: 'tonight' });
    expect(kickoffCaption(f(1002), noon())).toEqual({ kind: 'tonight' });
    expect(kickoffCaption(f(1005), noon())).toEqual({ kind: 'tonight' });
    const early = { ...f(1005), fixture: { ...f(1005).fixture, date: `${DAY}T12:30:00` } };
    expect(kickoffCaption(early, noon())).toEqual({ kind: 'today' });
  });
  it('says live and finished by status', () => {
    expect(kickoffCaption(f(1003), noon())).toEqual({ kind: 'live' });
    const done = { ...f(1001), fixture: { ...f(1001).fixture, status: { short: 'FT', long: 'FT', elapsed: 90 } } };
    expect(kickoffCaption(done, noon())).toEqual({ kind: 'finished' });
  });
  it('gives the date when it is not today', () => {
    const c = kickoffCaption(f(1001), noon('2026-11-05'));
    expect(c.kind).toBe('date');
  });
});

describe('response helpers', () => {
  it('reads both fixture shapes and tolerates garbage', () => {
    const [a, b] = load().fixtures;
    expect(fixturesFromResponse({ response: [a] })).toEqual([a]);
    expect(fixturesFromResponse({ club: [a], international: [b] })).toEqual([a, b]);
    expect(fixturesFromResponse(null)).toEqual([]);
    expect(fixturesFromResponse({ response: 'x', club: 3 })).toEqual([]);
  });
  it('reads both prediction shapes and tolerates garbage', () => {
    const [p] = load().predictions;
    expect(predictionsFromResponse([p])).toEqual([p]);
    expect(predictionsFromResponse({ data: [p] })).toEqual([p]);
    expect(predictionsFromResponse(undefined)).toEqual([]);
  });
});
