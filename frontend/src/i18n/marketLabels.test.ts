import { describe, expect, it } from 'vitest';
import { translateMarketText as tr } from './marketLabels';

describe('translateMarketText (fr)', () => {
  it.each([
    ['Match Result (1X2)', 'Résultat du match (1X2)'],
    ['Tie', 'Nul'],
    ['Arsenal or Tie (1X)', 'Arsenal ou Nul (1X)'],
    ['Tie / Chelsea', 'Nul / Chelsea'],
    ['Over 2.5', 'Plus de 2.5'],
    ['Under 9.5', 'Moins de 9.5'],
    ['Yes', 'Oui'],
    ['No', 'Non'],
    ['Draw & Yes', 'Nul & Oui'],
    ['Arsenal & No', 'Arsenal & Non'],
    ['Yes & Over 2.5', 'Oui & Plus de 2.5'],
    ['No & Under 3.5', 'Non & Moins de 3.5'],
    ['Lens Yes', 'Lens Oui'],
    ['Chelsea Total Goals', 'Chelsea : total de buts'],
    ['BTTS & Total Goals 2.5', 'Les deux marquent & total de buts 2.5'],
    ['Tie (-1)', 'Nul (-1)'],
    ['2-1', '2-1'],
  ])('%s', (en, fr) => expect(tr('fr', en)).toBe(fr));

  it('keeps English as-is', () => expect(tr('en', 'Tie')).toBe('Tie'));
});
