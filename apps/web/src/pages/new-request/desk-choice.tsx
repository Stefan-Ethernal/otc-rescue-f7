import type {
  Client,
  Desk,
  Eligibility,
  EligibleDesk,
  IneligibleDesk,
  TradeRequest,
} from '@otc/contract';
import { useQuery } from '@tanstack/react-query';
import { api, ApiFailure } from '../../lib/api';
import { formatMoment, formatMoney } from '../../lib/format';
import { eligibilityShape } from '../../lib/shapes';
import { failureWords, jurisdictionName, reasonWords } from '../../lib/words';
import { Button } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Step } from './step';
import { clientLabel, cutoffWords, remedyWords, tradeWords } from './words';

export interface Search {
  readonly trade: TradeRequest;
  /** Tells a repeated search from the ones before it. */
  readonly startedAt: number;
}

export interface DeskChoiceProps {
  search: Search;
  client: Client;
  clients: readonly Client[];
  desks: readonly Desk[];
  takesFocus: boolean;
  onChoose: (desk: EligibleDesk) => void;
}

/** Asks which desks can take the trade, anew for each search. */
export function DeskChoice({
  search,
  client,
  clients,
  desks,
  takesFocus,
  onChoose,
}: DeskChoiceProps) {
  const { trade } = search;
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['eligibility', search],
    queryFn: () => api('/api/eligibility', eligibilityShape, { method: 'POST', json: trade }),
    // An old answer is never shown again, and a new one never replaces what somebody is reading.
    gcTime: 0,
    staleTime: Infinity,
  });
  return (
    <Step title="2. Choose a desk" takesFocus={takesFocus}>
      <p>
        <span className="font-medium">{tradeWords(trade)}</span>
        <span className="text-quiet">{`, for ${clientLabel(client, clients)}`}</span>
      </p>
      <output className={data ? 'text-sm text-quiet' : 'sr-only'}>{data && summaryOf(data)}</output>
      {data ? (
        <Answer {...{ data, trade, client, desks, onChoose }} />
      ) : error ? (
        <SearchFailure error={error} isRetrying={isFetching} onRetry={() => void refetch()} />
      ) : (
        // As tall as the screen, so that the heading can already be scrolled to the top.
        <div className="min-h-dvh">
          <Skeleton label="Checking the desks" lines={5} />
        </div>
      )}
    </Step>
  );
}

function summaryOf({ asOf, eligible, ineligible }: Eligibility): string {
  const total = eligible.length + ineligible.length;
  return `${eligible.length} of ${total} desks can take this trade. Checked ${formatMoment(asOf)}.`;
}

function SearchFailure(props: { error: Error; isRetrying: boolean; onRetry: () => void }) {
  const { error, isRetrying, onRetry } = props;
  if (error instanceof ApiFailure && error.code === 'CONSENT_EXPIRED') {
    return (
      <Notice kind="warning" title="Nothing can be requested for this client">
        Its consent is not valid any more. Choose another client, or ask an administrator to import
        the renewed consent.
      </Notice>
    );
  }
  return (
    <Notice
      kind="danger"
      title="The desks could not be checked"
      action={
        <Button kind="secondary" busy={isRetrying} busyText="Trying…" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {`${failureWords(error)} What you entered is kept.`}
    </Notice>
  );
}

interface AnswerProps {
  data: Eligibility;
  trade: TradeRequest;
  client: Client;
  desks: readonly Desk[];
  onChoose: (desk: EligibleDesk) => void;
}

function Answer({ data: { eligible, ineligible }, trade, client, desks, onChoose }: AnswerProps) {
  const lowestFee = eligible.length > 1 ? eligible[0]?.feeAmount : undefined;
  const cutoffOf = (deskId: string) => {
    const desk = desks.find(({ id }) => id === deskId);
    return desk && `Takes trades before ${cutoffWords(desk)}`;
  };
  return (
    <>
      {eligible.length === 0 ? (
        <NoDesk {...{ ineligible, desks, trade, client }} />
      ) : (
        <ul className="grid gap-3">
          {eligible.map((desk, index) => (
            <li
              key={desk.deskId}
              className="grid items-center gap-x-6 gap-y-3 rounded-lg border border-line-strong p-4 sm:grid-cols-[1fr_auto_17rem]"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="text-lg font-semibold">{desk.deskName}</h3>
                {desk.feeAmount === lowestFee && (
                  <span className="rounded-md bg-settled-soft px-2 py-0.5 text-sm font-medium text-settled">
                    Lowest fee
                  </span>
                )}
                <p className="w-full text-sm text-quiet">{cutoffOf(desk.deskId)}</p>
              </div>
              <p className="tabular-nums sm:text-right">
                <span className="text-quiet">Fee </span>
                <span className="text-lg font-semibold">
                  {formatMoney(desk.feeAmount, trade.currency)}
                </span>
                <span className="block text-sm text-quiet">{`${desk.feePct} % of the amount`}</span>
              </p>
              <Button kind={index === 0 ? 'primary' : 'secondary'} onClick={() => onChoose(desk)}>
                {`Choose ${desk.deskName}`}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {ineligible.length > 0 && (
        <div className="grid gap-3">
          <h3 className="font-semibold">Desks that cannot take this trade</h3>
          <ul className="grid gap-x-8 divide-y divide-line border-y border-line">
            {ineligible.map((answer) => (
              <Refusal key={answer.deskId} {...{ answer, trade, client, desks }} />
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

interface RefusalProps {
  answer: IneligibleDesk;
  trade: TradeRequest;
  client: Client;
  desks: readonly Desk[];
}

function Refusal({ answer: { deskId, deskName, reasons }, trade, client, desks }: RefusalProps) {
  return (
    <li className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[14rem_1fr]">
      <h4 className="font-medium">{deskName}</h4>
      <Reasons {...{ deskId, reasons, desks }} currency={trade.currency} client={client} />
    </li>
  );
}

interface ReasonsProps {
  deskId: string;
  reasons: IneligibleDesk['reasons'];
  desks: readonly Desk[];
  currency: string;
  client: Client;
}

/** Every reason of a desk in words, one per line. */
export function Reasons({ deskId, reasons, desks, currency, client }: ReasonsProps) {
  const desk = desks.find(({ id }) => id === deskId);
  if (!desk) return <p>This desk is new here. Reload the page to see why.</p>;
  const { jurisdiction } = client;
  return (
    <ul className="grid gap-1">
      {reasons.map((reason) => (
        <li key={reason}>{reasonWords(reason, desk, { currency, jurisdiction })}</li>
      ))}
    </ul>
  );
}

interface NoDeskProps {
  ineligible: readonly IneligibleDesk[];
  desks: readonly Desk[];
  trade: TradeRequest;
  client: Client;
}

function NoDesk({ ineligible, desks, trade, client }: NoDeskProps) {
  const helps = ineligible.flatMap(({ deskId, deskName, reasons }) => {
    const desk = desks.find(({ id }) => id === deskId);
    const remedy = desk
      ? remedyWords(reasons, desk, trade)
      : 'reload the page to see what would help';
    return remedy === null ? [] : [{ deskId, deskName, remedy }];
  });
  return (
    <EmptyState title="No desk can take this trade now">
      {helps.length === 0 ? (
        <p>
          Another amount or currency would not help: each desk either has no agreement with us or
          does not take clients from {jurisdictionName(client.jurisdiction)}.
        </p>
      ) : (
        <>
          <p>This would help:</p>
          <ul className="mt-2 grid list-disc gap-1 pl-5">
            {helps.map(({ deskId, deskName, remedy }) => (
              <li key={deskId}>{`${deskName}: ${remedy}.`}</li>
            ))}
          </ul>
        </>
      )}
    </EmptyState>
  );
}
