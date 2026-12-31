import { describe, expect, it } from 'vitest';
import {
  type ClientLine,
  hasUnreadableLetters,
  HEADER,
  readClientFile,
  writeClientFile,
} from './client-file';

const marlow: ClientLine = {
  id: 'client-90',
  name: 'Marlow Trading',
  jurisdiction: 'DE',
  consentExpiresOn: '2028-12-31',
  teamId: 'team-north',
};
const LINE = 'client-90,Marlow Trading,DE,2028-12-31,team-north';
const SEMICOLON_HEADER = 'id;name;jurisdiction;consentExpiresOn;teamId';
const SEMICOLON_LINE = LINE.replaceAll(',', ';');
const bytesOf = (text: string) => new TextEncoder().encode(text);
const read = (text: string) => readClientFile(bytesOf(text));

describe('reading the file of an import', () => {
  it.each([
    ['LF at the end', `${HEADER}\n${LINE}\n`],
    ['no line end at the end', `${HEADER}\n${LINE}`],
    ['CRLF and blank lines', `${HEADER}\r\n\r\n${LINE}\r\n\r\n`],
    ['a byte order mark', `\uFEFF${HEADER}\n${LINE}\n`],
    ['quotes around every value', `${HEADER}\n"${LINE.replaceAll(',', '","')}"\n`],
  ])('takes %s', (_name, text) => {
    expect(read(text)).toEqual([marlow]);
  });

  it('takes commas and quotes inside a quoted value', () => {
    expect(read(`${HEADER}\n${LINE.replace('Marlow Trading', '"Marlow, ""M"" & Co"')}`)).toEqual([
      { ...marlow, name: 'Marlow, "M" & Co' },
    ]);
  });

  it('the header decides what separates the values', () => {
    const namesIn = (text: string) => read(text)?.map(({ name }) => name);
    const named = (line: string, name: string) => line.replace('Marlow Trading', name);
    expect(namesIn(`${HEADER}\n${named(LINE, 'Marlow; Co')}`)).toEqual(['Marlow; Co']);
    expect(namesIn(`${HEADER}\n${named(LINE, '"Marlow; Co"')}`)).toEqual(['Marlow; Co']);
    expect(namesIn(`${SEMICOLON_HEADER}\n${named(SEMICOLON_LINE, 'Marlow, Co')}`)).toEqual([
      'Marlow, Co',
    ]);
    expect(namesIn(`${SEMICOLON_HEADER}\n${named(SEMICOLON_LINE, '"Marlow; Co"')}`)).toEqual([
      'Marlow; Co',
    ]);
  });

  it.each([
    ['commas, LF', HEADER, LINE, '\n'],
    ['commas, CRLF', HEADER, LINE, '\r\n'],
    ['semicolons, LF', SEMICOLON_HEADER, SEMICOLON_LINE, '\n'],
    ['semicolons, CRLF', SEMICOLON_HEADER, SEMICOLON_LINE, '\r\n'],
  ])('blank lines above the header are skipped: %s', (_name, header, line, lineEnd) => {
    expect(read(['', '', header, line].join(lineEnd))).toEqual([marlow]);
  });

  it('finds no clients under a header alone', () => {
    expect(read(`${HEADER}\n`)).toEqual([]);
  });

  // The API refuses each of them, so nothing can be imported without a preview.
  it.each([
    ['nothing', ''],
    ['another header', `id;name\n${LINE}`],
    [
      'a header that mixes both characters',
      `id;name,jurisdiction;consentExpiresOn;teamId\n${SEMICOLON_LINE}`,
    ],
    ['lines that use the other character', `${SEMICOLON_HEADER}\n${LINE}`],
    ['a value too few', `${HEADER}\nclient-90,Marlow Trading,DE,2028-12-31`],
    ['a value too many', `${HEADER}\n${LINE},`],
    ['a line with spaces only', `${HEADER}\n  \n${LINE}`],
    ['a line with an empty quoted value only', `${HEADER}\n""\n${LINE}`],
    ['a quote inside a plain value', `${HEADER}\n${LINE.replace('low', '"low"')}`],
    ['text after a closing quote', `${HEADER}\n"client-90"x${LINE.slice(9)}`],
    ['a quote that is never closed', `${HEADER}\n"${LINE}`],
    ['the same id twice', `${HEADER}\n${LINE}\n${LINE}`],
  ])('gives up on %s', (_name, text) => {
    expect(read(text)).toBeNull();
  });
});

it('letters that are not UTF-8 are noticed in any value', () => {
  // Each of these characters is one byte, which UTF-8 does not know.
  const latin1 = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
  const isUnreadable = (bytes: Uint8Array<ArrayBuffer>) =>
    hasUnreadableLetters(readClientFile(bytes) ?? []);
  const named = `${HEADER}\n${LINE}\n${LINE.replace('90', '91').replace('Marlow', 'Zürich')}`;
  expect(isUnreadable(latin1(named))).toBe(true);
  expect(isUnreadable(latin1(`${HEADER}\n${LINE.replace('team-north', 'süd')}`))).toBe(true);
  expect(isUnreadable(bytesOf(named))).toBe(false);
});

it.each([',', ';'])('what is written is read: %s', (separator) => {
  const names = [
    'Plain',
    'a, b',
    'a; b',
    '"',
    'say "hi"; or, not',
    '..;',
    '=1+1',
    'Söhne 株式会社',
  ];
  const clients = names.map((name, index) => ({ ...marlow, id: `client-${index}`, name }));
  const quoted = (value: string) =>
    value.includes(separator) || value.includes('"') ? `"${value.replaceAll('"', '""')}"` : value;
  const lines = clients.map((client) => Object.values(client).map(quoted).join(separator));
  expect(read([HEADER.replaceAll(',', separator), ...lines].join('\n'))).toEqual(clients);
});

it('a written file is read back as the same clients', () => {
  const clients = ['Plain', 'With, comma', 'With "quotes"', '"', '=1+1', 'Söhne 株式会社'].map(
    (name, index) => ({ ...marlow, id: `client-${index}`, name }),
  );
  const text = writeClientFile(clients);
  expect(text.startsWith(`\uFEFF${HEADER}\n`)).toBe(true);
  expect(read(text)).toEqual(clients);
});
