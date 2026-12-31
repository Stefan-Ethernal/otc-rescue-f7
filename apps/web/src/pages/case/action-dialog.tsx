import type { Case, IneligibilityReason, User } from '@otc/contract';
import { type SubmitEvent, useId, useRef, useState } from 'react';
import { ApiFailure, deskReasons, isRefusal } from '../../lib/api';
import { type AmountReading, hundredths, readAmount } from '../../lib/amount';
import { amountLeft, approvalsMissing } from '../../lib/case-progress';
import { formatMoment, formatMoney } from '../../lib/format';
import { useClients, useDesks } from '../../lib/queries';
import { failureWords, reasonWords, statusWords } from '../../lib/words';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { type Fact, Facts } from '../../ui/facts';
import { Field, TextArea } from '../../ui/field';
import { Notice } from '../../ui/notice';
import type { CaseAction } from './allowed-actions';
import { Consent, feeWords, tradeWords, valueOf } from './case-facts';
import { deedWords, settlementAt, TypedText } from './case-history';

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
  /** What happens, and what cannot be undone. */
  readonly meaning: string;
}

interface ActionTexts {
  /** On the button of the page. */
  readonly name: string;
  /** Beside that button: what it is for. */
  readonly purpose: (c: Case) => string;
  /** What the dialog asks. A settlement depends on its amount, `null` while that is not valid. */
  readonly question: (c: Case, amount: string | null) => Question;
  readonly busy: string;
  readonly note: NoteTexts | null;
  readonly isDestructive: boolean;
}

const isPartlySettled = ({ status }: Case) => status === 'PARTIALLY_SETTLED';

/** `250,000.00 EUR`, as much as is still to be settled. */
export const leftWords = (c: Case) => formatMoney(amountLeft(c), c.currency);

/** Whether another approval is needed after the next one. */
const needsAnother = (c: Case) => approvalsMissing(c) > 1;

function rejectionWords({ approvals }: Case): string {
  const [first] = approvals;
  return first ? `This ends the case, although ${first.by.name} has approved it.` : '';
}

/** Why an approval counts for the trade, or not yet. */
function approvalMeaning(c: Case): string {
  const undo =
    "You cannot take an approval back, but the case can be cancelled until its first settlement, even if that covers only a part of the amount. The desk and the client's consent are checked once more.";
  if (needsAnother(c)) {
    return `One more approval is needed after yours, by another approver. Until then the trade at ${c.deskName} must not go ahead. You can still reject the case while it waits. ${undo}`;
  }
  const last = c.approvalsNeeded > 1 ? 'Yours is the last approval that is needed. ' : '';
  return `${last}You allow this trade to go ahead at ${c.deskName}. ${undo}`;
}

function settlementQuestion(c: Case, amount: string | null): Question {
  if (amount === null) {
    return {
      title: `Settle ${c.id}?`,
      submit: 'Settle',
      meaning: 'What you record as settled is final: nobody can change it afterwards.',
    };
  }
  if (amount !== amountLeft(c)) {
    return {
      title: `Settle a part of ${c.id}?`,
      submit: 'Settle this part',
      meaning: `You record that ${formatMoney(amount, c.currency)} of the trade with ${c.deskName} is settled. The case stays open until the rest is settled too. This is final: afterwards nobody can change it or cancel the case.`,
    };
  }
  return {
    title: isPartlySettled(c) ? `Settle the rest of ${c.id}?` : `Settle ${c.id}?`,
    submit: isPartlySettled(c) ? 'Settle the rest' : 'Settle the case',
    meaning: `You record that ${isPartlySettled(c) ? `all that is left, ${leftWords(c)},` : `the trade with ${c.deskName}`} is settled. This is final: afterwards nobody can change or cancel the case.`,
  };
}

export const actionTexts: Record<CaseAction, ActionTexts> = {
  approve: {
    name: 'Approve',
    purpose: (c) =>
      needsAnother(c)
        ? 'The first of two approvals. The trade waits for the second.'
        : 'The trade may go ahead.',
    question: (c) => ({
      title: `Approve ${c.id}?`,
      submit: 'Approve the case',
      meaning: approvalMeaning(c),
    }),
    busy: 'Approving…',
    note: null,
    isDestructive: false,
  },
  reject: {
    name: 'Reject',
    purpose: (c) =>
      `${rejectionWords(c)} The trade must not go ahead. You give a reason. This is final.`.trim(),
    question: (c) => ({
      title: `Reject ${c.id}?`,
      submit: 'Reject the case',
      meaning:
        `${rejectionWords(c)} The trade does not go ahead. This is final: to try again, somebody has to create a new request.`.trim(),
    }),
    busy: 'Rejecting…',
    note: {
      label: 'Reason',
      hint: ({ createdBy }) => `${createdBy.name} and the team read it in the history.`,
      missing: 'Enter the reason, so that the team knows why.',
      isLong: true,
    },
    isDestructive: true,
  },
  settle: {
    name: 'Settle',
    purpose: (c) =>
      isPartlySettled(c)
        ? `${leftWords(c)} is left. Settle all of it, or another part. You need the reference. This is final.`
        : 'The trade is done, and you have the reference of its settlement. This is final.',
    question: settlementQuestion,
    busy: 'Settling…',
    note: {
      label: 'Reference of the settlement',
      hint: () => 'The number or text by which the settlement can be found.',
      missing: 'Enter the reference of the settlement.',
      isLong: false,
    },
    isDestructive: false,
  },
  cancel: {
    name: 'Cancel the case',
    purpose: () => 'The trade is no longer wanted. This is final.',
    question: ({ id }) => ({
      title: `Cancel ${id}?`,
      submit: 'Cancel the case',
      meaning:
        'The trade does not go ahead. This is final: to try again, somebody has to create a new request.',
    }),
    busy: 'Cancelling…',
    note: {
      label: 'Reason (optional)',
      hint: () => 'The team reads it in the history.',
      missing: null,
      isLong: true,
    },
    isDestructive: true,
  },
};

/** What an action makes of the case: `approved`. */
export const doneWords: Record<CaseAction, string> = {
  approve: 'approved',
  reject: 'rejected',
  settle: 'settled',
  cancel: 'cancelled',
};

const MAX_LENGTH = 500;

/** What is wrong with the text, in characters as the API counts them. */
function problemOf(text: string, missing: string | null): string | undefined {
  const tooMany = Array.from(text).length - MAX_LENGTH;
  if (tooMany > 0)
    return `This is ${tooMany} ${tooMany === 1 ? 'character' : 'characters'} too many. Shorten it.`;
  return text.trim() === '' && missing !== null ? missing : undefined;
}

/** What a person may settle now: a valid amount, and not more than is left. */
function readSettlement(c: Case, typed: string): AmountReading {
  const reading = readAmount(typed);
  if (!reading.ok || hundredths(reading.amount) <= hundredths(amountLeft(c))) return reading;
  return { ok: false, problem: `Only ${leftWords(c)} is left. Enter that or less.` };
}

/** Why a settlement was not even sent. */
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
  const { action, c, user, news, amount, onAmount, text, onText, isSending } = props;
  const { failure, blocked, isOutdated, onSend, onClose } = props;
  const texts = actionTexts[action];
  const [isChecked, setIsChecked] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const note = texts.note;
  const problem = note ? problemOf(text, note.missing) : undefined;
  const isTooLong = problem !== undefined && text.trim() !== '';
  const reading = action === 'settle' ? readSettlement(c, amount) : null;
  const isAmountWrong = reading?.ok === false;
  const question = texts.question(c, reading?.ok ? reading.amount : null);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending) return;
    setIsChecked(true);
    if (problem === undefined && !isAmountWrong) onSend();
    else {
      const wrong = isAmountWrong ? '[name=amount]' : '[name=note]';
      form.current?.querySelector<HTMLElement>(wrong)?.focus();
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
          <Button kind="secondary" busy={isSending} onClick={onClose}>
            Go back
          </Button>
          <Button
            type="submit"
            form={formId}
            kind={texts.isDestructive ? 'danger' : 'primary'}
            busy={isSending}
            busyText={texts.busy}
          >
            {question.submit}
          </Button>
        </>
      }
    >
      <DialogFacts action={action} c={c} />
      <p>{question.meaning}</p>
      {news.length > 0 && <News c={c} user={user} news={news} />}
      <form ref={form} id={formId} noValidate onSubmit={submit} className="grid gap-4">
        {reading && (
          <Field
            name="amount"
            label={`Amount in ${c.currency}`}
            hint={afterwardsWords(c, reading)}
            error={reading.ok ? undefined : reading.problem}
            value={amount}
            readOnly={isSending}
            inputMode="decimal"
            autoComplete="off"
            onChange={({ target }) => onAmount(target.value)}
          />
        )}
        {note && (
          <NoteField
            texts={note}
            hint={`${note.hint(c)} ${Array.from(text).length} of ${MAX_LENGTH} characters.`}
            error={isChecked || isTooLong ? problem : undefined}
            text={text}
            onText={onText}
            isSending={isSending}
          />
        )}
      </form>
      {blocked && <NotSent blocked={blocked} />}
      {failure !== null &&
        (action === 'settle' ? (
          <SettlementRefusal c={c} failure={failure} isOutdated={isOutdated} />
        ) : (
          <ActionFailure action={action} c={c} failure={failure} />
        ))}
    </Dialog>
  );
}

/** What will be left after a settlement of this amount. */
function afterwardsWords(c: Case, reading: AmountReading): string {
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

function NotSent({ blocked }: { blocked: Blocked }) {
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
  const approvedSoFar: Fact = {
    label: 'Approved so far',
    value: c.approvals.map(({ by, at }) => <p key={by.id}>{`${by.name}, ${formatMoment(at)}`}</p>),
  };
  const forApproval: Fact[] = [
    ...(c.approvals.length > 0 ? [approvedSoFar] : []),
    { label: 'Consent to trade', value: consent },
    { label: 'Fee of the desk', value: feeWords(c) },
    { label: 'Created by', value: c.createdBy.name },
  ];
  return (
    <Facts
      items={[
        { label: 'Trade', value: tradeWords(c) },
        { label: 'Client', value: c.clientName },
        { label: 'Desk', value: c.deskName },
        ...(action === 'approve' ? forApproval : []),
        ...(action === 'settle' && isPartlySettled(c)
          ? [{ label: 'Settled so far', value: formatMoney(c.settledAmount, c.currency) }]
          : []),
      ]}
    />
  );
}

interface NoteFieldProps {
  texts: NoteTexts;
  hint: string;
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

function ActionFailure({ action, c, failure }: { action: CaseAction; c: Case; failure: unknown }) {
  const reasons = useReasonWords(c, failure);
  const done = doneWords[action];
  if (!isRefusal(failure)) {
    return (
      <Notice kind="danger" title={`The case may have been ${done}, or not`}>
        {`${failureWords(failure)} Sending it again is safe: it counts only once.`}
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
        {action === 'approve'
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
