/** `line` is that of the record's first character, the first line being 1. */
export type CsvRecord =
  | { readonly line: number; readonly fields: readonly string[] }
  | { readonly line: number; readonly error: string };

/** What stands between two values. */
export type Separator = ',' | ';';

/** `end` is where reading goes on. */
type Field = { readonly value: string; readonly end: number } | { readonly error: string };
type Row =
  { readonly fields: readonly string[]; readonly end: number } | { readonly error: string };

const QUOTE_INSIDE =
  'a quote (") stands inside a value that is not quoted as a whole, where it has to be written twice';
const TEXT_AFTER_QUOTE =
  'there is text after a closing quote ("), and a quote inside a quoted value has to be written twice';
const NEVER_CLOSED = 'a quote (") is opened and never closed';

// The last four characters are the full-width forms of = + - @
const FORMULA_START = /(?<before>^|[;\t\r\n][ "]*)(?=[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/g;

/**
 * Reads every record and skips blank lines. After a broken quote it goes on at the line after the
 * first one of that record, so that one mistake does not hide the lines below it.
 */
export function parseCsv(text: string, separator: Separator = ','): CsvRecord[] {
  const records: CsvRecord[] = [];
  let start = 0;
  let line = 1;
  while (start < text.length) {
    const blank = lineBreakAt(text, start);
    const row = blank > 0 ? undefined : readRow(text, start, separator);
    if (row)
      records.push('error' in row ? { line, error: row.error } : { line, fields: row.fields });

    const end = row && 'end' in row ? row.end : nextLine(text, start);
    line += countLineFeeds(text, start, end);
    start = end;
  }
  return records;
}

/** Writes rows with LF line ends and quotes only where they are needed. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${toLine(row)}\n`).join('');
}

/**
 * Keeps a spreadsheet from taking typed text for a formula, at its start and where a spreadsheet may
 * split it: after a semicolon, a tab or a line break.
 */
export function asSpreadsheetText(value: string): string {
  return value.replace(/^(?=[\t\r\n])/, "'").replaceAll(FORMULA_START, "$<before>'");
}

function toLine(row: readonly string[]): string {
  // An empty line would be skipped as blank
  if (row.length === 1 && row[0] === '') return '""';
  return row.map(quoteIfNeeded).join(',');
}

function quoteIfNeeded(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function readRow(text: string, start: number, separator: Separator): Row {
  const fields: string[] = [];
  let position = start;
  for (;;) {
    const field =
      text[position] === '"'
        ? readQuoted(text, position, separator)
        : readPlain(text, position, separator);
    if ('error' in field) return field;
    fields.push(field.value);
    if (text[field.end] !== separator)
      return { fields, end: field.end + lineBreakAt(text, field.end) };
    position = field.end + 1;
  }
}

function readPlain(text: string, start: number, separator: Separator): Field {
  const delimiter = separator === ',' ? /[,"]|\r?\n/g : /[;"]|\r?\n/g;
  delimiter.lastIndex = start;
  const end = delimiter.exec(text)?.index ?? text.length;
  if (text[end] === '"') return { error: QUOTE_INSIDE };
  return { value: text.slice(start, end), end };
}

function readQuoted(text: string, start: number, separator: Separator): Field {
  let quote = text.indexOf('"', start + 1);
  while (quote !== -1 && text[quote + 1] === '"') quote = text.indexOf('"', quote + 2);
  if (quote === -1) return { error: NEVER_CLOSED };

  const value = text.slice(start + 1, quote).replaceAll('""', '"');
  const end = quote + 1;
  if (end < text.length && text[end] !== separator && lineBreakAt(text, end) === 0) {
    // A quote that seems to close on a later line most likely opens a value there
    return { error: value.includes('\n') ? NEVER_CLOSED : TEXT_AFTER_QUOTE };
  }
  return { value, end };
}

/** The length of the line break at a position; 0 when there is none. */
function lineBreakAt(text: string, position: number): number {
  if (text[position] === '\n') return 1;
  return text.startsWith('\r\n', position) ? 2 : 0;
}

function nextLine(text: string, start: number): number {
  const lineFeed = text.indexOf('\n', start);
  return lineFeed === -1 ? text.length : lineFeed + 1;
}

function countLineFeeds(text: string, start: number, end: number): number {
  return text.slice(start, end).split('\n').length - 1;
}
