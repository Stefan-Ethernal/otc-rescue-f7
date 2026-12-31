import type { ImportLineError, ImportResult } from '@otc/contract';
import {
  type MutationState,
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type DragEvent,
  Fragment,
  type ReactNode,
  type Ref,
  type SubmitEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { api, importErrors, isRefusal } from '../lib/api';
import { useClients } from '../lib/queries';
import { importResultShape } from '../lib/shapes';
import { failureWords } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { FieldFrame } from '../ui/field';
import { Notice } from '../ui/notice';
import { Page, Section } from '../ui/page';
import {
  type ClientLine,
  hasUnreadableLetters,
  HEADER,
  readClientFile,
  writeClientFile,
} from './import/client-file';
import { quotedName, visibleText } from './import/foreign-text';
import { ChangeList, type Changes, changesOf, countOf, NoPreview, Preview } from './import/preview';

const EXAMPLE = 'client-90,Marlow Trading,DE,2028-12-31,team-north';
/** What the API accepts, which it calls 5 MB. */
const MAX_BYTES = 5 * 1024 * 1024;
/** How many clients the API accepts in one file. */
const MAX_CLIENTS = 1000;

const IMPORT = ['import-clients'];

interface Upload {
  readonly file: File;
  /** What the person confirmed; `null` for a file that has no preview. */
  readonly changes: Changes | null;
}

type ImportRun = MutationState<ImportResult, Error, Upload>;

/** Imports a file. The clients are loaded anew however it ends, also when the page is left meanwhile. */
function useImport() {
  const queries = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: IMPORT,
    mutationFn: ({ file }: Upload) =>
      api('/api/clients/import', importResultShape, { method: 'POST', csv: file }),
    onSettled: () => {
      // Not awaited: the result is shown at once, however long the list takes.
      void queries.invalidateQueries({ queryKey: ['clients'] });
    },
    gcTime: Infinity, // so that the result is still there for someone who comes back to the page
  });
  return (upload: Upload) => {
    // Asked here, because a second press can come before the page has changed.
    if (queries.isMutating({ mutationKey: IMPORT }) === 0) mutate(upload);
  };
}

/** The last import since signing in, also one that was started before the page was left. */
function useLastImport(): ImportRun | undefined {
  return useMutationState<ImportRun>({ filters: { mutationKey: IMPORT } }).at(-1);
}

/** Without an answer that says so, nobody knows whether the clients were imported. */
function isOutcomeUnknown(error: Error): boolean {
  return !isRefusal(error);
}

/** What was chosen since the last import: a file, or none and why. */
type Choice = { readonly file: File } | { readonly file: null; readonly problem: string };

function choiceOf(files: readonly File[]): Choice {
  const [file] = files;
  if (!file) return { file: null, problem: 'Choose a file first.' };
  if (files.length > 1) {
    return { file: null, problem: `You dropped ${files.length} files. Drop only one.` };
  }
  if (file.size === 0) {
    const problem = `${quotedName(file)} is empty. Choose a file with clients in it.`;
    return { file: null, problem };
  }
  if (file.size > MAX_BYTES) {
    const problem = `${quotedName(file)} is larger than 5 MB, which is the limit. Choose a smaller file.`;
    return { file: null, problem };
  }
  return { file };
}

/** The file of the last import that is still of use: it is on its way, or may have to go again. */
function fileToKeep(run: ImportRun | undefined): File | null {
  if (!run?.variables) return null;
  const isKept = run.status === 'pending' || (run.error !== null && isOutcomeUnknown(run.error));
  return isKept ? run.variables.file : null;
}

/** The file as it is now, so that what is sent is what was shown; `null` when it cannot be read any more. */
async function snapshotOf(file: File): Promise<{ file: File; content: ArrayBuffer } | null> {
  try {
    const content = await file.arrayBuffer();
    return { file: new File([content], file.name, { type: file.type }), content };
  } catch {
    return null;
  }
}

/** The clients in the content of a file, or `null` when the page cannot read them. */
function linesOf(content: ArrayBuffer): ClientLine[] | null {
  try {
    return readClientFile(content);
  } catch {
    return null;
  }
}

/** What happens between pressing Import and sending the file. */
type Check =
  | { readonly status: 'running' }
  | { readonly status: 'ready'; readonly file: File; readonly changes: Changes }
  | { readonly status: 'unreadable'; readonly file: File }
  | { readonly status: 'failed'; readonly file: File; readonly error: unknown };

export default function Import() {
  const lastImport = useLastImport();
  const startImport = useImport();
  const { refetch: loadClients } = useClients();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const result = useFocusOnResult(lastImport);

  const isRunning = lastImport?.status === 'pending';
  const isChecking = check?.status === 'running';
  const file = choice ? choice.file : fileToKeep(lastImport);

  const send = (upload: Upload) => {
    setCheck(null);
    setChoice(null);
    startImport(upload);
  };

  const preview = async (picked: File) => {
    setCheck({ status: 'running' });
    const snapshot = await snapshotOf(picked);
    if (!snapshot) {
      const problem = `${quotedName(picked)} was not sent, because it cannot be read any more. Perhaps it was changed or moved. Choose it again.`;
      // At once, because the field takes the focus only when it is enabled again.
      flushSync(() => {
        setCheck(null);
        setChoice({ file: null, problem });
      });
      field.current?.focus();
      return;
    }
    const { file: chosen, content } = snapshot;
    const lines = linesOf(content);
    if (!lines || lines.length === 0 || lines.length > MAX_CLIENTS) {
      // The API refuses what cannot be read here or is too long, and a file without clients changes nothing.
      send({ file: chosen, changes: null });
      return;
    }
    if (hasUnreadableLetters(lines)) {
      // Certain to be refused, and a preview would show broken names as if they were to be stored.
      setCheck({ status: 'unreadable', file: chosen });
      return;
    }
    const { data: clients, error } = await loadClients();
    setCheck(
      clients && !error
        ? { status: 'ready', file: chosen, changes: changesOf(lines, clients) }
        : { status: 'failed', file: chosen, error },
    );
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (file) {
      void preview(file);
    } else {
      setChoice(choiceOf([]));
      field.current?.focus();
    }
  };

  return (
    <Page
      title="Import clients"
      lead="Add new clients, or change the ones that are here already, with a CSV file. Any spreadsheet program can save one."
    >
      <Section title="1. Prepare the file">
        <FileRules />
      </Section>
      <Section title="2. Choose the file and import it">
        <form noValidate onSubmit={submit} className="grid justify-items-start gap-5">
          <FilePicker
            ref={field}
            file={file}
            problem={choice?.file === null ? choice.problem : undefined}
            isDisabled={isRunning || isChecking}
            onChoose={(files) => {
              setCheck(null);
              setChoice(choiceOf(files));
            }}
          />
          <Button
            type="submit"
            busy={isRunning || isChecking}
            busyText={isRunning ? 'Importing…' : 'Checking…'}
            className="max-sm:w-full"
          >
            Import
          </Button>
        </form>
      </Section>
      {check?.status === 'ready' && (
        <Preview
          file={check.file}
          changes={check.changes}
          saveCurrent={<SaveCurrentClients />}
          onCancel={() => setCheck(null)}
          onConfirm={() => send(check)}
        />
      )}
      {check?.status === 'failed' && (
        <NoPreview
          file={check.file}
          error={check.error}
          onCancel={() => setCheck(null)}
          onRetry={() => void preview(check.file)}
        />
      )}
      {check?.status === 'unreadable' && <UnreadableLetters file={check.file} />}
      {lastImport && (
        // The name of a file can be long and without a space. The margin counts when the result gets the
        // focus: the page then scrolls on until the first wrong lines are in sight, too.
        <div className="grid gap-4 wrap-anywhere **:[[tabindex]]:scroll-mb-[45vh]">
          {choice?.file && (
            <div>
              <h2 className="text-lg font-semibold">Previous import</h2>
              <p className="text-quiet">The file you chose now has not been sent yet.</p>
            </div>
          )}
          <ImportOutcome
            key={lastImport.submittedAt}
            run={lastImport}
            isStillChosen={choice === null}
            ref={result}
          />
        </div>
      )}
    </Page>
  );
}

/** Leads to the result when an import ends while the page is open. */
function useFocusOnResult(run: ImportRun | undefined): Ref<HTMLDivElement> {
  const result = useRef<HTMLDivElement>(null);
  const endedImport = run && run.status !== 'pending' ? run.submittedAt : undefined;
  const lastEnded = useRef(endedImport);
  useEffect(() => {
    if (endedImport === undefined || endedImport === lastEnded.current) return;
    lastEnded.current = endedImport;
    result.current?.focus();
  }, [endedImport]);
  return result;
}

const columns: readonly { name: string; meaning: ReactNode }[] = [
  {
    name: 'id',
    meaning:
      'The code of the client. An id from the list of clients changes that client. For a new client, choose an id that is not in the list yet.',
  },
  {
    name: 'name',
    meaning:
      'The name of the client. If it contains the character that separates the values, it has to stand in "quotes". A spreadsheet adds them by itself.',
  },
  { name: 'jurisdiction', meaning: 'The country, as two capital letters such as DE.' },
  {
    name: 'consentExpiresOn',
    meaning: 'The last day of consent, as year-month-day such as 2028-12-31.',
  },
  {
    name: 'teamId',
    meaning: (
      <>
        <Code>team-north</Code> or <Code>team-south</Code>. A client cannot change teams later.
      </>
    ),
  },
];

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-[0.9em] font-medium">{children}</code>;
}

const ENCODING_ADVICE =
  'Letters such as ü cannot be read, because the file was not saved as UTF-8. Open the file as you received it in a spreadsheet and save it once as “CSV UTF-8”, which corrects all of them. In Excel, that is a file type under “Save As”. If the letters are wrong there too, ask whoever sent it to save it again as “CSV UTF-8”.';

const HEADER_ADVICE =
  'The other lines were not checked yet. Is it a CSV file? Open the file as you received it in a spreadsheet and save it as “CSV UTF-8”, or ask whoever sent it to do that. Or start from the empty template above.';

const DATE_ADVICE =
  'A spreadsheet may rewrite dates. Before you save, make sure that every date reads like 2028-12-31: give the column consentExpiresOn the date format yyyy-mm-dd.';

function FileRules() {
  return (
    <>
      <p>The first line always has the same names. Below it, each client has a line of its own:</p>
      <pre className="rounded-lg bg-page px-4 py-3 font-mono text-sm whitespace-pre-wrap">
        {[HEADER, EXAMPLE].map((line) => (
          <code key={line} className="block pl-4 -indent-4 wrap-anywhere">
            <BrokenAtCommas text={line} />
          </code>
        ))}
      </pre>
      <p>
        The values are separated by commas, as here, or by semicolons, as some spreadsheets do. The
        first line shows which, and the whole file has to use the same.
      </p>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr] sm:gap-y-2">
        {columns.map(({ name, meaning }) => (
          <div key={name} className="sm:contents">
            <dt>
              <Code>{name}</Code>
            </dt>
            <dd className="text-quiet">{meaning}</dd>
          </div>
        ))}
      </dl>
      <p>
        A line replaces the client’s name, country and consent, so give all of them, also when only
        one has changed.
      </p>
      <p>{DATE_ADVICE} Then save the file as “CSV UTF-8”.</p>
      <p>
        A file can have up to 1,000 clients. It is imported as a whole or not at all: if any line is
        wrong, nothing changes, and you see every wrong line here.
      </p>
      <div className="flex flex-wrap gap-x-6">
        <SaveLink fileName="clients-template.csv" csv={`${HEADER}\n`}>
          Save an empty template
        </SaveLink>
        <SaveCurrentClients />
      </div>
    </>
  );
}

function SaveCurrentClients() {
  const { data: clients, isError } = useClients();
  if (!clients) {
    return isError ? (
      <p className="py-2 text-quiet">
        The current clients could not be loaded, so they cannot be saved.
      </p>
    ) : null;
  }
  if (clients.length === 0) return null;
  return (
    <>
      <SaveLink fileName="clients.csv" csv={writeClientFile(clients)}>
        Save the current clients as a file
      </SaveLink>
      {clients.length > MAX_CLIENTS && (
        <p className="w-full text-quiet">
          It has more than 1,000 clients. Delete the lines that you do not change before you import
          it.
        </p>
      )}
    </>
  );
}

function SaveLink({
  fileName,
  csv,
  children,
}: {
  fileName: string;
  csv: string;
  children: string;
}) {
  return (
    <a
      download={fileName}
      href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
      className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4 md:min-h-10"
    >
      {children}
    </a>
  );
}

/** On a phone a line of the file goes on below, between two values and not inside one. */
function BrokenAtCommas({ text }: { text: string }) {
  return text.split(/(?<=,)/).map((value) => (
    <Fragment key={value}>
      <span className="whitespace-nowrap">{value}</span>
      <wbr />
    </Fragment>
  ));
}

/** What is wrong with the header. Only the header itself is kept from breaking inside a name. */
function HeaderMessage({ text }: { text: string }) {
  return text.split(HEADER).map((words, index) => (
    <Fragment key={words}>
      {index > 0 && <BrokenAtCommas text={HEADER} />}
      {visibleText(words)}
    </Fragment>
  ));
}

interface FilePickerProps {
  ref: Ref<HTMLInputElement>;
  file: File | null;
  problem: string | undefined;
  isDisabled: boolean;
  onChoose: (files: readonly File[]) => void;
}

/** A file field that shows the chosen file itself, because the browser's own text cannot follow a drop. */
function FilePicker({ ref, file, problem, isDisabled, onChoose }: FilePickerProps) {
  const [isOver, setIsOver] = useState(false);

  const drag = (event: DragEvent) => {
    event.preventDefault(); // which allows the drop
    setIsOver(!isDisabled);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault(); // else the browser opens the file
    setIsOver(false);
    const files = Array.from(event.dataTransfer.files);
    if (!isDisabled && files.length > 0) onChoose(files);
  };

  return (
    <div className="w-full">
      {/* Always there, because a screen reader ignores a live region that arrives filled. */}
      <span aria-live="assertive" className="sr-only">
        {problem}
      </span>
      <FieldFrame label="CSV file with the clients" error={problem}>
        {(control) => (
          <div
            onDragOver={drag}
            onDragLeave={() => setIsOver(false)}
            onDrop={drop}
            className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border-2 border-dashed p-4 sm:p-6 ${
              isOver ? 'border-accent bg-accent-soft' : 'border-line-strong'
            }`}
          >
            <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line-strong bg-surface px-4 font-medium hover:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-50 max-sm:w-full md:min-h-10">
              <input
                {...control}
                ref={ref}
                type="file"
                accept=".csv,text/csv"
                disabled={isDisabled}
                onChange={({ target }) => {
                  const files = Array.from(target.files ?? []);
                  target.value = ''; // else choosing the same file again, repaired, is no change
                  if (files.length > 0) onChoose(files);
                }}
                className="sr-only"
              />
              {file ? 'Choose another file' : 'Choose a file'}
            </label>
            <output className="min-w-0 max-sm:w-full">
              {file ? (
                <>
                  <bdi className="font-medium wrap-anywhere">{visibleText(file.name)}</bdi>{' '}
                  <span className="text-quiet">({sizeWords(file.size)})</span>
                </>
              ) : (
                <span className="text-quiet">
                  <span className="max-sm:hidden">or drop it here</span>
                  <span className="sm:hidden">No file chosen yet</span>
                </span>
              )}
            </output>
          </div>
        )}
      </FieldFrame>
    </div>
  );
}

/** `312 bytes`, `1.5 kB` or `2.3 MB`. */
function sizeWords(bytes: number): string {
  const inUnit = (value: number, unit: string, unitDisplay: 'short' | 'long') =>
    new Intl.NumberFormat('en-GB', {
      style: 'unit',
      unit,
      unitDisplay,
      maximumFractionDigits: 1,
    }).format(value);
  if (bytes < 1024) return inUnit(bytes, 'byte', 'long');
  if (bytes < 1024 * 1024) return inUnit(bytes / 1024, 'kilobyte', 'short');
  return inUnit(bytes / (1024 * 1024), 'megabyte', 'short');
}

interface ImportOutcomeProps {
  run: ImportRun;
  /** Nothing else was chosen since, so an import of unknown outcome can go again at once. */
  isStillChosen: boolean;
  ref: Ref<HTMLDivElement>;
}

function ImportOutcome({ run, isStillChosen, ref }: ImportOutcomeProps) {
  const { data, error, variables: upload } = run;
  if (!upload) return null;
  const name = quotedName(upload.file);
  if (data) return <Imported result={data} changes={upload.changes} name={name} ref={ref} />;
  if (!error) return null;

  if (isOutcomeUnknown(error)) {
    return (
      <Notice
        ref={ref}
        tabIndex={-1}
        kind="warning"
        title="It is not known whether the clients were imported"
      >
        {`No clear answer came back for ${name}. Check your connection and `}
        {isStillChosen
          ? 'press Import again. The file is still chosen, and '
          : `choose ${name} again to import it once more: `}
        importing the same file twice does no harm. If the first try worked, its clients are then
        already as in the file.
      </Notice>
    );
  }
  const errors = importErrors(error);
  const isEncodingWrong = errors.some(({ message }) =>
    message.includes('has unreadable characters'),
  );
  const isDateWrong = errors.some(({ message }) =>
    /consentExpiresOn .* is not a date/.test(message),
  );
  const isFirstLineWrong = isHeaderWrong(errors);
  return (
    <div className="grid gap-4">
      <Notice ref={ref} tabIndex={-1} kind="danger" title={`${name} was not imported`}>
        <p>{failureWords(error)}</p>
        {isEncodingWrong && <p className="mt-2">{ENCODING_ADVICE}</p>}
        {isFirstLineWrong && <p className="mt-2">{HEADER_ADVICE}</p>}
        {(isEncodingWrong || isFirstLineWrong || isDateWrong) && (
          <p className="mt-2">{DATE_ADVICE}</p>
        )}
      </Notice>
      {errors.length > 0 && <WrongLines errors={errors} />}
    </div>
  );
}

/** The refusal of a file that was not sent, because its letters are certain to be refused. */
function UnreadableLetters({ file }: { file: File }) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => notice.current?.focus(), []);
  return (
    <div className="wrap-anywhere">
      <Notice
        ref={notice}
        tabIndex={-1}
        kind="danger"
        title={`${quotedName(file)} was not imported`}
      >
        <p>Nothing was imported, and the lines were not checked yet.</p>
        <p className="mt-2">{ENCODING_ADVICE}</p>
        <p className="mt-2">{DATE_ADVICE}</p>
      </Notice>
    </div>
  );
}

/** Line 1 is the header, and when it is wrong, the API reads no further. */
function isHeaderWrong(errors: readonly ImportLineError[]): boolean {
  return errors[0]?.line === 1;
}

interface ImportedProps {
  result: ImportResult;
  changes: Changes | null;
  name: string;
  ref: Ref<HTMLDivElement>;
}

function Imported({ result: { created, updated }, changes, name, ref }: ImportedProps) {
  if (created + updated === 0) {
    return (
      <Notice ref={ref} tabIndex={-1} kind="warning" title={`${name} has no clients`}>
        There is only the first line with the names of the columns, so nothing has changed. Add a
        line for each client, save the file and choose it again.
      </Notice>
    );
  }
  // The API only counts. When its numbers differ, the preview was out of date and names nobody.
  const confirmed =
    changes?.added.length === created && changes.changed.length + changes.unchanged === updated
      ? changes
      : null;
  const changedCount = confirmed ? confirmed.changed.length : updated;
  return (
    <>
      <Notice
        ref={ref}
        tabIndex={-1}
        kind="success"
        title="The clients were imported"
        action={
          <ButtonLink kind="secondary" to="/clients">
            See the clients
          </ButtonLink>
        }
      >
        {`${clientsWere(created, 'new')} added. ${clientsWere(changedCount, 'existing')} updated. The file was ${name}.`}
      </Notice>
      {confirmed ? (
        <ImportedClients changes={confirmed} />
      ) : (
        <p>
          Someone else imported clients at the same time, so this page cannot name the ones that
          your file added. Look for them in the list of clients.
        </p>
      )}
    </>
  );
}

function ImportedClients({ changes }: { changes: Changes }) {
  const { added, changed, unchanged } = changes;
  return (
    <Section title="What the file did">
      {added.length + changed.length > 0 && <ChangeList changes={changes} />}
      {unchanged > 0 && (
        <p className="text-quiet">
          {`${countOf(unchanged, 'client was', 'clients were')} already as in the file.`}
        </p>
      )}
    </Section>
  );
}

function clientsWere(count: number, kind: string): string {
  if (count === 0) return `No ${kind} client was`;
  if (count === 1) return `1 ${kind} client was`;
  return `${count.toLocaleString('en-GB')} ${kind} clients were`;
}

function WrongLines({ errors }: { errors: readonly ImportLineError[] }) {
  const isHeaderMessage = isHeaderWrong(errors);
  return (
    <Section title="What to correct">
      <p className="text-quiet">
        Line 1 is the one with the names of the columns. When everything is corrected, save the file
        and choose it again above.
      </p>
      <table className="w-full text-left">
        <thead className="text-sm text-quiet">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium whitespace-nowrap">
              Line
            </th>
            <th scope="col" className="w-full py-2 font-medium">
              What is wrong
            </th>
          </tr>
        </thead>
        <tbody>
          {errors
            .toSorted((a, b) => a.line - b.line)
            .map(({ line, message }) => (
              <tr key={line} className="border-t border-line align-top">
                <th scope="row" className="py-2 pr-4 font-semibold whitespace-nowrap tabular-nums">
                  {line}
                </th>
                <td className="py-2">
                  {isHeaderMessage ? <HeaderMessage text={message} /> : visibleText(message)}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </Section>
  );
}
