import type { ImportLineError } from '@otc/contract';
import { DateTime } from 'luxon';
import { type CsvRecord, parseCsv, type Separator } from './csv.js';

/** What the database knows before the import. */
export interface KnownIds {
  readonly teamIds: ReadonlySet<string>;
  readonly teamOfClient: ReadonlyMap<string, string>;
}

export interface ClientLine {
  readonly id: string;
  readonly name: string;
  readonly jurisdiction: string;
  readonly consentExpiresOn: string;
  readonly teamId: string;
}

export type ClientFile =
  | { readonly ok: true; readonly clients: readonly ClientLine[] }
  | { readonly ok: false; readonly errors: readonly ImportLineError[] };

const COLUMNS = ['id', 'name', 'jurisdiction', 'consentExpiresOn', 'teamId'] as const;
const HEADER = COLUMNS.join(',');
const SEPARATORS = [',', ';'] as const;
const SEPARATOR_WORDS = { ',': 'comma', ';': 'semicolon' } as const;
const MAX_CLIENTS = 1_000;
const MAX_ID_LENGTH = 100;
const MAX_NAME_LENGTH = 200;
const MAX_SHOWN_LENGTH = 40;

/** Reads the clients of an import, or gives every wrong line with all its reasons. */
export function readClientFile(bytes: Uint8Array, known: KnownIds): ClientFile {
  // The decoder removes a byte order mark and puts U+FFFD where the bytes are not UTF-8
  const text = new TextDecoder().decode(bytes);
  const separator = separatorOf(text);
  const [header, ...records] = separator ? parseCsv(text, separator) : [];
  if (!separator || !isHeader(header)) {
    return { ok: false, errors: [{ line: 1, message: headerMistake(text) }] };
  }

  const clients: ClientLine[] = [];
  const errors: ImportLineError[] = [];
  const lineOfId = new Map<string, number>();
  const lines = text.split(/\r?\n/);
  const candidates = splitAtUnclosedQuotes(records.slice(0, MAX_CLIENTS), lines, separator);
  for (const record of candidates.slice(0, MAX_CLIENTS)) {
    const { client, reasons } = readClient(record, lines[record.line - 1] ?? '', separator);
    if (client) {
      reasons.push(...conflictsOf(client, known, lineOfId));
      if (!lineOfId.has(client.id)) lineOfId.set(client.id, record.line);
      clients.push(client);
    }
    if (reasons.length > 0) errors.push({ line: record.line, message: reasons.join('; ') });
  }
  // Not examined further, so that a huge file costs little
  for (const { line } of [...candidates.slice(MAX_CLIENTS), ...records.slice(MAX_CLIENTS)]) {
    errors.push({ line, message: 'a file can have up to 1,000 clients' });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, clients };
}

/** The header line decides for the whole file (decision D31). */
function separatorOf(text: string): Separator | undefined {
  const [firstLine = ''] = /[^\r\n]+/.exec(text) ?? [];
  return SEPARATORS.find((separator) => isHeader(parseCsv(firstLine, separator)[0]));
}

function isHeader(record: CsvRecord | undefined): boolean {
  return record !== undefined && 'fields' in record && hasTheNames(record.fields);
}

function hasTheNames(fields: readonly string[]): boolean {
  return (
    fields.length === COLUMNS.length && COLUMNS.every((column, index) => fields[index] === column)
  );
}

/** What was found instead of the header, and how it has to be. */
function headerMistake(text: string): string {
  const [header = ''] = /[^\r\n][^\n]*?(?=\r?\n|$)/.exec(text) ?? [];
  const advice = `use only commas or only semicolons in the whole file, as in ${HEADER}`;
  if (SEPARATORS.some((separator) => hasTheNames(splitPlainly(header, separator)))) {
    // The names are right, but the record before them is a carriage return of its own.
    return `a stray line break stands before the names: ${advice}`;
  }
  const withTabs = splitPlainly(header, /\t/);
  if (hasTheNames(withTabs)) return `the values are separated by tabs: ${advice}`;
  if (hasTheNames(splitPlainly(header, /[,;]/))) {
    return `the first line has both commas and semicolons between the names: ${advice}`;
  }
  return `${differenceOf(header, withTabs)}: the first line has to be ${HEADER}, separated only by commas or only by semicolons`;
}

/** The names of a header with a separator that is not allowed; names need no more than this. */
function splitPlainly(line: string, separator: RegExp | Separator): string[] {
  return line.split(separator).map((name) => name.replace(/^"(.*)"$/, '$1'));
}

/** The first column that is not as it has to be. The header is read with what divides it into the most. */
function differenceOf(line: string, withTabs: readonly string[]): string {
  if (line === '') return 'the file is empty';

  const records = SEPARATORS.flatMap((separator) => parseCsv(line, separator).slice(0, 1));
  const readable = records.flatMap((record) => ('fields' in record ? [record.fields] : []));
  const broken = records.find((record) => 'error' in record);
  if (readable.length === 0 && broken) return broken.error;

  const [fields = []] = [...readable, withTabs].toSorted((a, b) => b.length - a.length);
  const differs = COLUMNS.findIndex((column, index) => fields[index] !== column);
  const column = COLUMNS[differs];
  if (column === undefined) {
    const place = COLUMNS.length + 1;
    return `column ${place} is ${shownOrEmpty(fields[COLUMNS.length] ?? '')}, but there have to be only ${COLUMNS.length}`;
  }
  const found = fields[differs];
  return `column ${differs + 1} has to be ${column}, but is ${found === undefined ? 'missing' : shownOrEmpty(found)}`;
}

function shownOrEmpty(value: string): string {
  return value.trim() === '' ? 'empty' : shown(value);
}

/**
 * A value of a client has no line breaks. So when a record spans lines and one of the later ones is a
 * whole client line, a quote was not closed on the first, and each line is read on its own.
 */
function splitAtUnclosedQuotes(
  records: readonly CsvRecord[],
  lines: readonly string[],
  separator: Separator,
): CsvRecord[] {
  return records.flatMap((record) => {
    const start = record.line - 1;
    const [first = [], ...later] = lines
      .slice(start, start + lineCount(record))
      .map((line, index) =>
        parseCsv(line, separator).map((part) => ({ ...part, line: record.line + index })),
      );
    return later.flat().some(hasAllValues) ? [...first, ...later.flat()] : [record];
  });
}

function lineCount(record: CsvRecord): number {
  return 'error' in record ? 1 : record.fields.join('').split('\n').length;
}

function hasAllValues(record: CsvRecord): boolean {
  return 'fields' in record && record.fields.length === COLUMNS.length;
}

interface ReadClient {
  /** Missing when the line cannot be divided into its values. */
  readonly client?: ClientLine;
  /** What is wrong with the line on its own. */
  readonly reasons: string[];
}

function readClient(record: CsvRecord, line: string, separator: Separator): ReadClient {
  if ('error' in record) {
    // A right quote looks misplaced when the line uses the other separator
    return { reasons: [otherSeparatorMistake(line, separator) ?? record.error] };
  }

  const [id, name, jurisdiction, consentExpiresOn, teamId, ...rest] = record.fields;
  if (
    id === undefined ||
    name === undefined ||
    jurisdiction === undefined ||
    consentExpiresOn === undefined ||
    teamId === undefined ||
    rest.length > 0
  ) {
    return { reasons: [countMistake(record.fields.length, line, separator)] };
  }

  // Trimmed, so that a padded value is still checked for its other mistakes
  const client = {
    id: id.trim(),
    name: name.trim(),
    jurisdiction: jurisdiction.trim(),
    consentExpiresOn: consentExpiresOn.trim(),
    teamId: teamId.trim(),
  };
  const reasons = COLUMNS.flatMap((column, index) => [
    ...textMistakes(column, record.fields[index] ?? ''),
    ...formMistakes(column, client[column]),
  ]);
  return { client, reasons };
}

/** Another number of values than there are columns. */
function countMistake(count: number, line: string, separator: Separator): string {
  const values = `${count} ${count === 1 ? 'value' : 'values'} instead of ${COLUMNS.length}`;
  const other = otherSeparatorMistake(line, separator);
  if (other) return `${other}, so it has ${values}`;

  const word = SEPARATOR_WORDS[separator];
  const reason = `the line has ${values}, separated by ${word}s as in the first line`;
  return count > COLUMNS.length
    ? `${reason}, and a name that contains a ${word} has to stand in quotes`
    : reason;
}

/** Said of a line that is a whole client line with the other separator. */
function otherSeparatorMistake(line: string, separator: Separator): string | undefined {
  const other = separator === ',' ? ';' : ',';
  if (!parseCsv(line, other).some(hasAllValues)) return undefined;
  return `this line uses ${SEPARATOR_WORDS[other]}s, but the first line uses ${SEPARATOR_WORDS[separator]}s`;
}

/** Mistakes that a value of any column can have. */
function textMistakes(column: string, value: string): string[] {
  if (value.trim() === '') return [`${column} is empty`];

  const mistakes: string[] = [];
  const subject = `${column} ${shown(value)}`;
  if (value !== value.trim()) mistakes.push(`${subject} starts or ends with spaces`);
  if (/\p{Cc}/u.test(value)) {
    mistakes.push(`${subject} contains a line break, a tab or another control character`);
  }
  if (value.includes('\uFFFD')) {
    mistakes.push(`${subject} has unreadable characters, save the file as UTF-8`);
  }
  return mistakes;
}

/** Mistakes in the form that a column asks for; an empty value is reported as empty only. */
function formMistakes(column: keyof ClientLine, value: string): string[] {
  if (value === '') return [];
  switch (column) {
    case 'id':
      return lengthMistakes(column, value, MAX_ID_LENGTH);
    case 'name':
      return lengthMistakes(column, value, MAX_NAME_LENGTH);
    case 'jurisdiction':
      return /^[A-Z]{2}$/.test(value)
        ? []
        : [`jurisdiction ${shown(value)} is not two capital letters like DE`];
    case 'consentExpiresOn':
      return isDay(value) ? [] : [`consentExpiresOn ${shown(value)} is not a date like 2027-12-31`];
    case 'teamId':
      return [];
  }
}

function lengthMistakes(column: string, value: string, max: number): string[] {
  const length = Array.from(value).length;
  return length > max
    ? [`${column} ${shown(value)} has ${length} characters, at most ${max} are possible`]
    : [];
}

/** A day that exists, in the years 0001 to 9999. */
function isDay(text: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !text.startsWith('0000') &&
    DateTime.fromISO(text, { zone: 'utc' }).isValid
  );
}

/** What is wrong with a client beside the teams, the clients and the lines above it. */
function conflictsOf(
  { id, teamId }: ClientLine,
  known: KnownIds,
  lineOfId: ReadonlyMap<string, number>,
): string[] {
  const conflicts: string[] = [];
  const firstLine = lineOfId.get(id);
  if (id !== '' && firstLine !== undefined) {
    conflicts.push(`id ${shown(id)} is already on line ${firstLine}`);
  }
  if (teamId === '') return conflicts;

  if (!known.teamIds.has(teamId)) {
    const teams = [...known.teamIds].toSorted().join(', ');
    conflicts.push(`teamId ${shown(teamId)} is not one of ${teams}`);
  }
  const currentTeam = known.teamOfClient.get(id);
  if (currentTeam !== undefined && currentTeam !== teamId) {
    conflicts.push(`client ${shown(id)} belongs to ${currentTeam} and cannot change teams`);
  }
  return conflicts;
}

/** A value as a message shows it: on one line and not too long. */
function shown(value: string): string {
  const characters = Array.from(value.replaceAll(/\p{Cc}/gu, ' '));
  const start = characters.slice(0, MAX_SHOWN_LENGTH).join('');
  return characters.length > MAX_SHOWN_LENGTH ? `"${start}…"` : `"${start}"`;
}
