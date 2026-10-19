import { describe, expect, it } from 'vitest';
import { translateSelectionFor as tr } from './selections';

describe('translateSelectionFor (fr)', () => {
  it.each([
    ['Arsenal to Win', 'Victoire Arsenal'],
    ['Arsenal vs Chelsea - Draw', 'Arsenal vs Chelsea - Match nul'],
    ['Over 2.5 Goals', 'Plus de 2.5 buts'],
    ['Under 9.5 Corners', 'Moins de 9.5 corners'],
    ['Both Teams to Score - Yes', 'Les deux équipes marquent - Oui'],
    ['Real Madrid or Draw (1X)', 'Real Madrid ou nul (1X)'],
    ['Draw or Inter (X2)', 'Nul ou Inter (X2)'],
    ['Lyon or Lens (12)', 'Lyon ou Lens (12)'],
    ['PSG Clean Sheet', 'PSG sans encaisser de but'],
    ['Draw/PSG (HT/FT)', 'Nul/PSG (MT/FT)'],
    ['PSG/Draw (HT/FT)', 'PSG/Nul (MT/FT)'],
    ['Juventus to Win 1st Half', 'Juventus gagne la 1re mi-temps'],
    ['BTTS Yes & Over 2.5 Goals', 'Les deux marquent & Plus de 2.5 buts'],
    ['BTTS No & Milan Win', 'Pas les deux qui marquent & victoire Milan'],
    ['BTTS Yes & Draw', 'Les deux marquent & Nul'],
    ['Barcelona Over 1.5 Goals', 'Barcelona : Plus de 1.5 buts'],
    ['Barcelona -1 Goal', 'Barcelona handicap -1'],
    ['Handicap Tie -2 Goals', 'Handicap nul -2'],
    ['Correct Score 2-1', 'Score exact 2-1'],
    ['Bayern Draw No Bet', 'Bayern (remboursé si nul)'],
  ])('%s', (en, fr) => expect(tr('fr', en)).toBe(fr));

  it('leaves English untouched', () => {
    expect(tr('en', 'Arsenal to Win')).toBe('Arsenal to Win');
  });
});
