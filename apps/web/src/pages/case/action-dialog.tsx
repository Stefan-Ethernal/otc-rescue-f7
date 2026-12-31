import type { Case, IneligibilityReason, TeamMember, User } from '@otc/contract';
import { type ReactNode, type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { ApiFailure, deskReasons, isRefusal } from '../../lib/api';
import { hundredths, readAmount } from '../../lib/amount';
import { amountLeft, approvalsMissing } from '../../lib/case-progress';
import { formatMoment, formatMoney } from '../../lib/format';
import { useClients, useDesks, useTeam } from '../../lib/queries';
import { failureWords, reasonWords, statusWords } from '../../lib/words';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { type Fact, Facts } from '../../ui/facts';
import { Field, TextArea } from '../../ui/field';
import { Notice } from '../../ui/notice';
import type { CaseAction } from './allowed-actions';
import { Consent, feeWords, hoursWords, tradeWords, valueOf } from './case-facts';
import { deedWords, settlementAt, TypedText } from './case-history';
import { EarlierSettlements } from './case-progress-panel';
import {
  HandoverFields,
  handoverMeaning,
  hasNoReceiver,
  mayTakeOver,
  missingReceiverWords,
  receiversOf,
} from './handover-fields';

interface NoteTexts {
  readonly label: string;
  readonly hint: (c: Case) => string;
  /** Said when it is missing; `null` where it may be. */
  readonly missing: string | null;
  readonly isLong: boolean;
}

interface Question {
  readonly title: string;
  /** On the button that does it. */
  readonly submit: string;
  /** On that button while it is sent. */
  readonly busy: string;
  /** What happens, and what cannot be undone. */
  readonly meaning: string;
}

/** What the question of a dialog depends on beside the case. */
interface Asked {
  readonly user: User;
  /** Of a settlement, `null` while it is not valid. */
  readonly amount: string | null;
  /** Of a handover, `null` until somebody is chosen. */
  readonly receiver: TeamMember | null;
  /** Empty until it is loaded. */
  readonly team: readonly TeamMember[];
}

interface ActionTexts {
  /** On the button of the page. */
  readonly name: (c: Case, user: User) => string;
  /** Beside that button: when to choose it and what follows, never as if it had happened. */
  readonly purpose: (c: Case, user: User) => string;
  readonly question: (c: Case, asked: Asked) => Question;
  readonly note: NoteTexts | null;
  readonly isDestructive: boolean;
}

const isPartlySettled = ({ status }: Case) => status === 'PARTIALLY_SETTLED';

/** `250,000.00 EUR`, as much as is still to be settled. */
export const leftWords = (c: Case) => formatMoney(amountLeft(c), c.currency);

/** Whether another approval is needed after the next one. */
const needsAnother = (c: Case) => approvalsMissing(c) > 1;

/** Whose approval a rejection overrules, or `null`. */
function overruledWords({ approvals }: Case, user: User): string | null {
  const [first] = approvals;
  if (!first) return null;
  const who = first.by.id === user.id ? 'you have' : `${first.by.name} has`;
  return `This ends the case, although ${who} approved it.`;
}

/** What follows an approval, beside its button. */
function approvalPurpose(c: Case): string {
  if (needsAnother(c)) {
    return 'Yours is the first of two approvals. After it, the trade still waits for another approver.';
  }
  const last = c.approvalsNeeded > 1 ? 'Yours is the last of two approvals. ' : '';
  return `${last}After it, the trade may go ahead.`;
}

/** Why an approval counts for the trade, or not yet. */
function approvalMeaning(c: Case): string {
  const undo = `You cannot take your approval back. Until something is settled, you, another approver or ${c.owner.name}, who owns it, can still cancel the case. The desk and the client's consent are checked once more.`;
  if (needsAnother(c)) {
    return `One more approval is needed after yours, by another approver. Until then the trade at ${c.deskName} must not go ahead. You can still reject the case while it waits. ${undo}`;
  }
  const last = c.approvalsNeeded > 1 ? 'Yours is the last approval that is needed. ' : '';
  return `${last}You allow this trade to go ahead at ${c.deskName}. ${undo}`;
}

function settlementQuestion(c: Case, amount: string | null): Question {
  const busy = 'Settling…';
  if (amount === null) {
    return {
      title: `Settle ${c.id}?`,
      submit: 'Settle',
      busy,
      meaning: 'What you record as settled is final: nobody can change it afterwards.',
    };
  }
  if (amount !== amountLeft(c)) {
    return {
      title: `Settle a part of ${c.id}?`,
      submit: `Settle ${formatMoney(amount, c.currency)}`,
      busy,
      meaning: `You record that ${formatMoney(amount, c.currency)} of the trade with ${c.deskName} is settled. The case stays open until the rest is settled too. This is final: afterwards nobody can change it or cancel the case.`,
    };
  }
  return {
    title: isPartlySettled(c) ? `Settle the rest of ${c.id}?` : `Settle ${c.id}?`,
    submit: isPartlySettled(c)
      ? `Settle ${leftWords(c)}, the rest`
      : `Settle the case: ${leftWords(c)}`,
    busy,
    meaning: `You record that ${isPartlySettled(c) ? 'all that is left' : `the whole trade with ${c.deskName}`}, ${leftWords(c)}, is settled. This is final: afterwards nobody can change or cancel the case.`,
  };
}

function handoverQuestion(
  { id }: Case,
  user: User,
  receiver: TeamMember | null,
): Omit<Question, 'meaning'> {
  if (receiver?.id === user.id) {
    return { title: `Take over ${id}?`, submit: 'Take the case over', busy: 'Taking over…' };
  }
  return {
    title: `Hand over ${id}?`,
    submit: receiver ? `Hand over to ${receiver.name}` : 'Hand the case over',
    busy: 'Handing over…',
  };
}

export const actionTexts: Record<CaseAction, ActionTexts> = {
  approve: {
    name: () => 'Approve',
    purpose: approvalPurpose,
    question: (c) => ({
      title: `Approve ${c.id}?`,
      submit: 'Approve the case',
      busy: 'Approving…',
      meaning: approvalMeaning(c),
    }),
    note: null,
    isDestructive: false,
  },
  reject: {
    name: () => 'Reject',
    purpose: (c, user) => {
      const overruled = overruledWords(c, user);
      const end = overruled ? `${overruled} This is final.` : 'It ends the case for good.';
      return `Choose this if the trade must not go ahead. You give a reason. ${end}`;
    },
    question: (c, { user }) => ({
      title: `Reject ${c.id}?`,
      submit: 'Reject the case',
      busy: 'Rejecting…',
      meaning:
        `${overruledWords(c, user) ?? ''} The trade does not go ahead. This is final: to try again, somebody has to create a new request.`.trim(),
    }),
    note: {
      label: 'Reason',
      hint: ({ owner }) =>
        `${owner.name}, your team and the administrators can read it in the history.`,
      missing: 'Enter the reason, so that the team knows why.',
      isLong: true,
    },
    isDestructive: true,
  },
  settle: {
    name: () => 'Settle',
    purpose: (c) => {
      const what = isPartlySettled(c) ? `the rest, ${leftWords(c)},` : 'the trade';
      return `Choose this when the desk has settled all or a part of ${what} and you have its reference. This only records it: no money is moved here.`;
    },
    question: (c, { amount }) => settlementQuestion(c, amount),
    note: {
      label: 'Reference of the settlement',
      hint: () => 'The number or text by which the settlement can be found.',
      missing: 'Enter the reference of the settlement.',
      isLong: false,
    },
    isDestructive: false,
  },
  cancel: {
    name: () => 'Cancel the case',
    purpose: () => 'Choose this if the trade is no longer wanted. It ends the case for good.',
    question: ({ id }) => ({
      title: `Cancel ${id}?`,
      submit: 'Cancel the case',
      busy: 'Cancelling…',
      meaning:
        'The trade does not go ahead. This is final: to try again, somebody has to create a new request.',
    }),
    note: {
      label: 'Reason (optional)',
      hint: () => 'Your team and the administrators can read it in the history.',
      missing: null,
      isLong: true,
    },
    isDestructive: true,
  },
  handover: {
    name: (c, user) => (mayTakeOver(user, c) ? 'Hand over or take over' : 'Hand over'),
    purpose: (c, user) => {
      const who = c.owner.id === user.id ? 'you are' : `${c.owner.name} is`;
      const self = mayTakeOver(user, c) ? ' You can also take it over yourself.' : '';
      return `Choose this when somebody else should look after the case, for example while ${who} away.${self}`;
    },
    question: (c, { user, receiver, team }) => ({
      ...handoverQuestion(c, user, receiver),
      meaning: handoverMeaning(c, user, team),
    }),
    note: {
      label: 'Note (optional)',
      hint: () =>
        'Your team and the administrators can read it in the history. No message is sent.',
      missing: null,
      isLong: true,
    },
    isDestructive: false,
  },
};

/** An action by its name to the person: taking a case over is a handover to oneself. */
export type Deed = CaseAction | 'takeover';

export function deedOf(action: CaseAction, receiver: TeamMember | null, user: User): Deed {
  return action === 'handover' && receiver?.id === user.id ? 'takeover' : action;
}

/** What it makes of the case: `approved`. */
export const doneWords: Record<Deed, string> = {
  approve: 'approved',
  reject: 'rejected',
  settle: 'settled',
  cancel: 'cancelled',
  handover: 'handed over',
  takeover: 'taken over',
};

/** As in `You did not … the case` and `You can still … it`: `hand the case over`. */
export function doWords(deed: Deed, what: 'the case' | 'it'): string {
  if (deed === 'handover') return `hand ${what} over`;
  return deed === 'takeover' ? `take ${what} over` : `${deed} ${what}`;
}

const MAX_LENGTH = 500;

/** What is wrong with the text, in characters as the API counts them. */
function problemOf(text: string, missing: string | null): string | undefined {
  const tooMany = Array.from(text).length - MAX_LENGTH;
  if (tooMany > 0)
    return `This is ${tooMany} ${tooMany === 1 ? 'character' : 'characters'} too many. Shorten it.`;
  return text.trim() === '' && missing !== null ? missing : undefined;
}

type SettlementReading =
  | { readonly ok: true; readonly amount: string }
  | { readonly ok: false; readonly problem: string; readonly isTooMuch: boolean };

/** What a person may settle now: a valid amount, and not more than is left. */
function readSettlement(c: Case, typed: string): SettlementReading {
  const reading = readAmount(typed);
  if (!reading.ok) return { ...reading, isTooMuch: false };
  if (hundredths(reading.amount) <= hundredths(amountLeft(c))) return reading;
  const problem = `Only ${leftWords(c)} is left. Enter that or less.`;
  return { ok: false, problem, isTooMuch: true };
}

/** Why a settlement, or a handover whose first answer was lost, was not even sent. */
export type Blocked =
  | { readonly why: 'changed' }
  /** The case could not be loaded before it. */
  | { readonly why: 'unloaded'; readonly error: unknown };

export interface ActionDialogProps {
  action: CaseAction;
  c: Case;
  user: User;
  /** The places of the events since the dialog opened. */
  news: readonly number[];
  /** The amount of a settlement, as it was typed. */
  amount: string;
  onAmount: (amount: string) => void;
  /** Who was chosen to receive the case. */
  receiver: TeamMember | null;
  onReceiver: (receiver: TeamMember | null) => void;
  /** Whom the last try was for, which `failure` and `blocked` speak of. */
  tried: TeamMember | null;
  text: string;
  onText: (text: string) => void;
  isSending: boolean;
  /** Why it was not done the last time, or `null`. */
  failure: unknown;
  blocked: Blocked | null;
  /** The case could not be loaded the last time. */
  isOutdated: boolean;
  onSend: () => void;
  onClose: () => void;
}

/** Asks before an action, with the facts it is about. It stays open until the action has counted. */
export function ActionDialog(props: ActionDialogProps) {
  const { action, c, user, news, amount, onAmount, onReceiver, text, onText, isSending } = props;
  const { tried, failure, blocked, isOutdated, onSend, onClose } = props;
  const triedDeed = deedOf(action, tried, user);
  const texts = actionTexts[action];
  const [isChecked, setIsChecked] = useState(false);
  /** What the dialog asks about, while the person is still writing another amount. */
  const [lastFitting, setLastFitting] = useState(amount);
  /** An amount that cannot be read is wrong only once the person has left the field or submitted. */
  const [isAmountDone, setIsAmountDone] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const note = texts.note;
  const problem = note ? problemOf(text, note.missing) : undefined;
  const isTooLong = problem !== undefined && text.trim() !== '';
  const reading = action === 'settle' ? readSettlement(c, amount) : null;
  const isAmountWrong = reading?.ok === false;
  const isUnfinished = reading?.ok === false && !reading.isTooMuch && !isAmountDone;
  const asked = isUnfinished ? readSettlement(c, lastFitting) : reading;
  const isHandover = action === 'handover';
  const team = useTeam(isHandover);
  // Whoever was chosen may have approved the case or received it since.
  const receivers = receiversOf(c, team.data ?? []);
  const receiver = receivers.find(({ id }) => id === props.receiver?.id) ?? null;
  const isReceiverMissing = isHandover && receiver === null;
  const isImpossible = isHandover && hasNoReceiver(c, team);
  const question = texts.question(c, {
    user,
    amount: asked?.ok ? asked.amount : null,
    receiver,
    team: team.data ?? [],
  });

  const changeAmount = (typed: string) => {
    onAmount(typed);
    if (readAmount(typed).ok) setIsAmountDone(false);
    if (readSettlement(c, typed).ok) setLastFitting(typed);
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending) return;
    setIsChecked(true);
    setIsAmountDone(true);
    if (problem === undefined && !isAmountWrong && !isReceiverMissing) onSend();
    else {
      const wrong = isAmountWrong ? 'amount' : isReceiverMissing ? 'receiver' : 'note';
      form.current?.querySelector<HTMLElement>(`[name=${wrong}]`)?.focus();
    }
  };

  return (
    <Dialog
      open
      title={question.title}
      busy={isSending}
      onClose={onClose}
      actions={
        <>
          {/* A long name on the other button must not squeeze this one. */}
          <Button kind="secondary" busy={isSending} onClick={onClose} className="shrink-0">
            Go back
          </Button>
          {!isImpossible && (
            <Button
              type="submit"
              form={formId}
              kind={texts.isDestructive ? 'danger' : 'primary'}
              busy={isSending}
              busyText={question.busy}
              className="py-2" // a long name takes several lines
            >
              {question.submit}
            </Button>
          )}
        </>
      }
    >
      <DialogFacts action={action} c={c} />
      {action === 'settle' && <EarlierSettlements c={c} />}
      <p>{question.meaning}</p>
      {news.length > 0 && <News c={c} user={user} news={news} />}
      <form ref={form} id={formId} noValidate onSubmit={submit} className="grid gap-4">
        {reading && (
          <Field
            name="amount"
            label={`Amount in ${c.currency}`}
            hint={afterwardsWords(c, reading)}
            error={reading.ok || isUnfinished ? undefined : reading.problem}
            value={amount}
            readOnly={isSending}
            inputMode="decimal"
            autoComplete="off"
            onChange={({ target }) => changeAmount(target.value)}
            onBlur={({ relatedTarget }) => {
              // An error that appears now would move the button away from under the pointer.
              if (!(relatedTarget instanceof HTMLButtonElement)) setIsAmountDone(true);
            }}
          />
        )}
        {isHandover && (
          <HandoverFields
            c={c}
            user={user}
            team={team}
            receiver={receiver}
            onReceiver={onReceiver}
            error={isChecked && isReceiverMissing ? missingReceiverWords(team) : undefined}
            isSending={isSending}
          />
        )}
        {note && !isImpossible && (
          <NoteField
            texts={note}
            hint={
              <>
                {`${note.hint(c)} ${Array.from(text).length} of ${MAX_LENGTH} characters.`}
                {action === 'settle' && <KnownReference c={c} reference={text} />}
              </>
            }
            error={isChecked || isTooLong ? problem : undefined}
            text={text}
            onText={onText}
            isSending={isSending}
          />
        )}
      </form>
      {blocked && (
        <BroughtIntoView>
          <NotSent deed={triedDeed} blocked={blocked} />
        </BroughtIntoView>
      )}
      {failure !== null && !blocked && (
        <BroughtIntoView>
          {action === 'settle' ? (
            <SettlementRefusal c={c} failure={failure} isOutdated={isOutdated} />
          ) : (
            <ActionFailure deed={triedDeed} c={c} failure={failure} isOutdated={isOutdated} />
          )}
        </BroughtIntoView>
      )}
    </Dialog>
  );
}

/** The content of a dialog scrolls, and what appears at its end must not go unseen. */
function BroughtIntoView({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In braces, because newer browsers return a promise, which is no way to clean up.
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <div ref={ref}>{children}</div>;
}

/** Warns that the reference is recorded already. That may be right, so it stops nobody. */
function KnownReference({ c, reference }: { c: Case; reference: string }) {
  const typed = reference.trim();
  const known = c.settlements.findLast((settlement) => settlement.reference.trim() === typed);
  return (
    // Always there, because a screen reader ignores a live region that arrives filled.
    <output className="block font-medium text-pending">
      {known && (
        <>
          <TypedText>{typed}</TypedText>
          {` is already recorded: ${formatMoney(known.amount, c.currency)} by ${known.by.name}.`}
        </>
      )}
    </output>
  );
}

/** What will be left after a settlement of this amount; nothing where the error says what is left. */
function afterwardsWords(c: Case, reading: SettlementReading): string | undefined {
  if (!reading.ok && reading.isTooMuch) return undefined;
  if (!reading.ok) return `${leftWords(c)} is left to settle.`;
  const rest = amountLeft({ ...c, amount: amountLeft(c), settledAmount: reading.amount });
  return hundredths(rest) === 0n
    ? `This is ${isPartlySettled(c) ? 'all that is left' : 'the whole amount'}. Enter less to settle only a part.`
    : `${leftWords(c)} is left now. After this, ${formatMoney(rest, c.currency)} will be left.`;
}

function News({ c, user, news }: Pick<ActionDialogProps, 'c' | 'user' | 'news'>) {
  return (
    <Notice kind="warning">
      {news.map((index) => {
        const settlement = settlementAt(c, index);
        return (
          <p key={index}>
            {`${deedWords(c, index, user)} in the meantime`}
            {settlement && (
              <>
                {', with the reference '}
                <TypedText>{settlement.reference}</TypedText>
              </>
            )}
            {'.'}
          </p>
        );
      })}
      <p>
        {`The case is now “${statusWords[c.status]}”.${isPartlySettled(c) ? ` ${leftWords(c)} is left.` : ''}`}
      </p>
    </Notice>
  );
}

function NotSent({ deed, blocked }: { deed: Deed; blocked: Blocked }) {
  if (deed === 'handover' || deed === 'takeover') {
    return (
      <Notice kind="warning" title="Nothing was sent again">
        {blocked.why === 'changed'
          ? `Your first try is not in the case so far, but the case has changed since you looked at it. Check above what happened, and ${doWords(deed, 'it')} if it is still right.`
          : `Your first try may have counted, so the case has to be loaded before anything is sent again, and it could not be loaded. ${failureWords(blocked.error)}`}
      </Notice>
    );
  }
  return blocked.why === 'changed' ? (
    <Notice kind="warning" title="Nothing has been settled yet">
      The case has changed since you looked at it. Check above what happened, and settle again if it
      is still right.
    </Notice>
  ) : (
    <Notice kind="danger" title="Nothing was sent">
      {`The case could not be loaded, and it is always looked at before something is settled. ${failureWords(blocked.error)}`}
    </Notice>
  );
}

/** The API refused, so nothing was settled. What was typed stays. */
function SettlementRefusal({
  c,
  failure,
  isOutdated,
}: Pick<ActionDialogProps, 'c' | 'failure' | 'isOutdated'>) {
  return (
    <Notice kind="danger" title="Nothing was settled">
      <p>{failureWords(failure)}</p>
      <p className="mt-2">
        {isOutdated
          ? 'The case could not be loaded again, so what you see may be out of date.'
          : `The case was loaded again: ${leftWords(c)} is left.`}
      </p>
    </Notice>
  );
}

function DialogFacts({ action, c }: { action: CaseAction; c: Case }) {
  const consent = valueOf(
    useClients(),
    ({ id }) => id === c.clientId,
    (client) => <Consent client={client} />,
  );
  const hours = valueOf(useDesks(), ({ id }) => id === c.deskId, hoursWords);
  const approvedSoFar: Fact = {
    label: 'Approved so far',
    value: c.approvals.map(({ by, at }) => <p key={by.id}>{`${by.name}, ${formatMoment(at)}`}</p>),
  };
  const forApproval: Fact[] = [
    { label: 'Takes trades', value: hours },
    ...(c.approvals.length > 0 ? [approvedSoFar] : []),
    { label: 'Consent to trade', value: consent },
    { label: 'Fee of the desk', value: feeWords(c) },
    { label: 'Owner', value: c.owner.name },
    { label: 'Created by', value: c.createdBy.name },
  ];
  const facts = (
    <Facts
      items={[
        { label: 'Trade', value: tradeWords(c) },
        { label: 'Client', value: c.clientName },
        { label: 'Desk', value: c.deskName },
        ...(action === 'approve' ? forApproval : []),
        ...(action === 'handover' ? [{ label: 'Owner', value: c.owner.name }] : []),
        ...(action === 'settle' && isPartlySettled(c)
          ? [{ label: 'Settled so far', value: formatMoney(c.settledAmount, c.currency) }]
          : []),
      ]}
    />
  );
  if (action !== 'handover') return facts;
  // Two columns also on a phone, so that a warning does not push the note out of view.
  return (
    <div className="max-sm:[&>dl]:grid-cols-2 max-sm:[&>dl]:gap-x-4 max-sm:[&>dl]:gap-y-2">
      {facts}
    </div>
  );
}

interface NoteFieldProps {
  texts: NoteTexts;
  hint: ReactNode;
  error: string | undefined;
  text: string;
  onText: (text: string) => void;
  isSending: boolean;
}

function NoteField({ texts, hint, error, text, onText, isSending }: NoteFieldProps) {
  const control = {
    name: 'note',
    label: texts.label,
    hint,
    error,
    value: text,
    readOnly: isSending,
    autoComplete: 'off',
  };
  return texts.isLong ? (
    <TextArea {...control} onChange={({ target }) => onText(target.value)} />
  ) : (
    <Field {...control} onChange={({ target }) => onText(target.value)} />
  );
}

function ActionFailure({
  deed,
  c,
  failure,
  isOutdated,
}: Pick<ActionDialogProps, 'c' | 'failure' | 'isOutdated'> & { deed: Deed }) {
  const isHandover = deed === 'handover' || deed === 'takeover';
  const reasons = useReasonWords(c, failure);
  const done = doneWords[deed];
  if (!isRefusal(failure)) {
    return (
      <Notice kind="danger" title={`The case may have been ${done}, or not`}>
        {isHandover
          ? // Whoever has received the case may have handed it on, and a second handover would take it back.
            `${failureWords(failure)} Before it is sent again, the case is loaded to see whether it has counted.`
          : `${failureWords(failure)} Sending it again is safe: it counts only once.`}
      </Notice>
    );
  }
  return (
    <Notice kind="danger" title={`Not ${done}`}>
      {reasons.length === 0 ? (
        <p>{failureWords(failure)}</p>
      ) : (
        <ul className="grid list-disc gap-1 pl-5">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      <p className="mt-2">
        {isHandover && isOutdated
          ? 'The case could not be loaded again, so what you see may be out of date.'
          : deed === 'approve'
            ? `The case is still waiting for approval. ${nextStepWords(failure)}`
            : `The case is still “${statusWords[c.status]}”.`}
      </p>
    </Notice>
  );
}

/** When a desk that refuses would take the trade after all. The other reasons do not pass by themselves. */
const remedies: Partial<Record<IneligibilityReason, string>> = {
  PAST_CUTOFF: 'after the desk opens again',
  OPEN_LIMIT_REACHED:
    'once enough of another open case there is settled, or one is cancelled or rejected',
};

/** What an approver can do after a refused approval. */
function nextStepWords(failure: unknown): string {
  if (failure instanceof ApiFailure && failure.code === 'CONSENT_EXPIRED') {
    return 'You can try again once the consent is renewed. You can also reject it.';
  }
  const reasons = deskReasons(failure);
  if (reasons.length === 0) return 'You can try again later, or reject it.';
  const steps = reasons.flatMap((reason) => remedies[reason] ?? []);
  if (steps.length < reasons.length) return 'You can reject it.';
  return `You can try again ${steps.join(' and ')}. You can also reject it.`;
}

/** Why the desk refuses, in sentences; empty when it is not that, or the facts for them are missing. */
function useReasonWords(c: Case, failure: unknown): string[] {
  const desk = useDesks().data?.find(({ id }) => id === c.deskId);
  const client = useClients().data?.find(({ id }) => id === c.clientId);
  if (!desk || !client) return [];
  const trade = { currency: c.currency, jurisdiction: client.jurisdiction };
  return deskReasons(failure).map((reason) => reasonWords(reason, desk, trade));
}
