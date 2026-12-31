import type { CasePage, User } from '@otc/contract';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { useDesks } from '../lib/queries';
import { umlautAdvice } from '../lib/search';
import { useSession } from '../lib/session';
import { casePageShape } from '../lib/shapes';
import { failureWords, teamName } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { Notice } from '../ui/notice';
import { Page } from '../ui/page';
import { Pagination } from '../ui/pagination';
import { Skeleton } from '../ui/skeleton';
import { CaseFilters } from './cases/case-filters';
import { CaseTable } from './cases/case-table';
import {
  addressOf,
  type CaseList,
  EVERY_CASE,
  exportPath,
  isNarrowed,
  isWellFormed,
  listPath,
  readList,
} from './cases/list-address';
import { saveExport } from './cases/save-export';

export default function Cases() {
  const { user } = useSession();
  const navigate = useNavigate();
  const list = listFor(user, useLocation().search);
  const desks = useDesks();
  const cases = useCases(list);
  const summary = useRef<HTMLOutputElement>(null);

  const isUnknownDesk = !!desks.data && !!list.deskId && !desks.data.some(isDesk(list.deskId));
  useRepairedAddress(list, isUnknownDesk);

  // An empty answer says nothing yet while the desk of the address may be one that does not exist.
  const isDeskUnproven = list.deskId !== undefined && (desks.isPending || isUnknownDesk);
  const isSettled =
    cases.data !== undefined &&
    !cases.isPlaceholderData &&
    !(cases.data.total === 0 && isDeskUnproven);
  const total = isSettled ? cases.data.total : undefined;
  const isEmpty = total === 0 && !isNarrowed(list);

  const clear = () => {
    void navigate(addressOf(EVERY_CASE));
    summary.current?.focus(); // the button is about to go
  };
  // A notice goes when trying again has worked, and with it the button that has the focus.
  const focusSummary = () => summary.current?.focus();
  const desksProblem = useProblem(desks, 'desks', focusSummary);
  const casesProblem = useProblem(cases, listPath(list), focusSummary);

  return (
    <Page
      title="Cases"
      lead={<Lead user={user} />}
      focusKey={list.page}
      actions={
        user.role !== 'ADMIN' &&
        !isEmpty && (
          // On a phone the navigation has it in sight, and the cases need the room.
          <ButtonLink to="/cases/new" className="max-sm:hidden">
            New request
          </ButtonLink>
        )
      }
    >
      <div className="grid gap-5">
        <CaseFilters list={list} desks={desks.data} canOwn={user.role !== 'ADMIN'} />
        {desksProblem && !desks.data && (
          <Problem title="The names of the desks could not be loaded" {...desksProblem}>
            {cases.data && 'The list below still works, but you cannot choose a desk for it. '}
          </Problem>
        )}
        <Results
          list={list}
          summary={summary}
          data={cases.data}
          total={total}
          showsTeams={user.role === 'ADMIN'}
          onClear={clear}
        />
        {casesProblem && (
          <Problem
            title={cases.data ? 'This list may be out of date' : 'The cases could not be loaded'}
            {...casesProblem}
          />
        )}
        {cases.data ? (
          <Found data={cases.data} isSettled={isSettled} list={list} user={user} />
        ) : (
          !casesProblem && <Skeleton label="Loading the cases" lines={6} />
        )}
      </div>
    </Page>
  );
}

/** What the address means for this person. An administrator owns nothing, so asking for own cases would find none. */
function listFor(user: User, search: string): CaseList {
  const list = readList(search);
  return user.role === 'ADMIN' ? { ...list, mine: false } : list;
}

const isDesk =
  (deskId: string) =>
  ({ id }: { id: string }) =>
    id === deskId;

/** The list before stays while the next one loads. */
function useCases(list: CaseList) {
  const path = listPath(list);
  return useQuery({
    queryKey: ['cases', path],
    queryFn: () => api(path, casePageShape),
    placeholderData: keepPreviousData,
  });
}

/**
 * What went wrong with a query, and the way to try again. A query without an answer of its own
 * forgets its error while it is being repeated; it is kept here, so that the button in use does not
 * vanish. `asked` is what the query asks for now.
 */
function useProblem(query: UseQueryResult, asked: string, onSuccess: () => void) {
  const [last, setLast] = useState<{ asked: string; error: unknown } | null>(null);
  const isUnanswered = query.data === undefined || query.isPlaceholderData;
  const isRepeated = query.isFetching && isUnanswered && last?.asked === asked;
  const error = query.error ?? (isRepeated ? last.error : null);
  if (error === null) return null;
  const retry = async () => {
    setLast({ asked, error });
    if (!(await query.refetch()).isSuccess) return;
    setLast(null);
    onSuccess();
  };
  return { error, isRetrying: query.isFetching, onRetry: () => void retry() };
}

/** Takes out of the address what has no meaning, so that nobody sends it on. */
function useRepairedAddress(list: CaseList, isUnknownDesk: boolean): void {
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname, search } = location;
  const state: unknown = location.state;
  const meant = isUnknownDesk ? { ...list, deskId: undefined, page: 1 } : list;
  const isRight = isWellFormed(search, meant);
  const repaired = addressOf(meant);
  useEffect(() => {
    if (isRight) return;
    // The person may have moved on already, and the page is about to follow.
    if (window.location.pathname !== pathname || window.location.search !== search) return;
    void navigate(repaired, { replace: true, state });
  }, [isRight, navigate, pathname, repaired, search, state]);
}

function Lead({ user }: { user: User }) {
  const whose = user.teamId === null ? 'both teams' : `team ${teamName(user.teamId)}`;
  return `Each case is a trade that another desk takes over. Here are those of ${whose}, newest first. Open one to see its history${user.role === 'ADMIN' ? '' : ' and what you can do'}.`;
}

function countWords(total: number, list: CaseList, pageSize: number): string {
  const count = `${total} ${total === 1 ? 'case' : 'cases'}`;
  const matching = isNarrowed(list) ? `${count} ${total === 1 ? 'matches' : 'match'}` : count;
  const last = Math.ceil(total / pageSize);
  return last > 1 && list.page <= last ? `${matching}, page ${list.page} of ${last}` : matching;
}

interface ResultsProps {
  list: CaseList;
  summary: RefObject<HTMLOutputElement | null>;
  data: CasePage | undefined;
  /** How many cases the list has, once that is known. */
  total: number | undefined;
  /** The list says of each case which team it belongs to. The file cannot. */
  showsTeams: boolean;
  onClear: () => void;
}

/** What the list below has, and the way to take it along. */
function Results({ list, summary, data, total, showsTeams, onClear }: ResultsProps) {
  const { isSaving, outcome, save } = useSaving(list);
  const words =
    data && (total === undefined ? 'Loading the cases…' : countWords(total, list, data.pageSize));
  const canSave = data !== undefined && data.total > 0;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-h-11 flex-wrap items-center gap-x-3">
          {/* Always there, because a screen reader ignores a live region that arrives filled. */}
          <output ref={summary} tabIndex={-1} className="text-lg font-semibold empty:-mr-3">
            {words}
          </output>
          {isNarrowed(list) && (
            <Button kind="secondary" onClick={onClear}>
              Clear the filters
            </Button>
          )}
        </div>
        {canSave && (
          <div className="flex flex-wrap-reverse items-center gap-x-4 gap-y-2">
            <p id="file-hint" className="text-sm text-quiet">
              For a spreadsheet (CSV): all pages of this list, with the fee, the settled amount and
              the last note of each case{showsTeams && ', but without its team'}
            </p>
            <Button
              kind="secondary"
              busy={isSaving}
              busyText="Saving…"
              onClick={save}
              aria-describedby="file-hint"
            >
              {total === undefined
                ? 'Save this list as a file'
                : `Save ${total} ${total === 1 ? 'case' : 'cases'} as a file`}
            </Button>
          </div>
        )}
      </div>
      {outcome && 'error' in outcome && (
        <Notice kind="danger" title="No file was saved">
          {failureWords(outcome.error)}
        </Notice>
      )}
      {outcome && 'fileName' in outcome && (
        <Notice kind="success" title="The file is ready">
          {`Look for ${outcome.fileName} in the downloads of your browser.`}
        </Notice>
      )}
    </>
  );
}

type Outcome = { readonly path: string; readonly fileName: string } | { readonly error: unknown };

function useSaving(list: CaseList) {
  const path = exportPath(list);
  const [isSaving, setIsSaving] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const save = async () => {
    setIsSaving(true);
    setOutcome(null);
    try {
      setOutcome({ path, fileName: await saveExport(path) });
    } catch (error) {
      setOutcome({ error });
    }
    setIsSaving(false);
  };

  // Beside another list, the name of the file would seem to belong to that one.
  const isOfAnotherList = outcome !== null && 'path' in outcome && outcome.path !== path;
  return { isSaving, outcome: isOfAnotherList ? null : outcome, save: () => void save() };
}

interface FoundProps {
  data: CasePage;
  /** Whether `data` answers what the address asks for now. */
  isSettled: boolean;
  list: CaseList;
  user: User;
}

/** The cases, or why there are none. */
function Found({ data, isSettled, list, user }: FoundProps) {
  const { items, total, page, pageSize } = data;
  if (items.length === 0 && !isSettled) return <Skeleton label="Loading the cases" lines={6} />;
  if (total === 0 && isNarrowed(list)) return <NoMatch list={list} />;
  if (total === 0) return <NoCases user={user} />;

  // Until the answer is there, the numbers belong to the list before and the links to the next one.
  const pages = (
    <div inert={!isSettled}>
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        hrefOf={(target) => addressOf({ ...list, page: target })}
      />
    </div>
  );
  if (items.length === 0) {
    const last = Math.ceil(total / pageSize);
    return (
      <EmptyState title={`There is no page ${list.page}`} action={pages}>
        {`The list has become shorter, or the link is wrong. It has ${last} ${last === 1 ? 'page' : 'pages'} now.`}
      </EmptyState>
    );
  }
  return (
    <>
      <CaseTable cases={items} showTeam={user.role === 'ADMIN'} isOld={!isSettled} />
      {pages}
    </>
  );
}

function NoMatch({ list }: { list: CaseList }) {
  if (!list.mine) {
    return (
      <EmptyState title="No case matches">
        {`Change the search, the status or the desk, or clear the filters to see every case.${umlautAdvice(list.q)}`}
      </EmptyState>
    );
  }
  if (isNarrowed({ ...list, mine: false })) {
    return (
      <EmptyState title="None of your cases matches">
        {`Change the search, the status or the desk, untick “Only my cases” to look through those of your team too, or clear the filters to see every case.${umlautAdvice(list.q)}`}
      </EmptyState>
    );
  }
  return (
    <EmptyState title="No case belongs to you">
      The cases that you create or that somebody hands over to you are listed here. Untick “Only my
      cases” to see every case of your team.
    </EmptyState>
  );
}

function NoCases({ user }: { user: User }) {
  if (user.role === 'ADMIN') {
    return (
      <EmptyState title="There are no cases yet">
        Traders and approvers create them. Each one appears here at once.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title="There are no cases yet"
      action={<ButtonLink to="/cases/new">New request</ButtonLink>}
    >
      Start with a new request: enter the trade that failed, and see which desks can take it.
    </EmptyState>
  );
}

interface ProblemProps {
  title: string;
  error: unknown;
  isRetrying: boolean;
  onRetry: () => void;
  children?: ReactNode;
}

function Problem({ title, error, isRetrying, onRetry, children }: ProblemProps) {
  return (
    <Notice
      kind="danger"
      title={title}
      action={
        <Button kind="secondary" busy={isRetrying} busyText="Trying…" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {children}
      {failureWords(error)}
    </Notice>
  );
}
