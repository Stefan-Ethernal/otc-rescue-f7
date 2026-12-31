import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { asSpreadsheetText, parseCsv, toCsv } from './csv.js';

const containing = (text: string): unknown => expect.stringContaining(text);

describe('csv', () => {
  it('what is written is read back', async () => {
    const special = fc.string({ unit: fc.constantFrom('a', ' ', ',', '"', '\n', '\r', 'é') });
    const field = fc.oneof(special, fc.string({ unit: 'binary' }));
    const table = fc.array(fc.array(field, { minLength: 1, maxLength: 5 }), { maxLength: 8 });

    await fc.assert(
      fc.property(table, (rows) => {
        const read = parseCsv(toCsv(rows));
        expect(read.map((record) => ('fields' in record ? record.fields : record.error))).toEqual(
          rows,
        );
      }),
    );
  });

  it('fields are quoted only where needed, and lines end with LF', () => {
    expect(toCsv([['id', 'a,b', 'say "hi"'], ['']])).toBe('id,"a,b","say ""hi"""\n""\n');
    expect(toCsv([])).toBe('');
  });

  it('records know their line, whatever the line ends and blank lines', () => {
    expect(parseCsv('a,b\r\n\r\n\n"1\r\n2",\r\nlast')).toEqual([
      { line: 1, fields: ['a', 'b'] },
      { line: 4, fields: ['1\r\n2', ''] },
      { line: 6, fields: ['last'] },
    ]);
  });

  it('after a broken quote the next line is read', () => {
    expect(parseCsv('a,b"c\nd,"e"f\ng,"h\ni,"j"\nk')).toEqual([
      { line: 1, error: containing('inside a value') },
      { line: 2, error: containing('after a closing quote') },
      { line: 3, error: containing('never closed') },
      { line: 4, fields: ['i', 'j'] },
      { line: 5, fields: ['k'] },
    ]);
  });

  it('values are separated by the character that is asked for', () => {
    expect(parseCsv('a,b;"c;d";e\n"f"g;h\n"i";j"k\nl;"m,n"', ';')).toEqual([
      { line: 1, fields: ['a,b', 'c;d', 'e'] },
      { line: 2, error: containing('after a closing quote') },
      { line: 3, error: containing('inside a value') },
      { line: 4, fields: ['l', 'm,n'] },
    ]);
  });

  it.each(['=', '+', '-', '@', '\t', '\r', '\n', '＝', '＋', '－', '＠'])(
    'typed text never becomes a formula: %j',
    (start) => {
      expect(asSpreadsheetText(`${start}1+1`)).toBe(`'${start}1+1`);
    },
  );

  it.each(['a=1', 'Bramble & Finch', '', "'quoted'"])(
    'typed text never becomes a formula: %j stays',
    (value) => {
      expect(asSpreadsheetText(value)).toBe(value);
    },
  );

  it.each([
    ['x;=1+1', "x;'=1+1"],
    ['x\n=1+1', "x\n'=1+1"],
    ['x\r\n-1', "x\r\n'-1"],
    ['x\t@A1', "x\t'@A1"],
    ['x; "=1', 'x; "\'=1'],
    ['x;＝1', "x;'＝1"],
    ['=1;+1;-1', "'=1;'+1;'-1"],
    ['a;b', 'a;b'],
    ['a-b', 'a-b'],
    ['a; b=1', 'a; b=1'],
  ])('typed text is no formula after a separator either: %j', (value, safe) => {
    expect(asSpreadsheetText(value)).toBe(safe);
  });
});
