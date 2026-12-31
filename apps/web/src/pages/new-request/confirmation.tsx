import type { Client, CreateCaseRequest, Desk, TradeRequest } from '@otc/contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { useSession } from '../../lib/session';
import { caseShape } from '../../lib/shapes';
import { failureWords } from '../../lib/words';
import { Button, ButtonLink } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Facts } from '../../ui/facts';
import { Notice } from '../../ui/notice';
import { approvalsNeeded } from '../../lib/amount';
import type { Confirmation } from './draft';
import { SameTrades } from './same-trades';
import { Step } from './step';
import { approvalWords, assetWords, cutoffWords, sideWords } from './words';

export interface ConfirmStepProps {
  confirmation: Confirmation;
  /** The client and the desk of the confirmation, once they are loaded. */
  client: Client | undefined;
  desk: Desk | undefined;
  /** The request was sent, and no clear answer came back. */
  isUnclear: boolean;
  takesFocus: boolean;
  /** Called before the request leaves, so that a reload in between finds the open question. */
  onSending: () => void;
  onCreated: (caseId: string) => void;
  onFailed: (error: unknown) => void;
  /** Back to the desks and the entry, while nothing has been sent. */
  onBack: () => void;
  /** The person says that the case does not exist. */
  onStartAnew: () => void;
}

/** The last look before the case is created. After an unclear answer it asks to settle that first. */
export function ConfirmStep(props: ConfirmStepProps) {
  const { confirmation, client, desk, isUnclear, takesFocus } = props;
  const { onSending, onCreated, onFailed, onBack, onStartAnew } = props;
  const { trade, requestId } = confirmation;
  const [isSending, setIsSending] = useState(false);
  const [failures, setFailures] = useState<readonly unknown[]>([]);
  const { mutate } = useMutation({
    mutationFn: (json: CreateCaseRequest) => api('/api/cases', caseShape, { method: 'POST', json }),
  });

  const send = () => {
    onSending();
    setIsSending(true);
    // These two are not called once the person has left the page: a late answer leads nowhere.
    mutate(
      { ...trade, deskId: confirmation.desk.deskId, requestId },
      {
        onSuccess: ({ id }) => onCreated(id),
        onError: (error) => {
          setIsSending(false);
          setFailures([...failures, error]);
          onFailed(error);
        },
      },
    );
  };

  return (
    <Step
      key={failures.length} // each failure is told from the heading on
      title={isUnclear ? 'Was the case created?' : '3. Check and confirm'}
      takesFocus={takesFocus || failures.length > 0}
    >
      {isUnclear && <UnclearNotice failure={failures.at(-1)} />}
      <RequestFacts confirmation={confirmation} desk={desk} />
      {!isUnclear && <Consequence trade={trade} desk={desk} />}
      {!isUnclear && client && <SameTrades trade={trade} clientName={client.name} />}
      {isUnclear ? (
        <SettleActions isSending={isSending} onRetry={send} onStartAnew={onStartAnew} />
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button
            busy={isSending}
            busyText="Creating the case…"
            onClick={({ detail }) => {
              // The second click of a double click on a desk lands here, and confirms nothing.
              if (detail < 2) send();
            }}
            className="max-sm:w-full"
          >
            Create the case
          </Button>
          <Button kind="secondary" disabled={isSending} onClick={onBack} className="max-sm:w-full">
            Go back and change
          </Button>
        </div>
      )}
    </Step>
  );
}

function RequestFacts({
  confirmation: { trade, clientName, desk: offer },
  desk,
}: {
  confirmation: Confirmation;
  desk: Desk | undefined;
}) {
  return (
    <div className="max-w-3xl">
      <Facts
        items={[
          { label: 'Client', value: clientName },
          { label: 'Trade', value: `${sideWords[trade.side]} ${assetWords[trade.asset]}` },
          { label: 'Amount', value: formatMoney(trade.amount, trade.currency) },
          { label: 'Desk', value: offer.deskName },
          {
            label: 'Fee of the desk',
            value: `${formatMoney(offer.feeAmount, trade.currency)} (${offer.feePct} %)`,
          },
          ...(desk
            ? [{ label: 'The desk takes trades', value: `before ${cutoffWords(desk)}` }]
            : []),
        ]}
      />
    </div>
  );
}

function Consequence({ trade, desk }: { trade: TradeRequest; desk: Desk | undefined }) {
  const { user } = useSession();
  const needed = approvalsNeeded(trade.amount);
  const approvals = needed === 2 ? 'Both approvals' : 'The approval';
  return (
    <div className="border-t border-line pt-4">
      <h3 className="font-semibold">What happens when you confirm</h3>
      <p className="mt-1 max-w-prose">
        {`The case is created. ${approvalWords(trade.amount, trade.currency, user.role)}`}
        {desk &&
          needed > 0 &&
          ` ${approvals} must come before ${cutoffWords(desk)}, or wait until the desk is open again.`}
      </p>
      <p className="mt-2 max-w-prose">
        Your team sees the case. Once it is approved, somebody settles it, all at once or in parts,
        each with the reference of the settlement. The case ends when all of it is settled. Until
        something is settled, you can cancel it.
      </p>
    </div>
  );
}

function UnclearNotice({ failure }: { failure: unknown }) {
  return (
    <Notice kind="warning" title="The case may already exist">
      <p>
        No clear answer came back. Try again: that opens the case if it exists, and never creates a
        second case. Until this is settled, the request cannot be changed.
      </p>
      {failure !== undefined && (
        <p className="mt-1">{`What went wrong: ${failureWords(failure)}`}</p>
      )}
    </Notice>
  );
}

interface SettleActionsProps {
  isSending: boolean;
  onRetry: () => void;
  onStartAnew: () => void;
}

function SettleActions({ isSending, onRetry, onStartAnew }: SettleActionsProps) {
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Button
          busy={isSending}
          busyText="Trying again…"
          onClick={onRetry}
          className="max-sm:w-full"
        >
          Try again
        </Button>
        <ButtonLink to="/cases" kind="secondary" className="max-sm:w-full">
          Look at the cases first
        </ButtonLink>
      </div>
      <div className="border-t border-line pt-4">
        <p className="text-quiet">You looked at the cases, and this one is not in the list?</p>
        <Button
          kind="quiet"
          disabled={isSending}
          onClick={() => setIsAsking(true)}
          className="-ml-4 max-sm:ml-0 max-sm:w-full"
        >
          The case is not there
        </Button>
      </div>
      <Dialog
        open={isAsking}
        title="Start a new request?"
        onClose={() => setIsAsking(false)}
        actions={
          <>
            <Button kind="quiet" onClick={() => setIsAsking(false)}>
              Go back
            </Button>
            <Button kind="secondary" onClick={onStartAnew}>
              Start a new request
            </Button>
            <Button
              onClick={() => {
                setIsAsking(false);
                onRetry();
              }}
            >
              Try again
            </Button>
          </>
        }
      >
        <p>
          The first request may still arrive. If you then create the same case again, there are two,
          and one has to be cancelled.
        </p>
        <p>Trying again is the safe way: it never creates a second case.</p>
      </Dialog>
    </>
  );
}
