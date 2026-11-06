import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import raw from './__fixtures__/day.json';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { BottomBar } from './BottomBar';
import { DayTabs } from './DayTabs';
import { EmptyDay, EmptyFilter, HeroSkeleton, ListSkeleton, LoadError } from './HomeStates';
import { HomeFilters } from './HomeFilters';
import { HomeHeader } from './HomeHeader';
import { MatchHero } from './MatchHero';
import { MatchList, MatchRow } from './MatchList';
import { buildDayTabs, groupByCompetition, pickHero } from './homeModel';
import type { ApiFixture, FreePickResponse, Prediction } from '@/types';

const DAY = '2026-11-06';
const data = JSON.parse(JSON.stringify(raw).replaceAll('{{DATE}}', DAY)) as {
  fixtures: ApiFixture[]; predictions: Prediction[]; freePick: FreePickResponse;
};
const predictions = new Map(data.predictions.map((p) => [p.fixture_id, p]));
const anchorTags = (html: string) => html.match(/<a [^>]*>/g) ?? [];
const fixture = (id: number) => data.fixtures.find((f) => f.fixture.id === id)!;

const fr = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="fr">{node}</LocaleProvider>);
const en = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="en">{node}</LocaleProvider>);

describe('HomeHeader', () => {
  it('shows a 44px "Se connecter" link to /login when signed out', () => {
    const out = fr(<HomeHeader />);
    expect(out).toContain('h-[60px]');
    const login = anchorTags(out).find((a) => a.includes('href="/login"'));
    expect(login).toContain('min-h-11');
    expect(login).toContain('text-pitch');
    expect(login).toContain('font-bold');
    expect(out).toContain('>Se connecter</a>');
    expect(out).not.toContain('/profile');
  });
  it('shows the avatar linking to the profile when signed in', () => {
    const out = fr(<HomeHeader username="demo" />);
    const profile = anchorTags(out).find((a) => a.includes('href="/profile"'));
    expect(profile).toContain('aria-label="Ouvrir votre profil"');
    expect(profile).toContain('h-11 w-11');
    expect(out).toContain('>D</span>');
    expect(out).not.toContain('/login');
  });
  it('links the logo home and uses the light logo variant', () => {
    const out = fr(<HomeHeader />);
    const logo = anchorTags(out).find((a) => a.includes('href="/"'));
    expect(logo).toContain('aria-label="OnzScore"');
    expect(out).toContain('onzscore-logo.png');
    expect(out).not.toContain('wordmark-dark');
  });
});

describe('DayTabs', () => {
  const tabs = buildDayTabs(new Date(`${DAY}T12:00:00`));
  it('reads Hier / Aujourd’hui / Demain / the weekday in French', () => {
    const out = fr(<DayTabs tabs={tabs} selected={0} onSelect={() => {}} />);
    for (const label of ['>Hier<', '>Aujourd’hui<', '>Demain<', '>Dimanche<']) expect(out).toContain(label);
  });
  it('reads Yesterday / Today / Tomorrow / the weekday in English', () => {
    const out = en(<DayTabs tabs={tabs} selected={0} onSelect={() => {}} />);
    for (const label of ['>Yesterday<', '>Today<', '>Tomorrow<', '>Sunday<']) expect(out).toContain(label);
  });
  it('marks only the selected tab: pitch, bold, 3px mint underline, 44px high', () => {
    const out = fr(<DayTabs tabs={tabs} selected={1} onSelect={() => {}} />);
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(out.match(/h-\[3px\][^>]*bg-mint/g)).toHaveLength(1);
    expect(out.match(/h-11/g)).toHaveLength(4);
    expect(out).toContain('border-b border-chalk');
  });
});

describe('MatchHero', () => {
  const hero = pickHero(data.fixtures, predictions, data.freePick)!;
  const out = fr(<MatchHero href="/predictions/1001" hero={hero} />);

  it('is a single link to the match page, with the label above', () => {
    expect(out).toContain('Le match à suivre');
    expect(anchorTags(out)).toHaveLength(1);
    expect(anchorTags(out)[0]).toContain('href="/predictions/1001"');
  });
  it('draws a 178px pitch with both crests and the time in a 72px disc', () => {
    expect(out).toContain('h-[178px]');
    expect(out).toContain('rounded-hero');
    expect(out).toContain('shadow-hero');
    expect(out.match(/width="54"/g)).toHaveLength(2);
    expect(out).toContain('drop-shadow(0 6px 8px rgba(0,0,0,.35))');
    expect(out).toContain('h-[72px] w-[72px]');
    expect(out).toContain('border-white/40');
    expect(out).toContain('>20:45<');
    expect(out).toContain('ce soir');
  });
  it('shows teams, then competition and country', () => {
    expect(out).toContain('>Manchester City<');
    expect(out).toContain('>Arsenal<');
    // competition in ink, country in secondary text, two separate texts (no dot), country in French
    expect(out).toContain('<span class="min-w-0 truncate text-ink">Premier League</span>');
    expect(out).toContain('<span class="shrink-0 text-ink-muted">Angleterre</span>');
    expect(out).not.toContain('·');
  });
  it('shows the highest probability big in pitch, the others smaller in secondary text, with labels', () => {
    expect(out).toMatch(/text-\[34px\]">52</);
    // French: a non-breaking space before the % sign
    expect(out).toContain('text-[18px]">\u00A0%</');
    expect(out.match(/text-\[20px\] font-medium[^>]*text-ink-muted">24\u00A0%/g)).toHaveLength(2);
    expect(out).toContain('>Nul<');
  });
  it('shows no analysis sentence unless the data carries one', () => {
    expect(out).not.toContain('leading-snug');
    expect(fr(<MatchHero href="/predictions/1001" hero={hero} analysis="Une phrase venue des données." />)).toContain('Une phrase venue des données.');
  });
  it('has no figures when the model has no prediction', () => {
    const bare = fr(<MatchHero href="/predictions/1001" hero={{ fixture: fixture(1005), prediction: null }} />);
    expect(bare).not.toContain('text-[34px]');
    expect(bare).toContain('>Girona<');
  });
  it('says live for a match in progress and gives the date for another day', () => {
    expect(fr(<MatchHero href="/predictions/1001" hero={{ fixture: fixture(1003), prediction: null }} />)).toContain('En direct');
    const other = { ...fixture(1001), fixture: { ...fixture(1001).fixture, date: '2031-03-14T20:45:00' } };
    expect(fr(<MatchHero href="/predictions/1001" hero={{ fixture: other, prediction: null }} />)).toMatch(/14 mars/);
  });
});

describe('English interface', () => {
  const hero = pickHero(data.fixtures, predictions, data.freePick)!;
  it('has no space before % and keeps the English country name', () => {
    const out = en(<MatchHero href="/predictions/1001" hero={hero} />);
    expect(out).toContain('text-[18px]">%</');
    expect(out).toContain('24%');
    expect(out).not.toContain('\u00A0');
    expect(out).toContain('<span class="shrink-0 text-ink-muted">England</span>');
  });
  it('shows countries in English in the list', () => {
    const out = en(<MatchList groups={groupByCompetition(data.fixtures)} predictions={predictions} hrefFor={(id) => `/predictions/${id}`} />);
    expect(out).toContain('>Spain<');
    expect(out).toContain('Home win 48 %');
  });
});

describe('HomeFilters', () => {
  it('has the four filters, VIP in gold text with a trophy', () => {
    const out = fr(<HomeFilters value="all" onChange={() => {}} />);
    for (const label of ['Tous', 'En direct', 'Favoris', 'VIP']) expect(out).toContain(label);
    expect(out.match(/<svg/g)).toHaveLength(1);
    expect(out.match(/text-gold-text/g)).toHaveLength(1);
    expect(out.match(/h-11/g)).toHaveLength(4);
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
  it('keeps gold out of every other chip', () => {
    const out = fr(<HomeFilters value="live" onChange={() => {}} />);
    const chips = out.split('<button').slice(1);
    expect(chips.filter((c) => /gold/.test(c))).toHaveLength(1);
    expect(chips[1]).toContain('bg-pitch');
  });
});

describe('MatchRow and MatchList', () => {
  const row = (id: number) => fr(<ul><MatchRow fixture={fixture(id)} prediction={predictions.get(id)} href={`/predictions/${id}`} /></ul>);

  it('makes the whole row one link, at least 72px, labelled with teams and time', () => {
    const out = row(1001);
    expect(out.match(/<a /g)).toHaveLength(1);
    expect(anchorTags(out)[0]).toContain('href="/predictions/1001"');
    expect(anchorTags(out)[0]).toContain('aria-label="Manchester City contre Arsenal, 20:45"');
    expect(out).toContain('min-h-[72px]');
  });
  it('shows time (46px, bold, tabular), both teams with 20px crests, and the mini pitch', () => {
    const out = row(1001);
    expect(out).toContain('w-[46px]');
    expect(out).toContain('tabular-nums');
    expect(out.match(/width="20"/g)).toHaveLength(2);
    expect(out).toContain('truncate');
    expect(out).toContain('role="img"');
    expect(out).toContain('Victoire domicile 52\u00A0%, nul 24\u00A0%, victoire extérieur 24\u00A0%');
    // the figures under the mini pitch carry no % sign (it stays in the spoken label)
    expect(out).toMatch(/font-bold text-ink[^>]*>52</);
    expect(out).not.toMatch(/>\d+\u00A0?%</);
  });
  it('omits the mini pitch without a prediction', () => {
    expect(row(1005)).not.toContain('viewBox="0 0 88 30"');
  });
  it('shows the minute and the score of a live match', () => {
    const out = row(1003);
    expect(out).toContain('63′');
    expect(out).toMatch(/tabular-nums text-ink">1</);
  });
  it('separates rows with a chalk line and uses no card', () => {
    const out = fr(<MatchList groups={groupByCompetition(data.fixtures)} predictions={predictions} hrefFor={(id) => `/predictions/${id}`} />);
    expect(out).toContain('border-b border-chalk');
    expect(out).not.toMatch(/rounded-(lg|xl|block)|shadow|bg-card/);
  });
  it('heads each competition with a 22px flag, a bold name and the country', () => {
    const out = fr(<MatchList groups={groupByCompetition(data.fixtures)} predictions={predictions} hrefFor={(id) => `/predictions/${id}`} />);
    expect(out.match(/<h2/g)).toHaveLength(4);
    expect(out).toContain('width:22px');
    expect(out).toContain('text-[16px] font-bold');
    expect(out).toContain('>Espagne<');
    expect(out).toContain('>Angleterre<');
    expect(out).not.toContain('>Spain<');
  });
});

describe('BottomBar', () => {
  it('has four 56px destinations and marks the active one', () => {
    const out = fr(<BottomBar active="matches" />);
    expect(out).toContain('aria-label="Navigation principale"');
    for (const [href, label] of [['/', 'Matchs'], ['/analyses', 'Analyses'], ['/vip', 'VIP'], ['/profile', 'Profil']]) {
      const tag = anchorTags(out).find((a) => a.includes(`href="${href}"`));
      expect(tag, href).toBeDefined();
      expect(out).toContain(`${label}</a>`);
    }
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toContain('h-14');
    expect(out).toContain('text-[12px]');
    expect(out.match(/font-bold text-pitch/g)).toHaveLength(1);
    expect(out.match(/font-medium text-ink-muted/g)).toHaveLength(3);
  });
});

describe('states', () => {
  it('loading skeletons have the shape of the hero and of the rows, and no spinner', () => {
    expect(fr(<HeroSkeleton />)).toContain('h-[178px]');
    const list = fr(<ListSkeleton groups={2} rows={3} />);
    expect(list.match(/min-h-\[72px\]/g)).toHaveLength(6);
    expect(list).not.toMatch(/spin|loader/i);
    expect(list).toContain('aria-hidden="true"');
  });
  it('empty day says it and offers tomorrow', () => {
    const out = fr(<EmptyDay onSeeTomorrow={() => {}} />);
    expect(out).toContain('Aucun match ce jour-là.');
    expect(out).toMatch(/<button[^>]*>Voir demain<\/button>/);
    expect(fr(<EmptyDay />)).not.toContain('<button');
  });
  it('empty filter offers to show everything', () => {
    expect(fr(<EmptyFilter onShowAll={() => {}} />)).toContain('Tout afficher');
  });
  it('error says it and offers a retry', () => {
    const out = fr(<LoadError onRetry={() => {}} />);
    expect(out).toContain('Impossible de charger les matchs.');
    expect(out).toMatch(/<button[^>]*>Réessayer<\/button>/);
    expect(out).toContain('role="alert"');
  });
  it('every button is at least 44px high', () => {
    for (const html of [fr(<EmptyDay onSeeTomorrow={() => {}} />), fr(<EmptyFilter onShowAll={() => {}} />), fr(<LoadError onRetry={() => {}} />)]) {
      expect(html).toContain('h-11');
    }
  });
});

describe('rules for this screen (source scan)', () => {
  const dirs = [__dirname, join(__dirname, '..', 'analyses-screen')];
  const sources = dirs.flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
      .map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const));
  // The legal line states that OnzScore is not a betting service: the rule bans betting vocabulary
  // in the interface, not in the legal notice.
  const LEGAL_NOTICE = 'HomeLegal.tsx';

  it('has no upper-case labels', () => {
    for (const [file, text] of sources) expect(text, file).not.toMatch(/\buppercase\b|tracking-label|font-mono/);
  });
  it('writes no dark or off-palette colour: only tokens and white', () => {
    for (const [file, text] of sources) {
      expect(text, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(text, file).not.toMatch(/\b(bg|text|border)-(black|slate|gray|zinc|neutral|stone)\b/);
    }
  });
  it('uses no betting vocabulary in the interface', () => {
    for (const [file, text] of sources.filter(([f]) => f !== LEGAL_NOTICE)) {
      expect(text, file).not.toMatch(/\b(pari|paris|cote|cotes|mise|bet|bets|betting|stake|odds)\b/i);
    }
  });
  it('keeps gold for VIP only', () => {
    const vipOnly = ['HomeFilters.tsx', 'TrialLine.tsx', 'CouponRows.tsx'];
    for (const [file, text] of sources) {
      if (/gold/.test(text)) expect(vipOnly, file).toContain(file);
    }
  });
});
