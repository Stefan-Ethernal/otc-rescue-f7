import type { ImportLineError } from '@otc/contract';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type ClientFile, type KnownIds, readClientFile } from './client-file.js';

const HEADER = 'id,name,jurisdiction,consentExpiresOn,teamId';
const SEMICOLON_HEADER = 'id;name;jurisdiction;consentExpiresOn;teamId';
const SEPARATORS = [',', ';'] as const;
const known: KnownIds = {
  teamIds: new Set(['team-north', 'team-south']),
  teamOfClient: new Map([['client-01', 'team-north']]),
};

const read = (text: string) => readClientFile(Buffer.from(text), known);
const errorsOf = (file: ClientFile): readonly ImportLineError[] => (file.ok ? [] : file.errors);
const linesOf = (file: ClientFile) => errorsOf(file).map((error) => error.line);
const right = (id: string) => `${id},Alder Quay Group,DE,2028-12-31,team-north`;
const withSemicolons = (line: string) => line.replaceAll(',', ';');
const namesOf = (file: ClientFile) => (file.ok ? file.clients.map(({ name }) => name) : file);

/** Writes a file as a spreadsheet does, with quotes only where they are needed. */
const written = (rows: readonly (readonly string[])[], separator: string) =>
  rows
    .map((row) =>
      row
        .map((value) =>
          value.includes(separator) || value.includes('"')
            ? `"${value.replaceAll('"', '""')}"`
            : value,
        )
        .join(separator),
    )
    .join('\n');

const containing = (text: string): unknown => expect.stringContaining(text);
const matching = (pattern: RegExp): unknown => expect.stringMatching(pattern);

describe('readClientFile', () => {
  it('gives the clients of a right file', () => {
    expect(
      read(`${HEADER}\n${right('client-01')}\nnew,"Finch, Bramble",GB,2027-01-31,team-south`),
    ).toEqual({
      ok: true,
      clients: [
        {
          id: 'client-01',
          name: 'Alder Quay Group',
          jurisdiction: 'DE',
          consentExpiresOn: '2028-12-31',
          teamId: 'team-north',
        },
        {
          id: 'new',
          name: 'Finch, Bramble',
          jurisdiction: 'GB',
          consentExpiresOn: '2027-01-31',
          teamId: 'team-south',
        },
      ],
    });
  });

  it('every wrong line is reported with its reasons', () => {
    const wrongLines: [line: string, ...reasons: RegExp[]][] = [
      ['w01,Alder,DE,2028-12-31', /4 values instead of 5/],
      ['w02,Alder,DE,2028-12-31,team-north,', /6 values instead of 5/],
      ['w03,Al"der,DE,2028-12-31,team-north', /quote/],
      ['w04,Ald\xffer,DE,2028-12-31,team-north', /name .*UTF-8/],
      [',Alder,DE,2028-12-31,team-north', /id is empty/],
      ['w06,   ,DE,2028-12-31,team-north', /name is empty/],
      ['w07, Alder,DE,2028-12-31,team-north', /name " Alder" .*spaces/],
      ['w08,Al\tder,DE,2028-12-31,team-north', /name .*control character/],
      [`${'i'.repeat(101)},Alder,DE,2028-12-31,team-north`, /id .*100/],
      [`w10,${'n'.repeat(201)},DE,2028-12-31,team-north`, /name .*200/],
      ['w11,Alder,de,2028-12-31,team-north', /jurisdiction "de" .*two capital letters/],
      [
        'w12,Alder,DE,2027-02-30,team-north',
        /^consentExpiresOn "2027-02-30" is not a date like 2027-12-31$/,
      ],
      ['w13,Alder,DE,31.12.2028,team-north', /consentExpiresOn "31\.12\.2028" is not a date/],
      ['w14,Alder,DE,0000-12-31,team-north', /consentExpiresOn "0000-12-31" is not a date/],
      ['w15,Alder,DE,2028-12-31,team-west', /teamId "team-west" .*team-north, team-south/],
      ['client-01,Alder,DE,2028-12-31,team-south', /"client-01" belongs to team-north/],
      ['ok-0,Alder,DE,2028-12-31,team-north', /id "ok-0" .*line 2/],
      [
        ' ,Alder ,Germany,soon,team-west',
        /id is empty/,
        /name "Alder " .*spaces/,
        /jurisdiction "Germany"/,
        /consentExpiresOn "soon"/,
        /teamId "team-west"/,
      ],
    ];
    const lines = wrongLines.flatMap(([line], index) => [right(`ok-${index}`), line]);
    // latin1 turns \xff into a byte that UTF-8 does not know
    const file = readClientFile(Buffer.from([HEADER, ...lines].join('\n'), 'latin1'), known);

    expect(linesOf(file)).toEqual(wrongLines.map((_, index) => 2 * index + 3));
    for (const [index, [, ...expected]] of wrongLines.entries()) {
      const reasons = errorsOf(file)[index]!.message.split('; ');
      expect(reasons).toEqual(expected.map((reason) => matching(reason)));
    }
  });

  it('long values are shortened in a message', () => {
    const [error] = errorsOf(read(`${HEADER}\na,Alder,${'X'.repeat(5000)},2028-12-31,team-north`));
    expect(error!.message.length).toBeLessThan(150);
    expect(error!.message).toContain('XXX…"');
  });

  it('a broken quote does not hide later errors', () => {
    const file = read(
      [
        HEADER,
        'a,Al"der,DE,2028-12-31,team-north',
        'b,Alder,de,2028-12-31,team-north',
        'c,"Alder,DE,2028-12-31,team-north',
        'd,Alder,DE,2028-12-31,team-west',
        right('e'),
      ].join('\n'),
    );
    expect(linesOf(file)).toEqual([2, 3, 4, 5]);
  });

  it('an unclosed quote costs only its own line', () => {
    const file = read(
      [
        HEADER,
        'a,"Alder,DE,2028-12-31,team-north',
        'b,"Finch, Bramble",DE,2028-12-31,team-north',
        '"c","The ""Quay""","DE","2028-12-31","team-north"',
        'd,"Finch, Bramble",de,2028-12-31,team-north',
        'e,"Finch, Bramble",DE,2028-12-31,team-north',
      ].join('\n'),
    );
    expect(errorsOf(file)).toEqual([
      { line: 2, message: containing('never closed') },
      { line: 5, message: containing('jurisdiction') },
    ]);
  });

  it.each(['\n', '\r\n'])(
    'an unclosed quote does not swallow the lines below it: %j',
    (lineEnd) => {
      const file = read(
        [
          HEADER,
          'a,"Alder,DE,2028-12-31,team-north',
          'b,Alder,de,2028-12-31,team-north',
          'c,Alder,DE,soon,team-west',
          'd,Quay",DE,2028-12-31,team-north',
          right('e'),
        ].join(lineEnd),
      );
      expect(errorsOf(file)).toEqual([
        { line: 2, message: containing('never closed') },
        { line: 3, message: containing('jurisdiction "de"') },
        { line: 4, message: matching(/consentExpiresOn "soon".*; teamId "team-west"/) },
        { line: 5, message: containing('quote') },
      ]);
    },
  );

  it('an error names the line of the file', () => {
    const file = read(
      [
        HEADER,
        '',
        'a,Alder,de,2028-12-31,team-north',
        '',
        '',
        'b,"Alder',
        'Quay",DE,2028-12-31,team-north',
        'c,Alder,DE,soon,team-north',
        '',
      ].join('\r\n'),
    );
    expect(errorsOf(file)).toEqual([
      { line: 3, message: containing('jurisdiction') },
      { line: 6, message: containing('control character') },
      { line: 8, message: containing('consentExpiresOn') },
    ]);
  });

  it('a file as a spreadsheet writes it is accepted', () => {
    const clients = Array.from(
      { length: 1000 },
      (_, index) => `c-${index},"Finch, ""Bramble"" & Söhne",DE,2028-12-31,team-north`,
    );
    const lines = [`\uFEFF${HEADER}`, '', ...clients, ''];

    const file = read(lines.join('\r\n'));
    expect(file.ok && file.clients).toHaveLength(1000);
    expect(file.ok && file.clients[999]).toMatchObject({
      id: 'c-999',
      name: 'Finch, "Bramble" & Söhne',
    });

    const tooLong = read([...lines, right('c-1000'), right('c-1001')].join('\r\n'));
    expect(errorsOf(tooLong)).toEqual([
      { line: 1004, message: containing('1,000 clients') },
      { line: 1005, message: containing('1,000 clients') },
    ]);
  });

  it('a line after the 1,000th client is not examined further', () => {
    const clients = Array.from({ length: 1000 }, (_, index) => right(`c-${index}`));
    const file = read([HEADER, ...clients, 'c-0,,de,soon,team-west', 'a,b"c'].join('\n'));
    const message = 'a file can have up to 1,000 clients';
    expect(errorsOf(file)).toEqual([
      { line: 1002, message },
      { line: 1003, message },
    ]);
  });

  it.each([
    ['an empty file', ''],
    ['only blank lines', '\r\n\r\n'],
    ['another order', `name,id,jurisdiction,consentExpiresOn,teamId\n${right('a')}`],
    ['tabs', `${HEADER.replaceAll(',', '\t')}\n${right('a').replaceAll(',', '\t')}`],
    [
      'commas and semicolons mixed',
      `id;name,jurisdiction;consentExpiresOn;teamId\n${withSemicolons(right('a'))}`,
    ],
    [
      'another order, with semicolons',
      `name;id;jurisdiction;consentExpiresOn;teamId\n${withSemicolons(right('a'))}`,
    ],
    ['no header', right('a')],
    ['a broken quote', `"${HEADER}\n${right('a')}`],
  ])('the header is checked first: %s', (_case, text) => {
    expect(errorsOf(read(text))).toEqual([{ line: 1, message: containing(HEADER) }]);
    expect(errorsOf(read(text))[0]!.message).toMatch(/commas .*semicolons/);
  });

  it.each([
    ['tabs', HEADER.replaceAll(',', '\t'), /^the values are separated by tabs: use /],
    ['quoted names and tabs', `"${HEADER.replaceAll(',', '"\t"')}"`, /separated by tabs/],
    [
      'both characters',
      'id;name,jurisdiction;consentExpiresOn;teamId',
      /both commas and semicolons/,
    ],
    ['a wrong name', HEADER.replace('name', 'nome'), /^column 2 has to be name, but is "nome": /],
    [
      'a wrong name, with semicolons',
      SEMICOLON_HEADER.replace('teamId', 'team'),
      /^column 5 has to be teamId, but is "team": /,
    ],
    [
      'a wrong name, with tabs',
      'id\tnome\tjurisdiction',
      /^column 2 has to be name, but is "nome": /,
    ],
    ['an empty name', HEADER.replace('name', ''), /^column 2 has to be name, but is empty: /],
    [
      'a missing name',
      HEADER.replace(',teamId', ''),
      /^column 5 has to be teamId, but is missing: /,
    ],
    ['a name too many', `${HEADER},notes`, /^column 6 is "notes", but there have to be only 5: /],
    ['an empty column too many', `${HEADER},`, /^column 6 is empty, but there have to be only 5: /],
    [
      'a hostile name',
      `id,${'n\u0007'.repeat(500)}`,
      /^column 2 has to be name, but is "(n ){20}…": /,
    ],
    ['a stray line break', `${HEADER}\r`, /^column 5 has to be teamId, but is "teamId ": /],
    [
      'a line end written twice',
      `\r\r\n${HEADER}`,
      /^a stray line break stands before the names: /,
    ],
    ['a broken quote', `"${HEADER}`, /^a quote \("\) is opened and never closed: /],
    ['no text', '\r\n', /^the file is empty: /],
  ])('a wrong header says what was found: %s', (_case, header, found) => {
    const text = header.trim() === '' ? header : `${header}\r\n${right('a')}`;
    const errors = errorsOf(read(text));
    expect(errors).toEqual([{ line: 1, message: matching(found) }]);
    expect(errors[0]!.message).toContain(HEADER);
    expect(errors[0]!.message).toMatch(/commas .*semicolons/);
    expect(errors[0]!.message).not.toContain('; ');
  });

  it.each([
    ['comma', 'commas', ','],
    ['semicolon', 'semicolons', ';'],
  ])('a name with a bare %s is reported with the way to write it', (one, many, separator) => {
    const lines = [HEADER, 'a,Finch,Bramble,DE,2028-12-31,team-north', 'b,Alder,DE'];
    const file = read(lines.join('\n').replaceAll(',', separator));
    const reason = (count: number) =>
      `the line has ${count} values instead of 5, separated by ${many} as in the first line`;
    expect(errorsOf(file)).toEqual([
      {
        line: 2,
        message: `${reason(6)}, and a name that contains a ${one} has to stand in quotes`,
      },
      { line: 3, message: reason(3) },
    ]);
  });

  it('the header is checked first: quoted, or alone', () => {
    const quoted = [HEADER, right('a')].map((line) => `"${line.replaceAll(',', '","')}"`);
    expect(read(quoted.join('\n'))).toMatchObject({ ok: true, clients: [{ id: 'a' }] });
    expect(read(HEADER)).toEqual({ ok: true, clients: [] });
  });

  it('the header decides what separates the values', () => {
    const rest = 'DE,2028-12-31,team-north';
    expect(
      namesOf(read(`${HEADER}\na,Partner; Söhne,${rest}\nb,"Partner; Söhne",${rest}`)),
    ).toEqual(['Partner; Söhne', 'Partner; Söhne']);

    const other = withSemicolons(rest);
    expect(
      namesOf(read(`${SEMICOLON_HEADER}\na;Partner, Söhne;${other}\nb;"Partner; Söhne";${other}`)),
    ).toEqual(['Partner, Söhne', 'Partner; Söhne']);
  });

  it('every wrong line of a file with semicolons is reported', () => {
    const file = read(
      [
        SEMICOLON_HEADER,
        'a;Alder;de',
        'b;"Finch; Bramble";DE;2028-12-31;team-north',
        'c;Alder;DE;31.12.2028;team-north',
        'b;Alder;DE;2028-12-31;team-north',
        'd;Alder;DE;2028-12-31;team-west',
        'e;"Alder;DE;2028-12-31;team-north',
        'f;Alder;de;2028-12-31;team-north',
        'g;Quay";DE;2028-12-31;team-north',
        withSemicolons(right('h')),
      ].join('\n'),
    );
    expect(errorsOf(file)).toEqual([
      { line: 2, message: containing('3 values instead of 5') },
      { line: 4, message: containing('consentExpiresOn "31.12.2028" is not a date') },
      { line: 5, message: containing('id "b" is already on line 3') },
      { line: 6, message: containing('teamId "team-west"') },
      { line: 7, message: containing('never closed') },
      { line: 8, message: containing('jurisdiction "de"') },
      { line: 9, message: containing('quote') },
    ]);
  });

  it.each([
    [
      'commas',
      HEADER,
      withSemicolons,
      'client-41;"Zürich Partner; Söhne AG";CH;2028-12-31;team-south',
    ],
    [
      'semicolons',
      SEMICOLON_HEADER,
      (line: string) => line.replaceAll(';', ','),
      'a,"Partner, Söhne",DE,2028-12-31,team-south',
    ],
  ])('a line that uses the other character is reported: %s', (separator, header, swap, quoted) => {
    const own = header === HEADER ? right : (id: string) => withSemicolons(right(id));
    const other = header === HEADER ? 'semicolons' : 'commas';
    const file = read([header, swap(own('a')), own('b'), swap(own('c'))].join('\n'));
    expect(linesOf(file)).toEqual([2, 4]);
    for (const { message } of errorsOf(file)) {
      expect(message).toContain('1 value instead of 5');
      expect(message).toContain(separator);
      expect(message).toContain(`this line uses ${other}, but the first line uses ${separator}`);
      expect(message).not.toContain('; ');
    }

    const allQuoted = `"${swap(own('d')).replaceAll(/[,;]/g, (character) => `"${character}"`)}"`;
    const withQuotes = read([header, quoted, own('b'), allQuoted, `${quoted}"`].join('\n'));
    expect(errorsOf(withQuotes)).toEqual([
      ...[2, 4].map((line) => ({
        line,
        message: `this line uses ${other}, but the first line uses ${separator}`,
      })),
      // Wrong with either character, so the quote is the mistake
      { line: 5, message: containing('quote (")') },
    ]);
  });

  it('a file as a spreadsheet writes it, with semicolons', () => {
    const clients = Array.from(
      { length: 400 },
      (_, index) => `c-${index};"Zürich ""Partner""; Söhne, AG";CH;2028-12-31;team-south`,
    );
    const header = `\uFEFF"${SEMICOLON_HEADER.replaceAll(';', '";"')}"`;
    const file = read([header, '', ...clients, '', ''].join('\r\n'));
    expect(file.ok && file.clients).toHaveLength(400);
    expect(file.ok && file.clients[399]).toEqual({
      id: 'c-399',
      name: 'Zürich "Partner"; Söhne, AG',
      jurisdiction: 'CH',
      consentExpiresOn: '2028-12-31',
      teamId: 'team-south',
    });
  });

  it('text that is not UTF-8 is refused', () => {
    const lines = [
      SEMICOLON_HEADER,
      'a;Zürich Partner;CH;2028-12-31;team-south',
      'b;Alder;DE;2028-12-31;team-north',
      'c;Söhne;CH;2028-12-31;team-south',
    ];
    const file = readClientFile(Buffer.from(lines.join('\r\n'), 'latin1'), known);
    expect(errorsOf(file)).toEqual([
      { line: 2, message: matching(/^name .* has unreadable characters, save the file as UTF-8$/) },
      { line: 4, message: matching(/^name .* has unreadable characters, save the file as UTF-8$/) },
    ]);
  });

  it.each(
    SEPARATORS.flatMap((separator) => ['\n', '\r\n'].map((lineEnd) => ({ separator, lineEnd }))),
  )('blank lines above the header are skipped: $separator $lineEnd', ({ separator, lineEnd }) => {
    const lines = ['', '', HEADER, right('a'), 'b,Alder,de,2028-12-31,team-north'].map((line) =>
      line.replaceAll(',', separator),
    );
    expect(read(lines.slice(0, 4).join(lineEnd))).toMatchObject({
      ok: true,
      clients: [{ id: 'a' }],
    });
    expect(errorsOf(read(lines.join(lineEnd)))).toEqual([
      { line: 5, message: containing('jurisdiction "de"') },
    ]);
  });

  it('what is written is read', async () => {
    const inside = fc.string({
      unit: fc.constantFrom('a', ' ', ',', ';', '"', "'", '=', 'é', '😀'),
    });
    const names = fc.array(
      inside.map((text) => `x${text}x`),
      { maxLength: 8 },
    );
    await fc.assert(
      fc.property(names, fc.constantFrom(...SEPARATORS), (all, separator) => {
        const clients = all.map((name, index) => ({
          id: `c${separator}${index}`,
          name,
          jurisdiction: 'DE',
          consentExpiresOn: '2028-12-31',
          teamId: 'team-north',
        }));
        const rows = [HEADER.split(','), ...clients.map((client) => Object.values(client))];
        expect(read(written(rows, separator))).toEqual({ ok: true, clients });
      }),
    );
  });

  it('the limits of a client line are included', () => {
    const file = read(
      [
        HEADER,
        `${'😀'.repeat(100)},Alder,DE,0001-01-01,team-north`,
        `${'😀'.repeat(101)},Alder,DE,2028-12-31,team-north`,
        `a,${'😀'.repeat(200)},DE,9999-12-31,team-north`,
        `b,${'😀'.repeat(201)},DE,2028-12-31,team-north`,
        'c,Alder,DE,2028-02-29,team-north',
        'd,Alder,DE,2027-02-29,team-north',
      ].join('\n'),
    );
    expect(linesOf(file)).toEqual([3, 5, 7]);
  });
});
