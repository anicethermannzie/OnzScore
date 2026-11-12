import { describe, expect, it } from 'vitest';
import { countryName } from './countryName';
import { translate } from '@/i18n/translate';

const fr = (text: string) => translate('fr', text);
const en = (text: string) => translate('en', text);
const flag = (code: string) => `https://media.api-sports.io/flags/${code}.svg`;

describe('countryName', () => {
  it('names a country in the language of the interface, from its flag code', () => {
    expect(countryName('Austria', flag('at'), 'fr-FR', fr)).toBe('Autriche');
    expect(countryName('Germany', flag('de'), 'fr-FR', fr)).toBe('Allemagne');
    expect(countryName('Spain', flag('es'), 'fr-FR', fr)).toBe('Espagne');
    expect(countryName('Austria', flag('at'), 'en-GB', en)).toBe('Austria');
  });
  it('handles hyphenated API names through the code, whatever the English spelling', () => {
    expect(countryName('Czech-Republic', flag('cz'), 'fr-FR', fr)).toBe('Tchéquie');
    expect(countryName('Saudi-Arabia', flag('sa'), 'fr-FR', fr)).toBe('Arabie saoudite');
  });
  it('uses the dictionary for what has no ISO code', () => {
    expect(countryName('England', flag('gb-eng'), 'fr-FR', fr)).toBe('Angleterre');
    expect(countryName('Scotland', null, 'fr-FR', fr)).toBe('Écosse');
    expect(countryName('Wales', undefined, 'fr-FR', fr)).toBe('Pays de Galles');
    expect(countryName('Northern-Ireland', null, 'fr-FR', fr)).toBe('Irlande du Nord');
    expect(countryName('World', null, 'fr-FR', fr)).toBe('Monde');
    expect(countryName('South-America', null, 'fr-FR', fr)).toBe('Amérique du Sud');
  });
  it('falls back to the readable English name (hyphens removed) when nothing translates it', () => {
    expect(countryName('Faroe-Islands', null, 'fr-FR', fr)).toBe('Faroe Islands');
    expect(countryName('Faroe-Islands', null, 'en-GB', en)).toBe('Faroe Islands');
  });
  it('ignores a flag URL without a usable code', () => {
    expect(countryName('World', 'https://x/y/world.svg', 'fr-FR', fr)).toBe('Monde');
    expect(countryName('World', flag('zz'), 'fr-FR', fr)).toBe('Monde');
  });
});
