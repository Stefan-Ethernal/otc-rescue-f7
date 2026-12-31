import type { Case, CaseEvent, IneligibilityReason } from '@otc/contract';
import { type SubmitEvent, useId, useRef, useState } from 'react';
import { ApiFailure, deskReasons, isRefusal } from '../../lib/api';
import { amountLeft } from '../../lib/case-progress';
import { formatMoney } from '../../lib/format';
import { useClients, useDesks } from '../../lib/queries';
import { failureWords, reasonWords, statusWords } from '../../lib/words';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { type Fact, Facts } from '../../ui/facts';
import { Field, TextArea } from '../../ui/field';
import { Notice } from '../../ui/notice';
import type { CaseAction } from './allowed-actions';
import { Consent, feeWords, tradeWords, valueOf } from './case-facts';
import { eventWords } from './case-history';

interface NoteTexts {
  readonly label: string;
  readonly hint: (c: Case) => string;
  /** Said when it is missing; `null` where it may be. */
  readonly missing: string | null;
  readonly isLong: boolean;
}

interface ActionTexts {
  /** On the button of the page. */
  readonly name: string;
  /** Beside that button: what it is for. */
  readonly purpose: (c: Case) => string;
  /** The question of the dialog, and the button that does it. */
  readonly title: (c: Case) => string;
  readonly submit: string;
  readonly busy: string;
  /** What happens, and what cannot be undone. */
  readonly meaning: (c: Case) => string;
  readonly note: NoteTexts | null;
  readonly isDestructive: boolean;
}

const isPartlySettled = ({ status }: Case) => status === 'PARTIALLY_SETTLED';

export const actionTexts: Record<CaseAction, ActionTexts> = {
  approve: {
    name: 'Approve',
    purpose: () => 'The trade may go ahead.',
    title: ({ id }) => `Approve ${id}?`,
    submit: 'Approve the case',
    busy: 'Approving…',
    meaning: ({ deskName }) =>
      `You allow this trade to go ahead at ${deskName}. You cannot take an approval back, but the case can be cancelled until its first settlement, even if that covers only a part of the amount. The desk and the client's consent are checked once more.`,
    note: null,
    isDestructive: false,
  },
  reject: {
    name: 'Reject',
    purpose: () => 'The trade must not go ahead. You give a reason. This is final.',
    title: ({ id }) => `Reject ${id}?`,
    submit: 'Reject the case',
    busy: 'Rejecting…',
    meaning: () =>
      'The trade does not go ahead. This is final: to try again, somebody has to create a new request.',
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
        ? 'Settles all that is left. You need its reference. This is final.'
        : 'The trade is done, and you have the reference of its settlement. This is final.',
    title: ({ id }) => `Settle ${id}?`,
    submit: 'Settle the case',
    busy: 'Settling…',
    meaning: (c) =>
      `You record that ${isPartlySettled(c) ? `all that is left, ${formatMoney(amountLeft(c), c.currency)},` : `the trade with ${c.deskName}`} is settled. This is final: afterwards nobody can change or cancel the case.`,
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
    title: ({ id }) => `Cancel ${id}?`,
    submit: 'Cancel the case',
    busy: 'Cancelling…',
    meaning: () =>
      'The trade does not go ahead. This is final: to try again, somebody has to create a new request.',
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

export interface ActionDialogProps {
  action: CaseAction;
  c: Case;
  /** What happened to the case since the dialog opened. */
  news: readonly CaseEvent[];
  text: string;
  onText: (text: string) => void;
  isSending: boolean;
  /** Why it was not done the last time, or `null`. */
  failure: unknown;
  onSend: () => void;
  onClose: () => void;
}

/** Asks before an action, with the facts it is about. It stays open until the action has counted. */
export function ActionDialog(props: ActionDialogProps) {
  const { action, c, news, text, onText, isSending, failure, onSend, onClose } = props;
  const texts = actionTexts[action];
  const [isChecked, setIsChecked] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const note = texts.note;
  const problem = note ? problemOf(text, note.missing) : undefined;
  const isTooLong = problem !== undefined && text.trim() !== '';

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending) return;
    setIsChecked(true);
    if (problem === undefined) onSend();
    else form.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  };

  return (
    <Dialog
      open
      title={texts.title(c)}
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
            {texts.submit}
          </Button>
        </>
      }
    >
      <DialogFacts action={action} c={c} />
      <p>{texts.meaning(c)}</p>
      {news.map(({ type, by }) => (
        <Notice key={type} kind="warning">
          {`${by.name} ${eventWords[type]} it in the meantime. The case is now “${statusWords[c.status]}”.`}
        </Notice>
      ))}
      <form ref={form} id={formId} noValidate onSubmit={submit}>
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
      {failure !== null && <ActionFailure action={action} c={c} failure={failure} />}
    </Dialog>
  );
}

function DialogFacts({ action, c }: { action: CaseAction; c: Case }) {
  const consent = valueOf(
    useClients(),
    ({ id }) => id === c.clientId,
    (client) => <Consent client={client} />,
  );
  const forApproval: Fact[] = [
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
