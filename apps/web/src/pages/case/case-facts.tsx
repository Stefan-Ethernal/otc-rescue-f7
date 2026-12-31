import type { Asset, Case, CaseSummary, Client, Desk, Side } from '@otc/contract';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { formatDay, formatMoment, formatMoney } from '../../lib/format';
import { useClients, useDesks } from '../../lib/queries';
import { jurisdictionName, teamName, zoneWords } from '../../lib/words';
import { Button } from '../../ui/button';
import { type Fact, Facts } from '../../ui/facts';
import { Notice } from '../../ui/notice';
import { Section } from '../../ui/page';

const sideWords: Record<Side, string> = { BUY: 'Buy', SELL: 'Sell' };

/** `Buy BTC for 600,000.00 EUR`. */
export function tradeWords(trade: {
  side: Side;
  asset: Asset;
  amount: string;
  currency: string;
}): string {
  return `${sideWords[trade.side]} ${trade.asset} for ${formatMoney(trade.amount, trade.currency)}`;
}

/** `2,400.00 EUR (0.40%)`. */
export function feeWords({ feeAmount, feePct, currency }: CaseSummary): string {
  return `${formatMoney(feeAmount, currency)} (${feePct}%)`;
}

/** Until when the client agrees, and in red when that is over. */
export function Consent({ client }: { client: Client }) {
  const day = formatDay(client.consentExpiresOn);
  if (client.consentValid) return `Until ${day}`;
  return <span className="text-danger">{`Ended on ${day}`}</span>;
}

/** When the desk takes trades: `Monday to Friday before 17:00, Berlin time`. */
export function hoursWords({ cutoff, timezone }: Desk): string {
  return `Monday to Friday before ${cutoff}, ${zoneWords(timezone)}`;
}

/** When an approval can count; without the hours while the desk is not known. */
export function useCountingWords({ deskId, deskName }: CaseSummary): string {
  const desk = useDesks().data?.find(({ id }) => id === deskId);
  return `Approvals count only while ${deskName} takes trades${desk ? `: ${hoursWords(desk)}` : ''}.`;
}

/** Everything about the trade, the client and the desk that a decision needs. */
export function CaseFacts({ c }: { c: Case }) {
  const clients = useClients();
  const desks = useDesks();
  const ofClient = (show: (client: Client) => ReactNode) =>
    valueOf(clients, ({ id }) => id === c.clientId, show);
  const ofDesk = (show: (desk: Desk) => ReactNode) =>
    valueOf(desks, ({ id }) => id === c.deskId, show);

  return (
    <Section title="Facts">
      <MissingFacts clients={clients} desks={desks} />
      <Group
        title="Trade"
        items={[
          { label: 'What', value: `${sideWords[c.side]} ${c.asset}` },
          { label: 'Amount', value: formatMoney(c.amount, c.currency) },
          { label: 'Fee of the desk', value: feeWords(c) },
        ]}
      />
      <Group
        title="Client"
        items={[
          { label: 'Name', value: c.clientName },
          {
            label: 'Jurisdiction',
            value: ofClient(({ jurisdiction }) => jurisdictionName(jurisdiction)),
          },
          { label: 'Consent to trade', value: ofClient((client) => <Consent client={client} />) },
        ]}
      />
      <Group
        title="Desk"
        items={[
          { label: 'Name', value: c.deskName },
          {
            label: 'Takes amounts',
            value: ofDesk(
              ({ min, max }) => `${formatMoney(min)} to ${formatMoney(max, c.currency)}`,
            ),
          },
          { label: 'Takes trades', value: ofDesk(hoursWords) },
          {
            label: 'Limit for open cases',
            value: ofDesk(
              ({ openLimit }) => `${formatMoney(openLimit, c.currency)}, both teams together`,
            ),
          },
        ]}
      />
      <Group
        title="Request"
        items={[
          { label: 'Owner', value: c.owner.name },
          { label: 'Created by', value: c.createdBy.name },
          { label: 'Created', value: formatMoment(c.createdAt) },
          { label: 'Team', value: teamName(c.teamId) },
        ]}
      />
    </Section>
  );
}

function Group({ title, items }: { title: string; items: readonly Fact[] }) {
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <h3 className="font-semibold">{title}</h3>
      <Facts items={items} />
    </div>
  );
}

/** What is shown of the one that is meant, or why it cannot be shown. */
export function valueOf<T>(
  { data, isPending }: UseQueryResult<T[]>,
  isIt: (item: T) => boolean,
  show: (item: T) => ReactNode,
): ReactNode {
  const item = data?.find(isIt);
  if (item !== undefined) return show(item);
  return <span className="font-normal text-quiet">{isPending ? 'Loading…' : 'Not known now'}</span>;
}

function MissingFacts({
  clients,
  desks,
}: {
  clients: UseQueryResult<Client[]>;
  desks: UseQueryResult<Desk[]>;
}) {
  const isMissing = ({ data, isError }: UseQueryResult) => isError && data === undefined;
  const missing = [
    ...(isMissing(clients) ? ["the client's jurisdiction and consent"] : []),
    ...(isMissing(desks) ? ["the desk's amounts and hours"] : []),
  ].join(' and ');
  if (missing === '') return null;
  const reload = () => {
    if (clients.isError) void clients.refetch();
    if (desks.isError) void desks.refetch();
  };
  return (
    <Notice
      kind="warning"
      action={
        <Button kind="secondary" onClick={reload}>
          Load them again
        </Button>
      }
    >
      {`${missing.charAt(0).toUpperCase()}${missing.slice(1)} could not be loaded.`}
    </Notice>
  );
}
