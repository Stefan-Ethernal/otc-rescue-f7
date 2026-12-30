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
import { api, ApiFailure, importErrors, isRefusal } from '../lib/api';
import { importResultShape } from '../lib/shapes';
import { failureWords } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { FieldFrame } from '../ui/field';
import { Notice } from '../ui/notice';
import { Page, Section } from '../ui/page';

const HEADER = 'id,name,jurisdiction,consentExpiresOn,teamId';
const EXAMPLE = 'client-90,Marlow Trading,DE,2028-12-31,team-north';
/** What the API accepts, which it calls 5 MB. */
const MAX_BYTES = 5 * 1024 * 1024;

const IMPORT = ['import-clients'];

type ImportRun = MutationState<ImportResult, Error, File>;

/** Imports a file. The clients are loaded anew however it ends, also when the page is left meanwhile. */
function useImport() {
  const queries = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: IMPORT,
    mutationFn: (csv: File) =>
      api('/api/clients/import', importResultShape, { method: 'POST', csv }),
    onSettled: () => queries.invalidateQueries({ queryKey: ['clients'] }),
    gcTime: Infinity, // so that the result is still there for someone who comes back to the page
  });
  return (file: File) => {
    // Asked here, because a second press can come before the page has changed.
    if (queries.isMutating({ mutationKey: IMPORT }) === 0) mutate(file);
  };
}

/** The last import since signing in, also one that was started before the page was left. */
function useLastImport(): ImportRun | undefined {
  return useMutationState<ImportRun>({ filters: { mutationKey: IMPORT } }).at(-1);
}

/** Without an answer that says so, nobody knows whether the clients were imported. */
function isOutcomeUnknown(error: Error): boolean {
  return !isRefusal(error) && !isUnreadableFile(error);
}

function isUnreadableFile(error: Error): boolean {
  return error instanceof ApiFailure && error.code === 'UNREADABLE_FILE';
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
    return { file: null, problem: `“${file.name}” is empty. Choose a file with clients in it.` };
  }
  if (file.size > MAX_BYTES) {
    const problem = `“${file.name}” is larger than 5 MB, which is the limit. Choose a smaller file.`;
    return { file: null, problem };
  }
  return { file };
}

/** The file of the last import that is still of use: it is on its way, or may have to go again. */
function fileToKeep(run: ImportRun | undefined): File | null {
  if (!run?.variables) return null;
  const isKept = run.status === 'pending' || (run.error !== null && isOutcomeUnknown(run.error));
  return isKept ? run.variables : null;
}

export default function Import() {
  const lastImport = useLastImport();
  const startImport = useImport();
  const [choice, setChoice] = useState<Choice | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const result = useFocusOnResult(lastImport);

  const isRunning = lastImport?.status === 'pending';
  const file = choice ? choice.file : fileToKeep(lastImport);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (file) {
      startImport(file);
      setChoice(null);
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
            isDisabled={isRunning}
            onChoose={(files) => setChoice(choiceOf(files))}
          />
          <Button type="submit" busy={isRunning} busyText="Importing…" className="max-sm:w-full">
            Import
          </Button>
        </form>
      </Section>
      {lastImport && (
        // The name of a file can be long and without a space. The margin counts when the result gets the
        // focus: the page then scrolls on until the first wrong lines are in sight, too.
        <div className="wrap-anywhere **:[[tabindex]]:scroll-mb-[45vh]">
          <ImportOutcome key={lastImport.submittedAt} run={lastImport} ref={result} />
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
      'The code of the client. An id from the list of clients changes that client, a new one adds a client.',
  },
  { name: 'name', meaning: 'The name of the client. Put it in "quotes" if it contains a comma.' },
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

function FileRules() {
  return (
    <>
      <p>The first line is always the same. Below it, each client has a line of its own:</p>
      <pre className="rounded-lg bg-page px-4 py-3 font-mono text-sm whitespace-pre-wrap">
        {[HEADER, EXAMPLE].map((line) => (
          <code key={line} className="block pl-4 -indent-4 wrap-anywhere">
            <BrokenAtCommas text={line} />
          </code>
        ))}
      </pre>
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
        A file can have up to 1,000 clients. It is imported as a whole or not at all: if any line is
        wrong, nothing changes, and you see every wrong line here.
      </p>
      <div>
        <a
          download="clients-template.csv"
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(`${HEADER}\n`)}`}
          className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4 md:min-h-10"
        >
          Save an empty template
        </a>
      </div>
    </>
  );
}

/** On a phone a line of the file goes on below, between two values and not inside one. */
function BrokenAtCommas({ text }: { text: string }) {
  return text.split(/(?<=,)/).map((value) => (
    <Fragment key={value}>
      {value}
      <wbr />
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
                  <span className="font-medium wrap-anywhere">{file.name}</span>{' '}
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
  ref: Ref<HTMLDivElement>;
}

function ImportOutcome({ run: { data, error, variables: file }, ref }: ImportOutcomeProps) {
  const name = `“${file?.name}”`;
  if (data) return <Imported result={data} name={name} ref={ref} />;
  if (!error) return null;

  if (isUnreadableFile(error)) {
    return (
      <Notice ref={ref} tabIndex={-1} kind="warning" title={`${name} was not sent`}>
        {failureWords(error)}
      </Notice>
    );
  }
  if (isOutcomeUnknown(error)) {
    return (
      <Notice
        ref={ref}
        tabIndex={-1}
        kind="warning"
        title="It is not known whether the clients were imported"
      >
        No clear answer came back for {name}. Check your connection and press Import again. The file
        is still chosen, and importing the same file twice does no harm.
      </Notice>
    );
  }
  const errors = importErrors(error);
  return (
    <div className="grid gap-4">
      <Notice ref={ref} tabIndex={-1} kind="danger" title={`${name} was not imported`}>
        <p>{failureWords(error)}</p>
        {isHeaderWrong(errors) && (
          <p className="mt-2">
            Is it a CSV file? In a spreadsheet program, save the table as “CSV UTF-8”, with commas
            between the values. Or start from the empty template above.
          </p>
        )}
      </Notice>
      {errors.length > 0 && <WrongLines errors={errors} />}
    </div>
  );
}

/** Line 1 is the header, and when it is wrong, the API reads no further. */
function isHeaderWrong(errors: readonly ImportLineError[]): boolean {
  return errors[0]?.line === 1;
}

interface ImportedProps {
  result: ImportResult;
  name: string;
  ref: Ref<HTMLDivElement>;
}

function Imported({ result: { created, updated }, name, ref }: ImportedProps) {
  if (created + updated === 0) {
    return (
      <Notice ref={ref} tabIndex={-1} kind="warning" title={`${name} has no clients`}>
        There is only the first line with the names of the columns, so nothing has changed. Add a
        line for each client, save the file and choose it again.
      </Notice>
    );
  }
  return (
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
      {`${clientsWere(created, 'new')} added. ${clientsWere(updated, 'existing')} updated. The file was ${name}.`}
    </Notice>
  );
}

function clientsWere(count: number, kind: string): string {
  if (count === 0) return `No ${kind} client was`;
  if (count === 1) return `1 ${kind} client was`;
  return `${count.toLocaleString('en-GB')} ${kind} clients were`;
}

function WrongLines({ errors }: { errors: readonly ImportLineError[] }) {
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
                <td className="py-2">{message}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </Section>
  );
}
