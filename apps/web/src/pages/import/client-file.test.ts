import { describe, expect, it } from 'vitest';
import { type ClientLine, HEADER, readClientFile, writeClientFile } from './client-file';

const marlow: ClientLine = {
  id: 'client-90',
  name: 'Marlow Trading',
  jurisdiction: 'DE',
  consentExpiresOn: '2028-12-31',
  teamId: 'team-north',
};
const LINE = 'client-90,Marlow Trading,DE,2028-12-31,team-north';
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

  it('finds no clients under a header alone', () => {
    expect(read(`${HEADER}\n`)).toEqual([]);
  });

  // The API refuses each of them, so nothing can be imported without a preview.
  it.each([
    ['nothing', ''],
    ['another header', `id;name\n${LINE}`],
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

it('a written file is read back as the same clients', () => {
  const clients = ['Plain', 'With, comma', 'With "quotes"', '"', '=1+1', 'Söhne 株式会社'].map(
    (name, index) => ({ ...marlow, id: `client-${index}`, name }),
  );
  const text = writeClientFile(clients);
  expect(text.startsWith(`\uFEFF${HEADER}\n`)).toBe(true);
  expect(read(text)).toEqual(clients);
});
