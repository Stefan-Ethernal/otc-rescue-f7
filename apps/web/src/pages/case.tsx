import type { Case, CaseEventType, HandoverRequest, TeamMember, User } from '@otc/contract';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { readAmount } from '../lib/amount';
import { api, ApiFailure, isRefusal, NetworkFailure } from '../lib/api';
import { urgentWords } from '../lib/approval-words';
import {
  amountLeft,
  approvalsMissing,
  hasApproved,
  hasOwned,
  waitsFor,
} from '../lib/case-progress';
import { formatMoment, formatMoney } from '../lib/format';
import { pendingCasesKey, usePendingCases, useReloadOnFocus } from '../lib/queries';
import { HOME } from '../lib/return-to';
import { useSession } from '../lib/session';
import { caseShape } from '../lib/shapes';
import { failureWords, statusWords, teamName } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { Notice } from '../ui/notice';
import { Page, Section } from '../ui/page';
import { Skeleton } from '../ui/skeleton';
import { StatusBadge } from '../ui/status-badge';
import {
  ActionDialog,
  actionTexts,
  type Blocked,
  deedOf,
  doneWords,
  doWords,
  leftWords,
} from './case/action-dialog';
import { allowedActions, type CaseAction, isOpen, whyNot } from './case/allowed-actions';
import { CaseFacts, tradeWords, useCountingWords } from './case/case-facts';
import {
  CaseHistory,
  deedWords,
  handoverAt,
  type RecordedSettlement,
  settlementAt,
  TypedText,
} from './case/case-history';
import { CaseProgressPanel, SettlementList } from './case/case-progress-panel';
import { approvalsStayWords } from './case/handover-fields';

const caseKey = (id: string) => ['case', id];
const casePath = (id: string) => `/api/cases/${encodeURIComponent(id)}`;

function useCase(id: string): UseQueryResult<Case> {
  const query = useQuery({
    queryKey: caseKey(id),
    queryFn: () => api(casePath(id), caseShape),
    // How often the case was loaded counts too, and is not among what the query watches by itself.
    notifyOnChangeProps: 'all',
  });
  useReloadOnFocus(query.refetch);
  return query;
}

/** The form of a case number. Other text in an address is not repeated: it could pass for our words. */
const CASE_NUMBER = /^case-\d{4,}$/;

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
    <Page title={CASE_NUMBER.test(caseId) ? caseId : 'Case'} focusKey={tries}>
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
  const what = CASE_NUMBER.test(id) ? id : 'such case';
  const where = user.role === 'ADMIN' ? '' : ' among the cases of your team';
  return (
    <Page
      title="Case not found"
      lead={
        <span className="wrap-anywhere">
          {`There is no ${what}${where}. The number in the link may be wrong.`}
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
    if (!hasState) return;
    // The person may have gone back already, and the entry of another page is not ours to replace.
    if (window.location.pathname !== pathname) return;
    void navigate(pathname + search + hash, { replace: true, state: null });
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
  const { attempt, isUnresolved, start, change, send, leave } = useAttempt(c, user, query);
  // What was sent last may have counted, so nothing is offered before the case has been loaded.
  const actions = isUnresolved ? [] : allowedActions(user, c);
  const reason = isUnresolved
    ? 'Load the case again first. Then you see here what you can do.'
    : whyNot(user, c);
  const isAsking = attempt !== null && attempt.phase !== 'closed';
  const hasOutcome = attempt !== null && !isAsking;
  const isUncertain =
    hasOutcome &&
    query.isError &&
    (isUnresolved || isUnclear(attempt, indexOfOwn(attempt, c, user)));
  const hasPanel = actions.length > 0 || reason !== null;

  return (
    // Names and typed text may have no place to break; the dialog inherits this too.
    <div className="contents wrap-anywhere">
      {hasOutcome && (
        <Outcome attempt={attempt} c={c} user={user} query={query} isUnresolved={isUnresolved} />
      )}
      {query.isError && !isUncertain && <OutOfDate query={query} />}
      {isNew && attempt === null && c.events.length === 1 && <Created c={c} user={user} />}
      <Standing c={c} user={user} actions={actions} />
      <div
        className={`grid items-start gap-6 ${hasPanel ? 'lg:grid-cols-[minmax(0,1fr)_20rem]' : ''}`}
      >
        <div className="grid gap-6">
          <SettlementList c={c} />
          <CaseFacts c={c} />
        </div>
        {hasPanel && (
          <div id={ACTIONS_ID} tabIndex={-1} className="rounded-xl lg:row-span-2">
            <Section title={actions.length > 0 || isUnresolved ? 'What you can do' : 'Who can act'}>
              {reason && <p>{reason}</p>}
              {actions.map((action) => (
                <ActionButton
                  key={action}
                  action={action}
                  c={c}
                  user={user}
                  onPress={() => start(action)}
                />
              ))}
            </Section>
          </div>
        )}
        <CaseHistory c={c} />
      </div>
      {isAsking && (
        <AttemptDialog
          attempt={attempt}
          c={c}
          user={user}
          isOutdated={query.isError}
          onChange={change}
          onSend={() => void send()}
          onClose={leave}
        />
      )}
    </div>
  );
}

interface AttemptDialogProps {
  attempt: Attempt;
  c: Case;
  user: User;
  isOutdated: boolean;
  onChange: (part: Partial<Attempt>) => void;
  onSend: () => void;
  onClose: () => void;
}

function AttemptDialog({ attempt, c, user, isOutdated, onChange, ...on }: AttemptDialogProps) {
  const { action, seen, amount, receiver, tried, text, phase, posted, sentOn } = attempt;
  const { failure, blocked } = attempt;
  const isSending = phase === 'sending';
  // What is on its way may show in the case before its answer comes; it is no news.
  const shown = posted?.on ?? (isSending && action === 'handover' && sentOn ? sentOn : c);
  return (
    <ActionDialog
      action={action}
      c={shown}
      user={user}
      news={newsSince(seen, shown)}
      amount={amount}
      onAmount={(typed) => onChange({ amount: typed })}
      receiver={receiver}
      onReceiver={(chosen) => onChange({ receiver: chosen })}
      tried={tried}
      text={text}
      onText={(typed) => onChange({ text: typed })}
      isSending={isSending}
      failure={failure}
      blocked={blocked}
      isOutdated={isOutdated}
      {...on}
    />
  );
}

interface ActionButtonProps {
  action: CaseAction;
  c: Case;
  user: User;
  onPress: () => void;
}

function ActionButton({ action, c, user, onPress }: ActionButtonProps) {
  const { name, purpose, isDestructive } = actionTexts[action];
  // What moves the trade on stands out.
  const isAside = isDestructive || action === 'handover';
  return (
    <div className="grid gap-1.5">
      <Button kind={isAside ? 'secondary' : 'primary'} onClick={onPress}>
        {name(c, user)}
      </Button>
      <p className="text-sm text-quiet">{purpose(c, user)}</p>
    </div>
  );
}

/** One try to act on the case, from opening the dialog to what became of it. */
interface Attempt {
  readonly action: CaseAction;
  /** The case as it was when the dialog opened. */
  readonly seen: Case;
  /** The amount of a settlement as it was typed; at first all that is left. */
  readonly amount: string;
  /** Who was chosen to receive the case, kept like the text. */
  readonly receiver: TeamMember | null;
  /** Whom the last try was for. Meanwhile somebody else may be chosen. */
  readonly tried: TeamMember | null;
  /**
   * Every handover that may be in the case: the last one unless it was refused, and all before it
   * without a clear answer, also from an earlier dialog. Any of them can still arrive.
   */
  readonly sendings: readonly Sending[];
  /** The reason, the reference or the note, kept until it has counted. */
  readonly text: string;
  readonly phase: 'open' | 'sending' | 'closed';
  /** Why the last sending did not succeed, or `null`. */
  readonly failure: unknown;
  /** Why nothing was sent at all, or `null`. */
  readonly blocked: Blocked | null;
  /** The settlement that was sent and not refused, or `null`. */
  readonly posted: Posted | null;
  /** The case as the dialog shows it while a handover is sent. */
  readonly sentOn: Case | null;
  /** How often the case had been loaded when the answer to a handover was lost, or `null`. */
  readonly lostAt: number | null;
}

interface Sending {
  readonly receiver: TeamMember;
  /** The case as it was then. Only what comes after it can be this handover. */
  readonly on: Case;
}

interface Posted {
  /** The case as it was loaded right before. Only what comes after it can be this settlement. */
  readonly on: Case;
  readonly amount: string;
  /** The case as the API answered it with the settlement in it, or `null`. */
  readonly answer: Case | null;
  /** How often the case had been loaded when the answer was lost. */
  readonly loads: number;
}

const prefilled = (c: Case) => formatMoney(amountLeft(c));

function bodyOf({ action, text, receiver }: Attempt): Record<string, string> | HandoverRequest {
  if (action === 'approve') return {};
  if (action === 'handover') {
    if (receiver === null) throw new Error('Nobody was chosen to receive the case');
    return { userId: receiver.id, ...(text.trim() === '' ? {} : { note: text }) };
  }
  return text.trim() === '' ? {} : { reason: text };
}

function useAttempt(c: Case, user: User, query: UseQueryResult<Case>) {
  const { refetch } = query;
  const client = useQueryClient();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  /** The handovers from this page without a clear answer. They outlive the dialog. */
  const [lost, setLost] = useState<readonly Sending[]>([]);
  const change = (part: Partial<Attempt>) => setAttempt((last) => last && { ...last, ...part });
  const loads = client.getQueryState(caseKey(c.id))?.dataUpdateCount ?? 0;

  // When the case has moved on under the dialog, the page says what happened instead. That is final:
  // the case may come back to the person, and the dialog must not.
  if (
    attempt?.phase === 'open' &&
    (!allowedActions(user, c).includes(attempt.action) || indexOfOwn(attempt, c, user) >= 0)
  ) {
    setAttempt({ ...attempt, phase: 'closed' });
  }

  const post = async (
    action: CaseAction,
    json: Record<string, string> | HandoverRequest,
  ): Promise<Case> => {
    const init = { method: 'POST', json };
    const answer = await api(`${casePath(c.id)}/${action}`, caseShape, init);
    // An answer that is still on its way is older than this one.
    await client.cancelQueries({ queryKey: caseKey(c.id) });
    client.setQueryData(caseKey(c.id), answer);
    return answer;
  };

  const countLoads = () => client.getQueryState(caseKey(c.id))?.dataUpdateCount ?? 0;

  /** Repeating it is safe, because it counts only once; but see `handOver`. */
  const decide = async (decision: Attempt) => {
    const { action, receiver, sendings } = decision;
    const sending = action === 'handover' && receiver ? { receiver, on: c } : null;
    if (sending) change({ sendings: [...sendings, sending] });
    try {
      await post(decision.action, bodyOf(decision));
      change({ phase: 'closed' });
    } catch (failure) {
      const hasMet = isOvertaken(failure);
      const isLost = !isRefusal(failure);
      if (sending && isLost) {
        setLost((others) => [...others, sending]);
        change({ lostAt: countLoads() });
      } else if (sending) change({ sendings });
      // A refused receiver may have approved the case meanwhile.
      if (hasMet || (sending && !isLost)) await refetch();
      else if (isLost) void refetch(); // it may have counted
      change({ phase: hasMet ? 'closed' : 'open', failure });
      if (sending) void client.invalidateQueries({ queryKey: ['team'] });
      // The client's consent may be what has changed.
      void client.invalidateQueries({ queryKey: ['clients'] });
    }
    void client.invalidateQueries({ queryKey: pendingCasesKey });
  };

  /**
   * After a lost answer the case is looked at first: an approver could otherwise take it back from
   * somebody to whom the new owner has given it since.
   */
  const handOver = async (handover: Attempt) => {
    const { failure, sendings } = handover;
    if (sendings.length > 0) {
      const look = await refetch();
      if (look.isError || look.data === undefined) {
        return change({ phase: 'open', failure, blocked: { why: 'unloaded', error: look.error } });
      }
      if (indexOfSent(sendings, look.data, user) >= 0) {
        return change({ phase: 'closed', failure });
      }
      if (look.data.events.length > c.events.length) {
        return change({ phase: 'open', failure, blocked: { why: 'changed' } });
      }
    }
    await decide(handover);
  };

  /**
   * Two equal settlements are two, so none is sent on an outdated case, and none is repeated: when
   * the answer is lost, the case tells what became of it.
   */
  const settle = async (typed: string, reference: string) => {
    const reading = readAmount(typed);
    if (!reading.ok) return change({ phase: 'open' });
    const look = await refetch();
    if (look.isError || look.data === undefined) {
      return change({ phase: 'open', blocked: { why: 'unloaded', error: look.error } });
    }
    if (look.data.events.length > c.events.length) {
      return change({ phase: 'open', blocked: { why: 'changed' } });
    }
    const posted: Posted = { on: look.data, amount: reading.amount, answer: null, loads: 0 };
    change({ posted });
    try {
      const answer = await post('settle', { amount: reading.amount, reference });
      change({ phase: 'closed', posted: { ...posted, answer } });
    } catch (failure) {
      if (isRefusal(failure)) {
        await refetch();
        change({ phase: 'open', failure, posted: null });
        return;
      }
      change({ phase: 'closed', failure, posted: { ...posted, loads: countLoads() } });
      void refetch();
    }
  };

  const send = async () => {
    if (attempt === null || attempt.phase === 'sending') return;
    const { receiver } = attempt;
    change({ phase: 'sending', failure: null, blocked: null, sentOn: c, tried: receiver });
    if (attempt.action === 'settle') await settle(attempt.amount, attempt.text);
    else if (attempt.action === 'handover') await handOver(attempt);
    else await decide(attempt);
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
    isUnresolved:
      attempt?.phase === 'closed' &&
      attempt.failure !== null &&
      indexOfOwn(attempt, c, user) < 0 &&
      (attempt.posted
        ? attempt.posted.loads === loads
        : (query.isError && (hasCounted(attempt) || isForbidden(attempt.failure))) ||
          (attempt.action === 'handover' &&
            isUnclear(attempt, -1) &&
            (query.isError || attempt.lostAt === loads))),
    start: (action: CaseAction) =>
      setAttempt({
        action,
        seen: c,
        amount: prefilled(c),
        receiver: null,
        tried: null,
        sendings: lost.filter((sending) => indexOfSent([sending], c, user) < 0),
        text: '',
        phase: 'open',
        failure: null,
        blocked: null,
        posted: null,
        sentOn: null,
        lostAt: null,
      }),
    change,
    send,
    leave,
  };
}

const eventOf: Record<CaseAction, CaseEventType> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  settle: 'SETTLED',
  cancel: 'CANCELLED',
  handover: 'HANDED_OVER',
};

/** The places in the history of what happened after the case was seen like this. */
function newsSince(seen: Case, c: Case): number[] {
  return [...c.events.keys()].slice(seen.events.length);
}

/** The settlement that the API answered. No comparison can lose it: the answer proves that it is there. */
function indexOfAnswered({ events }: Case, user: User): number {
  const own = events.findLastIndex(({ type, by }) => type === 'SETTLED' && by.id === user.id);
  return own < 0 ? events.length - 1 : own;
}

/** Where the last of these handovers by the person is in the history, or -1. */
function indexOfSent(sendings: readonly Sending[], c: Case, user: User): number {
  return c.events.findLastIndex(
    ({ by }, index) =>
      by.id === user.id &&
      sendings.some(
        ({ receiver, on }) =>
          index >= on.events.length && handoverAt(c, index)?.to.id === receiver.id,
      ),
  );
}

/** Where the person's own action is in the history, or -1. */
function indexOfOwn(attempt: Attempt, c: Case, user: User): number {
  const { action, seen, text, posted, sendings } = attempt;
  if (action === 'handover') return indexOfSent(sendings, c, user);
  if (action === 'settle') {
    if (posted === null) return -1;
    if (posted.answer) return indexOfAnswered(posted.answer, user);
    // They may have settled other parts, and a colleague an equal one.
    const mine = newsSince(posted.on, c).find((index) => {
      const settlement = settlementAt(c, index);
      return (
        settlement?.by.id === user.id &&
        settlement.amount === posted.amount &&
        settlement.reference === text
      );
    });
    return mine ?? -1;
  }
  const isMine = (index: number) =>
    c.events[index]?.type === eventOf[action] && c.events[index].by.id === user.id;
  return newsSince(seen, c).find(isMine) ?? -1;
}

function isForbidden(failure: unknown): boolean {
  return failure instanceof ApiFailure && failure.status === 403;
}

/** The case is no longer what the person saw: its state, or whose it is. */
function isOvertaken(failure: unknown): boolean {
  return isForbidden(failure) || (failure instanceof ApiFailure && failure.status === 409);
}

/** The API says that the person's approval is there, from a sending whose answer was lost. */
function hasCounted({ failure }: Attempt): boolean {
  return failure instanceof ApiFailure && failure.code === 'ALREADY_APPROVED';
}

/**
 * Whether only the case, loaded anew, can tell what became of the action. A 403 and a 409 belong to it:
 * an earlier sending, whose answer was lost, may have counted. A settlement is never sent twice.
 */
function isUnclear({ action, failure }: Attempt, mine: number): boolean {
  if (action === 'settle' || failure === null || mine >= 0) return false;
  return !isRefusal(failure) || isOvertaken(failure);
}

interface OutcomeProps {
  attempt: Attempt;
  c: Case;
  user: User;
  query: UseQueryResult<Case>;
  /** It is still unknown what became of the action, or where the case stands after it. */
  isUnresolved: boolean;
}

/** Says what became of an action, going by the history of the case and not by the answer alone. */
function Outcome({ attempt, c: loaded, user, query, isUnresolved }: OutcomeProps) {
  const { action, seen, failure, posted } = attempt;
  // Events are only ever added, so a case with fewer than the answer is older than it.
  const answer = posted?.answer;
  const c = answer && answer.events.length > loaded.events.length ? answer : loaded;
  const news = newsSince(seen, c);
  const newsWords = news.map((index) => deedWords(c, index, user)).join(', then ');
  const mine = indexOfOwn(attempt, c, user);
  if (mine >= 0) {
    return (
      <FocusedNotice
        kind="success"
        title={successTitle(action, c, mine, user)}
        action={
          action === 'handover' ? (
            <ButtonLink to={HOME} kind="secondary">
              Go to the cases
            </ButtonLink>
          ) : (
            (action === 'approve' || action === 'reject') && <NextToDecide after={c} />
          )
        }
      >
        {news
          .filter((index) => index < mine)
          .map((index) => (
            <p key={index}>{`${deedWords(c, index, user)} before that.`}</p>
          ))}
        {posted && failure !== null && (
          <p>{`${hasNoAnswer(failure) ? 'No answer came' : 'No clear answer came'}, but the settlement is recorded.`}</p>
        )}
        <p>
          <Afterwards action={action} c={c} mine={mine} user={user} />
        </p>
      </FocusedNotice>
    );
  }
  const typed = <Typed attempt={attempt} currency={c.currency} user={user} />;
  if (posted && failure !== null) {
    const known = news.length > 0 && <p>{`In the meantime: ${newsWords}.`}</p>;
    return (
      <LostSettlement failure={failure} query={query} isUnresolved={isUnresolved}>
        {known}
        {typed}
      </LostSettlement>
    );
  }
  if (isUnresolved && hasCounted(attempt)) {
    return (
      <FocusedNotice
        kind="warning"
        title="Your approval has counted"
        action={<LoadAgain query={query} label="Load the case again" />}
      >
        <p>It is not certain where the case stands now, because it cannot be loaded.</p>
        <p>{`${failureWords(query.error)} Below is the case as it was loaded last.`}</p>
      </FocusedNotice>
    );
  }
  const deed = deedOf(action, attempt.tried ?? attempt.receiver, user);
  const done = doneWords[deed];
  if (query.isError && isUnclear(attempt, mine)) {
    const title = isOvertaken(failure)
      ? 'The case has changed, but cannot be loaded'
      : `It is not certain whether the case was ${done}`;
    return (
      <FocusedNotice
        kind="warning"
        title={title}
        action={
          <LoadAgain query={query} label={isUnresolved ? 'Load the case again' : 'Try again'} />
        }
      >
        {isOvertaken(failure) && <p>It is not certain where the case stands now.</p>}
        <p>{`${failureWords(query.error)} Below is the case as it was loaded last.`}</p>
        {news.length > 0 && <p>{`Known so far: ${newsWords}.`}</p>}
        {typed}
      </FocusedNotice>
    );
  }
  if (query.isFetching && failure !== null && !isRefusal(failure)) {
    return (
      <FocusedNotice kind="info" title={`Checking whether the case was ${done}…`}>
        <p>Below is the case as it was before.</p>
      </FocusedNotice>
    );
  }
  if (news.length > 0) {
    const isByOthers = news.some((index) => c.events[index]?.by.id !== user.id);
    return (
      <FocusedNotice kind="warning" title={`You did not ${doWords(deed, 'the case')}`}>
        <p>{`${isByOthers ? 'Somebody was faster' : 'In the meantime'}: ${newsWords}.`}</p>
        {allowedActions(user, c).includes(action) && (
          <p>{`You can still ${doWords(deed, 'it')}, if that is right now.`}</p>
        )}
        {typed}
      </FocusedNotice>
    );
  }
  return (
    <FocusedNotice kind="warning" title={`The case has not been ${done} so far`}>
      <p>{`${isRefusal(failure) ? `${failureWords(failure)} ` : ''}The case was just loaded again. If you still want to ${doWords(deed, 'it')}, do it once more.`}</p>
      {typed}
    </FocusedNotice>
  );
}

const names = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** What the person had typed, where it did not count. */
function Typed({ attempt, currency, user }: { attempt: Attempt; currency: string; user: User }) {
  const { action, seen, amount, receiver, text } = attempt;
  const hasText = text.trim() !== '';
  if (action === 'handover') {
    const nameOf = ({ id, name }: TeamMember) => (id === user.id ? 'yourself' : name);
    const others = new Map(
      attempt.sendings.map((sending) => [sending.receiver.id, nameOf(sending.receiver)]),
    );
    if (receiver) others.delete(receiver.id);
    if (others.size === 0 && !receiver && !hasText) return null;
    return (
      <p>
        {others.size > 0 &&
          `You had sent it to ${names.format(others.values())}, without a clear answer. `}
        {receiver && `You had chosen ${nameOf(receiver)}`}
        {hasText && (
          <>
            {receiver ? ', with the note ' : 'You had typed: '}
            <TypedText>{text}</TypedText>
          </>
        )}
      </p>
    );
  }
  if (action !== 'settle') {
    return hasText ? (
      <p>
        {'You had typed: '}
        <TypedText>{text}</TypedText>
      </p>
    ) : null;
  }
  if (!hasText && amount === prefilled(seen)) return null;
  return (
    <p>
      {'You had entered: '}
      <TypedText>{`${amount} ${currency}`}</TypedText>
      {hasText && (
        <>
          {', with the reference '}
          <TypedText>{text}</TypedText>
        </>
      )}
    </p>
  );
}

function hasNoAnswer(failure: unknown): boolean {
  return failure instanceof NetworkFailure;
}

interface LostSettlementProps {
  failure: unknown;
  query: UseQueryResult<Case>;
  isUnresolved: boolean;
  children: ReactNode;
}

/** A settlement whose answer was lost and that is not in the case. It is never offered again as it is. */
function LostSettlement({ failure, query, isUnresolved, children }: LostSettlementProps) {
  const why = hasNoAnswer(failure)
    ? 'No answer came to your settlement.'
    : // Not the words of the failure: they end with "try again", which could settle twice.
      'There was no clear answer to your settlement, so it is not known whether it counted.';
  if (isUnresolved && !query.isError) {
    return (
      <FocusedNotice kind="info" title="Checking whether your settlement is recorded…">
        <p>{`${why} Below is the case as it was before.`}</p>
      </FocusedNotice>
    );
  }
  const title = isUnresolved
    ? 'It is not certain whether your settlement is recorded'
    : 'Your settlement is not in the case so far';
  return (
    <FocusedNotice
      kind="warning"
      title={title}
      action={<LoadAgain query={query} label="Load the case again" />}
    >
      <p>{`${why} It may still arrive.`}</p>
      <p>
        {isUnresolved
          ? 'The case cannot be loaded now, and nothing can be settled until it is. Below is the case as it was loaded last.'
          : 'The case was loaded again, and the settlement is not in it. Wait a little and load the case once more before you settle anew.'}
      </p>
      {children}
    </FocusedNotice>
  );
}

function successTitle(action: CaseAction, c: Case, mine: number, user: User): string {
  const handover = handoverAt(c, mine);
  if (handover) {
    return handover.to.id === user.id
      ? 'You took the case over'
      : `You handed the case over to ${handover.to.name}`;
  }
  const settlement = settlementAt(c, mine);
  if (settlement?.share === 'rest') {
    return `You settled the rest of this case, ${formatMoney(settlement.amount, c.currency)}`;
  }
  if (settlement?.share === 'part') {
    return `You settled ${formatMoney(settlement.amount, c.currency)} of this case`;
  }
  return `You ${doneWords[action]} the case`;
}

/** Leads an approver on, while other cases still wait for them. */
function NextToDecide({ after }: { after: Case }) {
  const { user } = useSession();
  const { data = [] } = usePendingCases();
  // The list may still have the case that was just decided.
  const count = data.filter((c) => c.id !== after.id && waitsFor(user, c)).length;
  if (count === 0) return null;
  return (
    <ButtonLink to="/approvals" kind="secondary">
      {`Next: ${count} ${count === 1 ? 'case waits' : 'cases wait'} for your decision`}
    </ButtonLink>
  );
}

interface AfterwardsProps {
  action: CaseAction;
  c: Case;
  mine: number;
  user: User;
}

/** What comes after the action has counted, as the case is now. */
function Afterwards({ action, c, mine, user }: AfterwardsProps): ReactNode {
  const counting = useCountingWords(c);
  const told = `${c.owner.name} sees this when opening the case. No message is sent.`;
  switch (action) {
    case 'approve':
      if (approvalsMissing(c) > 0) {
        return `One more approval is needed, by another approver of team ${teamName(c.teamId)}. Until then the trade must not go ahead. ${counting} ${told}`;
      }
      return c.status === 'APPROVED'
        ? `The trade can go ahead at ${c.deskName}. No message is sent. Tell ${c.owner.name} that the trade can go ahead. When the trade is done, settle the case with the reference.`
        : `The history shows what has happened since. ${told}`;
    case 'reject':
      return `${told} Nothing more has to be done.`;
    case 'settle':
      if (c.status !== 'SETTLED') {
        return `${leftWords(c)} is left. The case stays open until it is settled.`;
      }
      return <SettledAll settlement={settlementAt(c, mine)} />;
    case 'cancel':
      return 'The trade does not go ahead. Nothing more has to be done.';
    case 'handover':
      return afterHandover(c, mine, user);
  }
}

/** Who owns the case now, which need not be who received it, and whom to tell. */
function afterHandover(c: Case, mine: number, user: User): string {
  const handover = handoverAt(c, mine);
  if (!handover) return '';
  const { from, to } = handover;
  const isReader = c.owner.id === user.id;
  const since = 'The history shows what has happened since.';
  if (!isOpen(c)) return `By now the case is ${statusWords[c.status].toLowerCase()}. ${since}`;
  if (c.owner.id !== to.id) {
    return `By now ${isReader ? 'you own' : `${c.owner.name} owns`} the case. ${since}`;
  }
  // Both the new and the former owner have to know, unless it is the reader.
  const whom = names.format([to, from].filter(({ id }) => id !== user.id).map(({ name }) => name));
  return [
    `${isReader ? 'You own' : `${c.owner.name} owns`} the case now.`,
    ...(c.events.length > mine + 1 ? [since] : []),
    `No message is sent, so tell ${whom}.`,
    approvalsStayWords(c, user),
  ]
    .join(' ')
    .trim();
}

/** After a settlement of a case that is settled by now. */
function SettledAll({ settlement }: { settlement: RecordedSettlement | undefined }) {
  if (settlement === undefined || settlement.share === 'part') {
    return 'By now the rest is settled too. Nothing more has to be done.';
  }
  return (
    <>
      {'It is listed under “Settlements” with the reference '}
      <TypedText>{settlement.reference}</TypedText>
      {'. Nothing more has to be done.'}
    </>
  );
}

interface FocusedNoticeProps {
  kind: 'info' | 'success' | 'warning';
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

/** Takes the focus, also when it says something new, because the button that it answers may be gone. */
function FocusedNotice(props: FocusedNoticeProps) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => notice.current?.focus(), [props.title]);
  return <Notice {...props} ref={notice} tabIndex={-1} />;
}

function LoadAgain({
  query,
  label = 'Try again',
}: {
  query: UseQueryResult<Case>;
  label?: string;
}) {
  return (
    <Button
      kind="secondary"
      busy={query.isFetching}
      busyText="Loading…"
      onClick={() => void query.refetch()}
    >
      {label}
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

function Created({ c, user }: { c: Case; user: User }) {
  const counting = useCountingWords(c);
  return (
    <Notice kind="success" title="The case is created">
      {c.status === 'PENDING'
        ? `Its number is ${c.id}. ${whoAgrees(c, user)} ${counting} ${urgentWords(user)}`
        : `Its number is ${c.id}. No approval was needed: the trade can go ahead.`}
    </Notice>
  );
}

function whoAgrees(c: Case, user: User): string {
  const team = `team ${teamName(c.teamId)}`;
  const isApprover = user.role === 'APPROVER';
  return c.approvalsNeeded > 1
    ? `Two ${isApprover ? 'other approvers' : 'approvers'} of ${team} have to agree now. If the team has fewer, the case waits until it has them.`
    : `${isApprover ? 'Another' : 'An'} approver of ${team} has to decide on it now.`;
}

interface StandingProps {
  c: Case;
  user: User;
  /** What the page offers to the person now. */
  actions: readonly CaseAction[];
}

/** On top of everything: what the case is about, where it stands, and who has to act. */
function Standing({ c, user, actions }: StandingProps) {
  const { headline, detail } = standingOf(c, user, actions);
  const counting = useCountingWords(c);
  return (
    <Section>
      <div>
        <p className="text-xl font-semibold tabular-nums">{tradeWords(c)}</p>
        <p className="mt-1 break-words text-quiet">{`For ${c.clientName}, at ${c.deskName}`}</p>
        <Ownership c={c} user={user} />
      </div>
      <div className="grid gap-2 border-t border-line pt-4">
        <StatusBadge status={c.status} />
        <h2 className="text-lg font-semibold">{headline}</h2>
        <div className="max-w-prose">{detail}</div>
        {c.status === 'PENDING' && <p className="max-w-prose">{counting}</p>}
        {actions.length > 0 && <LinkToActions />}
      </div>
      <CaseProgressPanel c={c} />
    </Section>
  );
}

/** Whose case it is, and as long as it is open, what the last handover left for the new owner. */
function Ownership({ c, user }: { c: Case; user: User }) {
  const index = c.events.findLastIndex(({ type }) => type === 'HANDED_OVER');
  const event = c.events[index];
  const handover = handoverAt(c, index);
  const nameOf = ({ id, name }: { id: string; name: string }) => (id === user.id ? 'you' : name);
  return (
    <div className="mt-3 grid gap-1">
      <p className="font-medium">{`Owner: ${nameOf(c.owner)}`}</p>
      {isOpen(c) && event && handover && (
        <>
          <p className="text-quiet">
            {`${event.by.id === user.id ? 'You' : event.by.name} ${
              handover.to.id === event.by.id
                ? `took it over from ${nameOf(handover.from)}`
                : 'handed it over'
            } on ${formatMoment(event.at)}.`}
          </p>
          {event.note !== null && (
            <p>
              {'Note: '}
              <TypedText>{event.note}</TypedText>
            </p>
          )}
        </>
      )}
    </div>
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

interface EndingProps {
  label: string;
  /** What the person who ended the case typed. */
  note: string | null | undefined;
  children: ReactNode;
}

function Ending({ label, note, children }: EndingProps) {
  return (
    <>
      {note && (
        <p>
          {`${label}: `}
          <TypedText>{note}</TypedText>
        </p>
      )}
      <p className="mt-1 text-quiet">{children}</p>
    </>
  );
}

/** The end of a rejected or cancelled case, and the way to a new request for those who may create one. */
function NotDone({ note, user }: { note: string | null | undefined; user: User }) {
  return (
    <>
      <Ending label="Reason" note={note}>
        The trade does not go ahead. This is final: to try again, create a new request.
      </Ending>
      {user.role !== 'ADMIN' && (
        <ButtonLink to="/cases/new" kind="secondary" className="mt-3">
          New request
        </ButtonLink>
      )}
    </>
  );
}

/** Whether the present owner took the case over themselves. */
function tookItOver(c: Case): boolean {
  const index = c.events.findLastIndex(({ type }) => type === 'HANDED_OVER');
  return index >= 0 && c.events[index]?.by.id === c.owner.id;
}

interface StandingWords {
  headline: string;
  detail: ReactNode;
}

function standingOf(c: Case, user: User, actions: readonly CaseAction[]): StandingWords {
  const team = `team ${teamName(c.teamId)}`;
  const last = c.events.at(-1);
  const who = last?.by.name ?? 'Somebody';
  const limit = formatMoney('500000.00', c.currency);
  switch (c.status) {
    case 'PENDING': {
      const isOut = user.role === 'APPROVER' && (hasOwned(user, c) || hasApproved(user, c));
      const next =
        approvalsMissing(c) > 1
          ? `two ${isOut ? 'other ' : ''}approvers of ${team} decide`
          : `${isOut || c.approvals.length > 0 ? 'another' : 'an'} approver of ${team} decides`;
      // Only an approver can take a case over, so readers could think of the owner here.
      const isOwnerOut = tookItOver(c) && c.owner.id !== user.id;
      const rule =
        c.approvalsNeeded > 1
          ? `Amounts above ${formatMoney('1500000.00', c.currency)} need two approvals, by two different approvers.`
          : `Amounts above ${limit} need an approval.`;
      return {
        headline: actions.includes('approve')
          ? 'Your decision is needed: approve or reject'
          : `Next: ${next}${isOwnerOut ? `, but not ${c.owner.name}` : ''}`,
        detail: `${rule} Until then the trade must not go ahead.`,
      };
    }
    case 'APPROVED':
      return {
        headline: `Next: your team makes the trade at ${c.deskName}, then records the settlement here`,
        detail: `${c.approvalsNeeded === 0 ? `No approval was needed, because the amount is not above ${limit}. ` : ''}Once there is a reference of the settlement, any trader or approver of ${team} can settle the case, at once or in parts. ${c.owner.id === user.id ? 'You look' : `${c.owner.name} looks`} after the case as its owner. The team agrees who makes the trade: this page does not show whether somebody has started.`,
      };
    case 'PARTIALLY_SETTLED':
      return {
        headline: `Next: ${team} settles the rest, ${leftWords(c)}, with ${c.deskName} and records it here`,
        detail: 'A part of the amount is settled already. The case stays open until all of it is.',
      };
    case 'SETTLED':
      return {
        headline:
          c.settlements.length > 1
            ? `This case is settled, in ${c.settlements.length} parts`
            : `${who} settled this case`,
        detail: (
          <Ending label="Reference" note={c.settlements.length > 1 ? null : last?.note}>
            It is finished. This is final.
          </Ending>
        ),
      };
    case 'REJECTED':
      return {
        headline: `${who} rejected this case`,
        detail: <NotDone note={last?.note} user={user} />,
      };
    case 'CANCELLED':
      return {
        headline: `${who} cancelled this case`,
        detail: <NotDone note={last?.note} user={user} />,
      };
  }
}
