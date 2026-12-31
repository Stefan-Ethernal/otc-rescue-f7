const PLAIN_LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  æ: 'ae',
  œ: 'oe',
};

/**
 * The text as the search compares it: without letter case, accents and spaces around it, and empty when
 * it has nothing but marks (decision D32). The API does the same in `case-list-query.ts`.
 */
export function searchable(text: string): string {
  return text
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036F]/g, '')
    .normalize('NFC') // the parts of a Korean syllable or a Japanese letter belong together
    .toLowerCase()
    .replaceAll(/[ßøłđæœ]/g, (letter) => PLAIN_LETTERS[letter] ?? letter)
    .trim();
}

/** What to try when nothing was found and the text may have an umlaut written as two letters. */
export function umlautAdvice(text: string): string {
  return /[aou]e/i.test(text)
    ? ' Type ä, ö and ü as they are, or as a, o and u: Müller or Muller, not Mueller.'
    : '';
}
