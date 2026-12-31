import type { CaseSummary, TradeRequest } from '@otc/contract';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { formatMoment } from '../../lib/format';
import { casePageShape } from '../../lib/shapes';
import { statusWords } from '../../lib/words';
import { Notice } from '../../ui/notice';

/** Names the team's open cases for the same trade, in case somebody has requested it already. */
export function SameTrades({ trade, clientName }: { trade: TradeRequest; clientName: string }) {
  const query = new URLSearchParams({ q: clientName, pageSize: '100' });
  const { data, isError } = useQuery({
    queryKey: ['cases', 'of-client', clientName],
    queryFn: () => api(`/api/cases?${query}`, casePageShape),
  });
  if (isError) {
    // Also when an older list is still there: a colleague may have created the case since.
    return (
      <p className="text-sm text-quiet">
        Whether your team already has a case for this trade could not be checked. You can still go
        on.
      </p>
    );
  }
  if (!data) return null;

  const cases = data.items.filter((each) => isOpen(each) && isSameTrade(each, trade));
  if (cases.length === 0) return null;
  return (
    <Notice kind="warning" title="Your team already has an open case for this trade">
      <p>
        The client, the trade and the amount are the same. Create another only if you need both.
      </p>
      <ul className="mt-2 grid gap-1">
        {cases.map((one) => (
          <li key={one.id}>
            <Link to={`/cases/${one.id}`} className="font-semibold underline">
              {one.id}
            </Link>
            {`: ${statusWords[one.status]}, ${one.deskName}, ${whoseWords(one)}, ${formatMoment(one.createdAt)}`}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** Names the creator, who usually owns it, and the owner where that is somebody else. */
function whoseWords({ owner, createdBy }: CaseSummary): string {
  return owner.id === createdBy.id
    ? `by ${createdBy.name}`
    : `owned by ${owner.name}, created by ${createdBy.name}`;
}

function isOpen({ status }: CaseSummary): boolean {
  return status === 'PENDING' || status === 'APPROVED' || status === 'PARTIALLY_SETTLED';
}

function isSameTrade(one: TradeRequest, other: TradeRequest): boolean {
  return (
    one.clientId === other.clientId &&
    one.side === other.side &&
    one.asset === other.asset &&
    one.currency === other.currency &&
    one.amount === other.amount
  );
}
