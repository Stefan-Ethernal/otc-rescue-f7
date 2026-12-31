import { describe, expect, it } from 'vitest';
import { searchable, umlautAdvice } from './search';

describe('searchable', () => {
  // The same examples as in `case-list.e2e-spec.ts`: the two sides share no code (decision T2).
  it.each([
    ['Café Zoë Holding', 'cafe zoe holding'],
    ['CAFE', 'cafe'],
    ['Müller & Söhne', 'muller & sohne'],
    ['Muller Ltd', 'muller ltd'],
    ['Mueller', 'mueller'],
    ['Straßen AG', 'strassen ag'],
    ['STRAẞEN', 'strassen'],
    ['Ørsted Łódź', 'orsted lodz'],
    ['ørsted łódź', 'orsted lodz'],
    ['Ægir Œuvre', 'aegir oeuvre'],
    ['ægir œuvre', 'aegir oeuvre'],
    ['Đorđe', 'dorde'],
    ['50％', '50%'],
    ['ガス 각', 'ガス 각'],
  ])('takes %s as %s', (text, expected) => {
    for (const form of ['NFC', 'NFD']) {
      expect(searchable(text.normalize(form)), `${form}`).toBe(expected);
    }
  });

  it.each(['´', '¨', '\u0301', '\u0301\u0308', '´ ¨', '', '  '])(
    'has nothing to look for in marks and spaces alone: %j',
    (text) => {
      expect(searchable(text)).toBe('');
    },
  );
});

describe('umlautAdvice', () => {
  it.each(['Soehne', 'Baer', 'MUELLER'])('tells what to type instead of %s', (text) => {
    expect(umlautAdvice(text)).toContain('Müller or Muller, not Mueller');
  });

  it.each(['Müller', 'nobody', ''])('has nothing to say about %j', (text) => {
    expect(umlautAdvice(text)).toBe('');
  });
});
