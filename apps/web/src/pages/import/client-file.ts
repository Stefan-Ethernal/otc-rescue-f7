const COLUMNS = ['id', 'name', 'jurisdiction', 'consentExpiresOn', 'teamId'] as const;

/** The first line of every file. */
export const HEADER = COLUMNS.join(',');

/** A value in quotes or a plain one, and what ends it, for each character that can separate values. */
const VALUES = [
  /(?:"([^"]*(?:""[^"]*)*)"|([^",\n]*?))(,|\r?\n|$)/y,
  /(?:"([^"]*(?:""[^"]*)*)"|([^";\n]*?))(;|\r?\n|$)/y,
] as const;

/** The values of a client in the file, as they stand there. */
export type ClientLine = Readonly<Record<(typeof COLUMNS)[number], string>>;

/**
 * Reads the clients of a file, only to show them: what is wrong is for the API to say. Gives `null` for
 * a file that cannot be divided into clients, which the API refuses.
 */
export function readClientFile(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): ClientLine[] | null {
  // The decoder removes a byte order mark.
  const text = new TextDecoder().decode(bytes);
  // The header line decides what separates the values of the whole file, as in the API.
  const [firstLine = ''] = /[^\r\n]+/.exec(text) ?? [];
  const value = VALUES.find((pattern) => isHeader(readRecords(firstLine, pattern)?.[0]));
  const records = value ? readRecords(text, value) : null;
  if (!records || !isHeader(records[0])) return null;

  const clients = new Map<string, ClientLine>();
  for (const [id, name, jurisdiction, consentExpiresOn, teamId, ...rest] of records.slice(1)) {
    if (
      id === undefined ||
      name === undefined ||
      jurisdiction === undefined ||
      consentExpiresOn === undefined ||
      teamId === undefined ||
      rest.length > 0 ||
      clients.has(id)
    ) {
      return null;
    }
    clients.set(id, { id, name, jurisdiction, consentExpiresOn, teamId });
  }
  return [...clients.values()];
}

/**
 * Whether a value has U+FFFD, which the decoder puts where the bytes are not UTF-8. The API refuses such
 * a file.
 */
export function hasUnreadableLetters(clients: readonly ClientLine[]): boolean {
  return clients.some((client) => COLUMNS.some((column) => client[column].includes('\uFFFD')));
}

function isHeader(fields: readonly string[] | undefined): boolean {
  return (
    fields?.length === COLUMNS.length && COLUMNS.every((column, index) => fields[index] === column)
  );
}

/** The values of each line that is not blank, or `null` when a quote is out of place. */
function readRecords(text: string, pattern: RegExp): string[][] | null {
  const value = new RegExp(pattern); // a copy, because it remembers its place in the text
  const records: string[][] = [];
  let fields: string[] = [];
  while (value.lastIndex < text.length || fields.length > 0) {
    const found = value.exec(text);
    if (!found) return null;
    const [whole, quoted, plain = '', end] = found;
    const isSeparator = end === ',' || end === ';';
    const isBlankLine = fields.length === 0 && whole === end && !isSeparator;
    if (!isBlankLine) fields.push(quoted?.replaceAll('""', '"') ?? plain);
    if (isSeparator) continue;
    if (fields.length > 0) records.push(fields);
    fields = [];
  }
  return records;
}

/** Writes clients as a file to import. The byte order mark makes spreadsheets read it as UTF-8. */
export function writeClientFile(clients: readonly ClientLine[]): string {
  const lines = clients.map((client) =>
    COLUMNS.map((column) => quoteIfNeeded(client[column])).join(','),
  );
  return `\uFEFF${[HEADER, ...lines].join('\n')}\n`;
}

function quoteIfNeeded(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}
