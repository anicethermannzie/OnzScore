import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BallIcon, CountryFlag, FormBall, GoldButton, PitchBackground, PitchProbability, TeamCrest } from './index';

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe('BallIcon', () => {
  it('draws the brand geometry', () => {
    const out = html(<BallIcon />);
    expect(out).toContain('viewBox="0 0 32 32"');
    expect(out).toContain('r="14.6"');
    expect(out).toContain('stroke-width="1.8"');
    expect(out).toContain('d="M16 10.4 21.3 14.2 19.3 20.4H12.7L10.7 14.2Z"');
    expect(out).toContain('d="M16 10.4V2M21.3 14.2l7.5-2.6M19.3 20.4l4.6 6.6M12.7 20.4 8.1 27M10.7 14.2 3.2 11.6"');
  });

  it('is white by default and accepts size, fill and patch', () => {
    expect(html(<BallIcon />)).toContain('fill="#FFFFFF"');
    const out = html(<BallIcon size={48} fill="#000000" patch="#12C892" />);
    expect(out).toContain('width="48"');
    expect(out).toContain('height="48"');
    expect(out).toContain('fill="#000000"');
    expect(out).toContain('fill="#12C892"');
  });

  it('is hidden from assistive tech unless it has a label', () => {
    expect(html(<BallIcon />)).toContain('aria-hidden="true"');
    const labelled = html(<BallIcon label="OnzScore" />);
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="OnzScore"');
    expect(labelled).not.toContain('aria-hidden');
  });
});

describe('FormBall', () => {
  it.each([
    ['V', '#087D45', 'Victoire'],
    ['N', '#4B5563', 'Nul'],
    ['D', '#B83B3B', 'Défaite'],
  ] as const)('%s uses background %s and is announced as %s', (result, background, label) => {
    const out = html(<FormBall result={result} />);
    expect(out).toContain(`background-color:${background}`);
    expect(out).toContain('color:#FFFFFF');
    expect(out).toContain(`aria-label="${label}"`);
    expect(out).toContain(`>${result}</span>`);
  });

  it('lets the caller translate the label', () => {
    expect(html(<FormBall result="V" label="Win" />)).toContain('aria-label="Win"');
  });
});

describe('PitchBackground', () => {
  const out = html(<PitchBackground><p>contenu</p></PitchBackground>);

  it('stripes, vignette and highlight use the spec values', () => {
    expect(out).toContain('repeating-linear-gradient(90deg, var(--pitch) 0 44px, var(--pitch-2) 44px 88px)');
    expect(out).toContain('radial-gradient(130% 100% at 50% 50%, transparent 55%, rgba(0,0,0,.32))');
    expect(out).toContain('radial-gradient(90% 70% at 50% 35%, rgba(255,255,255,.10), transparent 60%)');
  });

  it('draws white markings at 38% opacity and 1.2 width, hidden from assistive tech', () => {
    expect(out).toContain('stroke="#FFFFFF"');
    expect(out).toContain('stroke-opacity="0.38"');
    expect(out).toContain('stroke-width="1.2"');
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"/);
    // outline, halfway line, centre circle, both penalty and goal areas
    expect(out).toContain('M8 262.5H332');
    expect(out).toContain('<circle cx="170" cy="262.5" r="45.75"');
    expect(out).toContain('M119.5 8V90H220.5V8');
    expect(out).toContain('M119.5 517V435H220.5V517');
  });

  it('renders its children on top', () => {
    expect(out).toContain('<p>contenu</p>');
    expect(out.indexOf('<svg')).toBeLessThan(out.indexOf('<p>contenu</p>'));
  });
});

describe('PitchProbability', () => {
  const out = html(<PitchProbability home={52} draw={24} away={24} />);

  it('describes the three outcomes for assistive tech', () => {
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="Victoire domicile 52\u00A0%, nul 24\u00A0%, victoire extérieur 24\u00A0%"');
  });

  it('fills home from the left and away from the right, in an 88 x 30 pitch', () => {
    expect(out).toContain('viewBox="0 0 88 30"');
    expect(out).toContain('rx="6"');
    expect(out).toContain('<rect x="0" y="0" width="45.76" height="30" fill="#0A4F3A"');
    expect(out).toContain('<rect x="66.88" y="0" width="21.12" height="30" fill="#12C892"');
    expect(out).toContain('fill="#EEF4F1"');
    expect(out).toContain('stroke-opacity="0.7"');
    expect(out).toContain('stroke-opacity="0.45"');
  });

  it('puts only the highest figure in bold ink', () => {
    expect(out.match(/font-bold text-ink/g)).toHaveLength(1);
    expect(out.match(/font-medium text-ink-muted/g)).toHaveLength(2);
    expect(out).toMatch(/font-bold text-ink[^>]*>52%</);
  });

  it('shows every tied maximum in bold', () => {
    const tie = html(<PitchProbability home={40} draw={40} away={20} />);
    expect(tie.match(/font-bold text-ink/g)).toHaveLength(2);
  });

  it('clamps out-of-range and non-finite values', () => {
    const odd = html(<PitchProbability home={150} draw={Number.NaN} away={-5} />);
    expect(odd).toContain('width="88"');
    expect(odd).toContain('Victoire domicile 100\u00A0%, nul 0\u00A0%, victoire extérieur 0\u00A0%');
  });

  it('keeps a unique clip id per instance', () => {
    const both = html(<><PitchProbability home={1} draw={1} away={1} /><PitchProbability home={1} draw={1} away={1} /></>);
    const ids = Array.from(both.matchAll(/<clipPath id="([^"]+)"/g), (m) => m[1]);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('TeamCrest', () => {
  it('shows the provided logo', () => {
    const out = html(<TeamCrest src="https://media.api-sports.io/football/teams/33.png" name="Manchester United" size={40} />);
    expect(out).toContain('<img');
    expect(out).toContain('alt="Manchester United"');
    expect(out).toContain('width="40"');
    expect(out).not.toContain('drop-shadow');
  });

  it('lifts the crest on a pitch', () => {
    expect(html(<TeamCrest src="https://x/y.png" name="A" onPitch />)).toContain('drop-shadow(0 6px 8px rgba(0,0,0,.35))');
  });

  it.each([undefined, null, ''])('falls back to the neutral shield when the logo is %j', (src) => {
    const out = html(<TeamCrest src={src} name="Lens" />);
    expect(out).not.toContain('<img');
    expect(out).toContain('d="M4 3h24v13c0 7-5 11-12 14C9 27 4 23 4 16z"');
    expect(out).toContain('aria-label="Lens"');
  });
});

describe('CountryFlag', () => {
  it('is a round flag with a thin ink rim, 20 px by default', () => {
    const out = html(<CountryFlag src="https://media.api-sports.io/flags/fr.svg" name="France" />);
    expect(out).toContain('alt="France"');
    expect(out).toContain('rounded-full');
    expect(out).toContain('ring-ink/25');
    expect(out).toContain('width:20px');
  });

  it('falls back to a neutral disc that keeps the country name', () => {
    const out = html(<CountryFlag name="France" size={22} />);
    expect(out).not.toContain('<img');
    expect(out).toContain('aria-label="France"');
    expect(out).toContain('width:22px');
  });
});

describe('GoldButton', () => {
  it('is a real 52 px button of type button with the VIP gold treatment', () => {
    const out = html(<GoldButton>Passer VIP</GoldButton>);
    expect(out).toMatch(/^<button[^>]*type="button"/);
    expect(out).toContain('h-[52px]');
    expect(out).toContain('rounded-btn');
    expect(out).toContain('text-[#271A04]');
    expect(out).toContain('font-bold');
    expect(out).toContain('linear-gradient(180deg,#E6C46A,#C08F27)');
    expect(out).toContain('inset 0 1px 0 rgba(255,255,255,.5), 0 10px 22px -14px rgba(133,96,28,.9)');
    expect(out).toContain('motion-reduce:transition-none');
    expect(out).toContain('>Passer VIP<');
  });

  it('can be a submit button and can be disabled', () => {
    const out = html(<GoldButton type="submit" disabled>Go</GoldButton>);
    expect(out).toContain('type="submit"');
    expect(out).toContain('disabled=""');
  });

  it('renders a real link when given an href', () => {
    const out = html(<GoldButton href="/vip">Voir le VIP</GoldButton>);
    expect(out).toMatch(/^<a[^>]*href="\/vip"/);
    expect(out).not.toContain('<button');
  });
});
