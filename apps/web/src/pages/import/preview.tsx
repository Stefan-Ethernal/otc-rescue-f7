import type { Client } from '@otc/contract';
import type { ReactNode } from 'react';
import { formatDay } from '../../lib/format';
import { failureWords, jurisdictionName, teamName } from '../../lib/words';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import type { ClientLine } from './client-file';
import { quotedName, visibleText } from './foreign-text';

/** What an import does to the clients that are there. */
export interface Changes {
  readonly added: readonly ClientLine[];
  readonly changed: readonly { readonly line: ClientLine; readonly current: Client }[];
  /** The number of clients that are already as in the file. */
  readonly unchanged: number;
}

export function changesOf(lines: readonly ClientLine[], clients: readonly Client[]): Changes {
  const currentOf = new Map(clients.map((client) => [client.id, client]));
  const added = lines.filter(({ id }) => !currentOf.has(id));
  const changed = lines.flatMap((line) => {
    const current = currentOf.get(line.id);
    return current && differences(line, current).length > 0 ? [{ line, current }] : [];
  });
  return { added, changed, unchanged: lines.length - added.length - changed.length };
}

/** What can differ, with the words for a value. */
const parts = [
  { column: 'name', label: 'Name', words: visibleText },
  { column: 'jurisdiction', label: 'Country', words: countryWords },
  { column: 'consentExpiresOn', label: 'Last day of consent', words: dayWords },
  { column: 'teamId', label: 'Team', words: teamWords },
] as const;

function differences(line: ClientLine, current: Client) {
  return parts.filter(({ column }) => line[column] !== current[column]);
}

// A value of the file may be wrong. It is then shown as it is, and the API says why.

function countryWords(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? `${jurisdictionName(code)} (${code})` : visibleText(code);
}

function dayWords(day: string): string {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  // The 30th of February would else become a day in March.
  const isDay = !Number.isNaN(time) && new Date(time).toISOString().startsWith(day);
  // A day stays on one line.
  return isDay ? formatDay(day).replaceAll(' ', '\u00A0') : visibleText(day);
}

function teamWords(teamId: string): string {
  return visibleText(teamName(teamId));
}

export function countOf(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
}

interface PreviewProps {
  file: File;
  changes: Changes;
  /** The link that saves the clients as they are now. */
  saveCurrent: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Shows what the file will do, before it is sent. */
export function Preview({ file, changes, saveCurrent, onCancel, onConfirm }: PreviewProps) {
  const { added, changed, unchanged } = changes;
  const willChange = added.length + changed.length > 0;
  return (
    <Dialog
      open
      title="Check what will change"
      onClose={onCancel}
      actions={
        <>
          <Button kind="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={onConfirm}>Import these clients</Button>
        </>
      }
    >
      <p className="wrap-anywhere">
        {`This is what ${quotedName(file)} will do once you confirm it:`}
      </p>
      {willChange && (
        <div>
          <p>
            The changes apply at once, for both teams.
            {changed.length > 0 &&
              ' To go back, import the old values again. Save them before you import:'}
          </p>
          {changed.length > 0 && saveCurrent}
        </div>
      )}
      {added.length > 0 && (
        <p className="font-medium">
          An added client cannot be deleted. If one of the new clients should be here already, its
          id in the file is wrong.
        </p>
      )}
      {willChange && <ChangeList changes={changes} />}
      {unchanged > 0 && (
        <p>
          {willChange
            ? unchangedWords(unchanged)
            : `Nothing will change. ${unchangedWords(unchanged)}`}
        </p>
      )}
      <p className="text-quiet">
        The file is checked when you import it. If a line is wrong, nothing changes.
      </p>
    </Dialog>
  );
}

function unchangedWords(count: number): string {
  return `${countOf(count, 'client is', 'clients are')} already as in the file.`;
}

interface NoPreviewProps {
  file: File;
  error: unknown;
  onCancel: () => void;
  onRetry: () => void;
}

/** Without the clients that are there, nobody can say what the file does, so it is not sent. */
export function NoPreview({ file, error, onCancel, onRetry }: NoPreviewProps) {
  return (
    <Dialog
      open
      title="The changes cannot be shown"
      onClose={onCancel}
      actions={
        <>
          <Button kind="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={onRetry}>Try again</Button>
        </>
      }
    >
      <p className="wrap-anywhere">
        {`The current clients could not be loaded, so this page cannot tell which clients in ${quotedName(file)} are new and which are here already. The file was not sent.`}
      </p>
      <p>{failureWords(error)}</p>
    </Dialog>
  );
}

/** Names the clients that are added and changed, the changed ones with what is different. */
export function ChangeList({ changes: { added, changed } }: { changes: Changes }) {
  return (
    <section
      aria-label="Changes"
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls, also with the keyboard
      tabIndex={0}
      className="grid max-h-[45vh] gap-5 overflow-y-auto rounded-lg border border-line p-4 wrap-anywhere"
    >
      <Group title={countOf(added.length, 'new client', 'new clients')} items={added}>
        {(line) => (
          <li key={line.id}>
            <ClientName client={line} />
            <p className="text-sm text-quiet">
              {`${teamWords(line.teamId)}, ${countryWords(line.jurisdiction)}, consent until ${dayWords(line.consentExpiresOn)}`}
            </p>
          </li>
        )}
      </Group>
      <Group title={countOf(changed.length, 'changed client', 'changed clients')} items={changed}>
        {({ line, current }) => (
          <li key={line.id}>
            <ClientName client={current} />
            {differences(line, current).map(({ column, label, words }) => (
              <p key={column} className="text-sm text-quiet">
                {`${label}: ${words(current[column])} → ${words(line[column])}`}
              </p>
            ))}
          </li>
        )}
      </Group>
    </section>
  );
}

function ClientName({ client: { id, name } }: { client: ClientLine }) {
  return (
    <p>
      <bdi className="font-medium">{visibleText(name)}</bdi> (<bdi>{visibleText(id)}</bdi>)
    </p>
  );
}

interface GroupProps<T> {
  title: string;
  items: readonly T[];
  children: (item: T) => ReactNode;
}

function Group<T>({ title, items, children }: GroupProps<T>) {
  if (items.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h3 className="font-semibold">{title}</h3>
      <ul className="grid gap-2">{items.map(children)}</ul>
    </div>
  );
}
