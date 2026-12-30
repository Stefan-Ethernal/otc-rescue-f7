import type { Case, CaseEvent, CaseEventType, User } from '@otc/contract';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { api, ApiFailure, isRefusal } from '../lib/api';
import { formatMoney } from '../lib/format';
import { pendingCasesKey, useReloadOnFocus } from '../lib/queries';
import { HOME } from '../lib/return-to';
import { useSession } from '../lib/session';
import { caseShape } from '../lib/shapes';
import { failureWords, teamName } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { Notice } from '../ui/notice';
import { Page, Section } from '../ui/page';
import { Skeleton } from '../ui/skeleton';
import { StatusBadge } from '../ui/status-badge';
import { ActionDialog, actionTexts, doneWords } from './case/action-dialog';
import { allowedActions, type CaseAction, whyNot } from './case/allowed-actions';
import { CaseFacts, tradeWords } from './case/case-facts';
import { CaseHistory, eventWords, TypedText } from './case/case-history';

const caseKey = (id: string) => ['case', id];
const casePath = (id: string) => `/api/cases/${encodeURIComponent(id)}`;

function useCase(id: string): UseQueryResult<Case> {
  const query = useQuery({
    queryKey: caseKey(id),
    queryFn: () => api(casePath(id), caseShape),
  });
  useReloadOnFocus(query.refetch);
  return query;
}

export default function CaseDetails() {
  const { caseId = '' } = useParams();
  const { user } = useSession();
  const query = useCase(caseId);
  const isNew = useJustCreated();
  /** Each new try leads back to the heading, because the button that asked for it goes away. */
  const [tries, setTries] = useState(0);
  const { data, error } = query;

  if (error instanceof ApiFailure && error.status === 404) return <CaseNotFound id={caseId} />;
  return (
    <Page title={caseId} focusKey={tries}>
      {data ? (
        <CaseView c={data} user={user} query={query} isNew={isNew} />
      ) : error ? (
        <Notice
          kind="danger"
          title="The case cannot be loaded"
          action={
            <Button
              kind="secondary"
              onClick={() => {
                setTries(tries + 1);
                void query.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          {failureWords(error)}
        </Notice>
      ) : (
        <Skeleton label="Loading the case" lines={5} />
      )}
    </Page>
  );
}

/** The same for an unknown number and a case of the other team. */
function CaseNotFound({ id }: { id: string }) {
  const { user } = useSession();
  const where = user.role === 'ADMIN' ? '' : ' among the cases of your team';
  return (
    <Page
      title="Case not found"
      lead={
        <span className="wrap-anywhere">
          {`There is no ${id}${where}. The number in the link may be wrong.`}
        </span>
      }
    >
      <div>
        <ButtonLink to={HOME}>Go to the cases</ButtonLink>
      </div>
    </Page>
  );
}

const justCreatedState = z.object({ justCreated: z.literal(true) });

/** Whether the person comes from creating this case. A reload no longer knows it. */
function useJustCreated(): boolean {
  const location = useLocation();
  const { pathname, search, hash } = location;
  const state: unknown = location.state;
  const navigate = useNavigate();
  const [isNew] = useState(() => justCreatedState.safeParse(state).success);
  const hasState = state !== null;
  useEffect(() => {
    if (hasState) void navigate(pathname + search + hash, { replace: true, state: null });
  }, [hash, hasState, navigate, pathname, search]);
  return isNew;
}

const ACTIONS_ID = 'actions';

interface CaseViewProps {
  c: Case;
  user: User;
  query: UseQueryResult<Case>;
  isNew: boolean;
}

function CaseView({ c, user, query, isNew }: CaseViewProps) {
  const { attempt, start, type, send, leave } = useAttempt(c, query);
  const actions = allowedActions(user, c);
  const reason = whyNot(user, c);
  const isAsking =
    attempt !== null &&
    (attempt.phase === 'sending' ||
      // When the case has moved on under the dialog, the page says what happened instead.
      (attempt.phase === 'open' && actions.includes(attempt.action)));
  const hasOutcome = attempt !== null && !isAsking;
  const news = attempt ? c.events.slice(attempt.seen.events.length) : [];
  const hasPanel = actions.length > 0 || reason !== null;

  return (
    <>
      {hasOutcome && <Outcome attempt={attempt} c={c} user={user} news={news} query={query} />}
      {query.isError && !(hasOutcome && news.length === 0) && <OutOfDate query={query} />}
      {isNew && attempt === null && c.events.length === 1 && <Created c={c} />}
      <Standing c={c} user={user} />
      <div
        className={`grid items-start gap-6 ${hasPanel ? 'lg:grid-cols-[minmax(0,1fr)_20rem]' : ''}`}
      >
        <CaseFacts c={c} />
        {hasPanel && (
          <div id={ACTIONS_ID} tabIndex={-1} className="rounded-xl lg:row-span-2">
            <Section title={actions.length > 0 ? 'What you can do' : 'Who can act'}>
              {reason && <p>{reason}</p>}
              {actions.map((action) => (
                <ActionButton key={action} action={action} onPress={() => start(action)} />
              ))}
            </Section>
          </div>
        )}
        <CaseHistory events={c.events} />
      </div>
      {isAsking && (
        <ActionDialog
          action={attempt.action}
          c={c}
          news={news}
          text={attempt.text}
          onText={type}
          isSending={attempt.phase === 'sending'}
          failure={attempt.failure}
          onSend={() => void send()}
          onClose={leave}
        />
      )}
    </>
  );
}

function ActionButton({ action, onPress }: { action: CaseAction; onPress: () => void }) {
  const { name, purpose, isDestructive } = actionTexts[action];
  return (
    <div className="grid gap-1.5">
      <Button kind={isDestructive ? 'secondary' : 'primary'} onClick={onPress}>
        {name}
      </Button>
      <p className="text-sm text-quiet">{purpose}</p>
    </div>
  );
}

/** One try to act on the case, from opening the dialog to what became of it. */
interface Attempt {
  readonly action: CaseAction;
  /** The case as it was when the dialog opened. */
  readonly seen: Case;
  /** The reason or the reference, kept until it has counted. */
  readonly text: string;
  readonly phase: 'open' | 'sending' | 'closed';
  /** Why the last sending did not succeed, or `null`. */
  readonly failure: unknown;
}

function bodyOf({ action, text }: Attempt): Record<string, string> {
  if (action === 'approve') return {};
  if (action === 'settle') return { reference: text };
  return text.trim() === '' ? {} : { reason: text };
}

function useAttempt(c: Case, { refetch }: UseQueryResult<Case>) {
  const client = useQueryClient();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const change = (part: Partial<Attempt>) => setAttempt((last) => last && { ...last, ...part });

  const send = async () => {
    if (attempt === null || attempt.phase === 'sending') return;
    change({ phase: 'sending', failure: null });
    try {
      const init = { method: 'POST', json: bodyOf(attempt) };
      const answer = await api(`${casePath(c.id)}/${attempt.action}`, caseShape, init);
      // An answer that is still on its way is older than this one.
      await client.cancelQueries({ queryKey: caseKey(c.id) });
      client.setQueryData(caseKey(c.id), answer);
      change({ phase: 'closed' });
    } catch (failure) {
      const isConflict = failure instanceof ApiFailure && failure.status === 409;
      if (isConflict) await refetch();
      else if (!isRefusal(failure)) void refetch(); // it may have counted
      change({ phase: isConflict ? 'closed' : 'open', failure });
      // The client's consent may be what has changed.
      void client.invalidateQueries({ queryKey: ['clients'] });
    }
    void client.invalidateQueries({ queryKey: pendingCasesKey });
  };

  const leave = () => {
    if (attempt?.phase === 'sending') return;
    if (attempt === null || attempt.failure === null || isRefusal(attempt.failure)) {
      setAttempt(null);
      return;
    }
    change({ phase: 'closed' });
    void refetch();
  };

  return {
    attempt,
    start: (action: CaseAction) =>
      setAttempt({ action, seen: c, text: '', phase: 'open', failure: null }),
    type: (text: string) => change({ text }),
    send,
    leave,
  };
}

const eventOf: Record<CaseAction, CaseEventType> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  settle: 'SETTLED',
  cancel: 'CANCELLED',
};

interface OutcomeProps {
  attempt: Attempt;
  c: Case;
  user: User;
  /** What happened to the case since the dialog opened. */
  news: readonly CaseEvent[];
  query: UseQueryResult<Case>;
}

/** Says what became of an action, going by the history of the case and not by the answer alone. */
function Outcome({ attempt, c, user, news, query }: OutcomeProps) {
  const { action, text, failure } = attempt;
  const mine = news.findIndex(({ type, by }) => type === eventOf[action] && by.id === user.id);
  if (mine >= 0) {
    return (
      <FocusedNotice kind="success" title={`You ${doneWords[action]} the case`}>
        {news.slice(0, mine).map((event) => (
          <p key={event.type}>{`${didWords(event)} before that.`}</p>
        ))}
        <p>{afterwards(action, c)}</p>
      </FocusedNotice>
    );
  }
  const typed = text.trim() !== '' && (
    <p>
      {'You had typed: '}
      <TypedText>{text}</TypedText>
    </p>
  );
  if (news.length > 0) {
    return (
      <FocusedNotice kind="warning" title={`You did not ${action} the case`}>
        <p>{`Somebody was faster: ${news.map(didWords).join(', then ')}.`}</p>
        {allowedActions(user, c).includes(action) && (
          <p>{`You can still ${action} it, if that is right now.`}</p>
        )}
        {typed}
      </FocusedNotice>
    );
  }
  const isConflict = isRefusal(failure);
  const done = doneWords[action];
  if (query.isError) {
    const title = isConflict
      ? 'The case has changed, but cannot be loaded'
      : `It is not certain whether the case was ${done}`;
    return (
      <FocusedNotice kind="warning" title={title} action={<LoadAgain query={query} />}>
        <p>{`${failureWords(query.error)} Below is the case as it was before.`}</p>
        {typed}
      </FocusedNotice>
    );
  }
  if (query.isFetching) {
    return (
      <FocusedNotice kind="info" title={`Checking whether the case was ${done}…`}>
        <p>Below is the case as it was before.</p>
      </FocusedNotice>
    );
  }
  return (
    <FocusedNotice kind="warning" title={`The case has not been ${done} so far`}>
      <p>{`${isConflict ? `${failureWords(failure)} ` : ''}The case was just loaded again. If you still want to ${action} it, do it once more.`}</p>
      {typed}
    </FocusedNotice>
  );
}

function didWords({ type, by }: CaseEvent): string {
  return `${by.name} ${eventWords[type]} it`;
}

/** What comes after the action has counted, as the case is now. */
function afterwards(action: CaseAction, c: Case): string {
  switch (action) {
    case 'approve':
      return c.status === 'APPROVED'
        ? `The trade can go ahead at ${c.deskName}. When it is done, settle the case with the reference.`
        : 'The history shows what has happened since.';
    case 'reject':
      return `${c.createdBy.name} can read your reason here. Nothing more has to be done.`;
    case 'settle':
      return 'The reference is in the history. Nothing more has to be done.';
    case 'cancel':
      return 'The trade does not go ahead. Nothing more has to be done.';
  }
}

interface FocusedNoticeProps {
  kind: 'info' | 'success' | 'warning';
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

/** Takes the focus, because the button that it answers may be gone. */
function FocusedNotice(props: FocusedNoticeProps) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => notice.current?.focus(), []);
  return <Notice {...props} ref={notice} tabIndex={-1} />;
}

function LoadAgain({ query }: { query: UseQueryResult<Case> }) {
  return (
    <Button
      kind="secondary"
      busy={query.isFetching}
      busyText="Loading…"
      onClick={() => void query.refetch()}
    >
      Try again
    </Button>
  );
}

function OutOfDate({ query }: { query: UseQueryResult<Case> }) {
  return (
    <Notice
      kind="warning"
      title="What you see may be out of date"
      action={<LoadAgain query={query} />}
    >
      {`The case could not be loaded again. ${query.error ? failureWords(query.error) : ''}`}
    </Notice>
  );
}

function Created({ c }: { c: Case }) {
  return (
    <Notice kind="success" title="The case is created">
      {c.status === 'PENDING'
        ? `Its number is ${c.id}. An approver of team ${teamName(c.teamId)} has to decide on it now.`
        : `Its number is ${c.id}. No approval was needed: the trade can go ahead.`}
    </Notice>
  );
}

/** On top of everything: what the case is about, where it stands, and who has to act. */
function Standing({ c, user }: { c: Case; user: User }) {
  const { headline, detail } = standingOf(c, user);
  return (
    <Section>
      <div>
        <p className="text-xl font-semibold tabular-nums">{tradeWords(c)}</p>
        <p className="mt-1 break-words text-quiet">{`For ${c.clientName}, at ${c.deskName}`}</p>
      </div>
      <div className="grid gap-2 border-t border-line pt-4">
        <StatusBadge status={c.status} />
        <h2 className="text-lg font-semibold">{headline}</h2>
        <div className="max-w-prose">{detail}</div>
        {allowedActions(user, c).length > 0 && <LinkToActions />}
      </div>
    </Section>
  );
}

/** On a phone the actions are far below, after the facts to decide by. */
function LinkToActions() {
  return (
    <a
      href={`#${ACTIONS_ID}`}
      onClick={(event) => {
        event.preventDefault(); // the address stays as it is, because people send it around
        document.getElementById(ACTIONS_ID)?.focus();
      }}
      className="justify-self-start py-2 font-medium text-accent underline underline-offset-4 lg:hidden"
    >
      Go to what you can do
    </a>
  );
}

function standingOf(c: Case, user: User): { headline: string; detail: ReactNode } {
  const team = `team ${teamName(c.teamId)}`;
  const last = c.events.at(-1);
  const who = last?.by.name ?? 'Somebody';
  const limit = formatMoney('500000.00', c.currency);
  switch (c.status) {
    case 'PENDING': {
      const isOwn = user.id === c.createdBy.id;
      return {
        headline: allowedActions(user, c).includes('approve')
          ? 'Your decision is needed: approve or reject'
          : `Next: ${isOwn && user.role === 'APPROVER' ? 'another' : 'an'} approver of ${team} decides`,
        detail: `Amounts above ${limit} need an approval. Until then the trade must not go ahead.`,
      };
    }
    case 'APPROVED': {
      const approval = c.events.find(({ type }) => type === 'APPROVED');
      return {
        headline: `Next: the trade is done at ${c.deskName}, then settled here`,
        detail: `${approval ? `${approval.by.name} approved it.` : `No approval was needed, because the amount is not above ${limit}.`} Once there is a reference of the settlement, any trader or approver of ${team} can settle the case.`,
      };
    }
    case 'SETTLED':
      return { headline: `${who} settled this case`, detail: 'It is finished. This is final.' };
    case 'REJECTED':
      return {
        headline: `${who} rejected this case`,
        detail: (
          <>
            {last?.note && (
              <p>
                {'Reason: '}
                <TypedText>{last.note}</TypedText>
              </p>
            )}
            <p className="mt-1 text-quiet">
              The trade does not go ahead. This is final: to try again, create a new request.
            </p>
          </>
        ),
      };
    case 'CANCELLED':
      return {
        headline: `${who} cancelled this case`,
        detail: 'The trade does not go ahead. This is final: to try again, create a new request.',
      };
  }
}
