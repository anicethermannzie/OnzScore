/**
 * Every e-mail the service can send has a template in both languages.
 *
 * The list of types is read from the JSDoc of render() itself, and every render('...') / deliver('...')
 * written anywhere in src/ is checked against it. A type added to the code without a template (the
 * "verify_link" that was missing) now fails here, in CI, instead of at the first real signup.
 */

process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET
  || '28b6d04f91ac735e8f302d67a9be145c03e7f692b1d854a60c9e23f7d58a104b';

const { readFileSync, readdirSync, statSync } = require('fs');
const { join } = require('path');
const { render } = require('../src/services/emailTemplates');

const SRC = join(__dirname, '..', 'src');
const TEMPLATES_SOURCE = readFileSync(join(SRC, 'services', 'emailTemplates.js'), 'utf8');
const LANGUAGES = ['fr', 'en'];

/** The types named in `@param {'a'|'b'} kind` just above render(). */
function documentedKinds() {
  const doc = /@param\s*\{([^}]*)\}\s*kind/.exec(TEMPLATES_SOURCE);
  if (!doc) throw new Error('render() lost the JSDoc line that lists its e-mail types');
  return [...doc[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

const VARS = { code: '123456', url: 'https://app.example.test/verify-email#token=abc', device: 'Mac · Safari' };

// Words that would make a statistics tool read like a wager (French and English).
const WAGER_WORDS = /\b(pari(s|er)?|miser?|gagner|garanti(e|es|s)?|bets?|betting|wager(s|ed|ing)?|win(ning)?|guarantee[ds]?|jackpot)\b/i;

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : (path.endsWith('.js') ? [path] : []);
  });
}

describe('e-mail templates', () => {
  const kinds = documentedKinds();

  test('the JSDoc of render() lists the four known types', () => {
    expect([...kinds].sort()).toEqual(['new_device', 'password_reset', 'verify_email', 'verify_link']);
  });

  test.each(documentedKinds().map((kind) => [kind]))('%s, documented in render(), exists in French AND English', (kind) => {
    for (const language of LANGUAGES) {
      const message = render(kind, language, VARS);
      expect(typeof message.subject).toBe('string');
      expect(message.subject.trim()).not.toBe('');
      expect(typeof message.text).toBe('string');
      expect(message.text.trim()).not.toBe('');
    }
  });

  test('no template reads like a wager', () => {
    for (const kind of kinds) {
      for (const language of LANGUAGES) {
        const { subject, text } = render(kind, language, VARS);
        expect(`${subject}\n${text}`).not.toMatch(WAGER_WORDS);
      }
    }
  });

  test('every render() and deliver() call in src/ names a documented, existing type', () => {
    const used = new Map();
    for (const file of sourceFiles(SRC)) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:render|deliver)\(\s*'([a-z_]+)'/g)) {
        used.set(m[1], (used.get(m[1]) || []).concat(file.slice(SRC.length + 1)));
      }
    }
    expect(used.size).toBeGreaterThan(0);
    for (const [kind, files] of used) {
      expect({ kind, files, documented: kinds.includes(kind) }).toEqual({ kind, files, documented: true });
      for (const language of LANGUAGES) expect(() => render(kind, language, VARS)).not.toThrow();
    }
  });

  test('an unknown type fails with a clear message, not a TypeError', () => {
    expect(() => render('does_not_exist', 'fr', VARS)).toThrow('Unknown e-mail template: does_not_exist/fr');
    expect(() => render('does_not_exist', 'en', VARS)).toThrow('Unknown e-mail template: does_not_exist/en');
    expect(() => render('does_not_exist', 'de', VARS)).toThrow(/^Unknown e-mail template: does_not_exist\/fr$/); // unknown language falls back to French
    expect(() => render('toString', 'fr', VARS)).toThrow('Unknown e-mail template: toString/fr'); // not an inherited property either
  });
});

describe('the sign-up verification link e-mail (verify_link)', () => {
  const url = 'https://onzscore.example/verify-email#token=' + 'a'.repeat(64);

  test.each(LANGUAGES)('%s: contains the link once, and no other link', (language) => {
    const { text } = render('verify_link', language, { url });
    expect(text.split(url)).toHaveLength(2);
    expect(text.replace(url, '')).not.toMatch(/https?:\/\/|www\./i);
  });

  test('fr: says what the link does, how long it lasts, when the 72 h trial starts, and what to do if unrequested', () => {
    const { subject, text } = render('verify_link', 'fr', { url });
    expect(subject).toMatch(/adresse e-mail/i);
    expect(text).toMatch(/confirmer votre adresse e-mail/i);
    expect(text).toMatch(/24 heures/);
    expect(text).toMatch(/essai VIP de 72 heures démarre à la confirmation/);
    expect(text).toMatch(/uniquement si cette adresse et cet appareil n’ont jamais bénéficié d’un essai/);
    expect(text).toMatch(/ignorez ce message/i);
  });

  test('en: says what the link does, how long it lasts, when the 72 h trial starts, and what to do if unrequested', () => {
    const { subject, text } = render('verify_link', 'en', { url });
    expect(subject).toMatch(/email address/i);
    expect(text).toMatch(/confirm your email address/i);
    expect(text).toMatch(/24 hours/);
    expect(text).toMatch(/72-hour VIP trial starts when you confirm/);
    expect(text).toMatch(/only if this address and this device have never had a trial/);
    expect(text).toMatch(/ignore this message/i);
  });
});
