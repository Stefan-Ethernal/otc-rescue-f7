import type { CaseSummary } from '@otc/contract';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { formatMoment } from '../lib/format';
import { usePendingCases } from '../lib/queries';
import { useSession } from '../lib/session';
import { failureWords } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { Facts } from '../ui/facts';
import { Notice } from '../ui/notice';
import { Page } from '../ui/page';
import { Skeleton } from '../ui/skeleton';
import { feeWords, tradeWords } from './case/case-facts';

export default function Approvals() {
  const query = usePendingCases();
  /** Each new try leads back to the heading, because the button that asked for it goes away. */
  const [tries, setTries] = useState(0);
  const tryAgain = () => {
    setTries(tries + 1);
    void query.refetch();
  };
  return (
    <Page
      title="Approvals"
      lead="Requests of your team that may only go ahead once an approver has agreed. The one that has waited longest is on top."
      focusKey={tries}
    >
      {query.error && <LoadingFailure query={query} onTryAgain={tryAgain} />}
      {query.data && <PendingCases cases={query.data} />}
      {query.isPending && <Skeleton label="Loading what waits for approval" lines={4} />}
    </Page>
  );
}

function LoadingFailure({
  query: { data, error, isFetching },
  onTryAgain,
}: {
  query: UseQueryResult<CaseSummary[]>;
  onTryAgain: () => void;
}) {
  return (
    <Notice
      kind={data ? 'warning' : 'danger'}
      title={data ? 'What you see may be out of date' : 'What waits for approval cannot be loaded'}
      action={
        <Button kind="secondary" busy={isFetching} busyText="Loading…" onClick={onTryAgain}>
          Try again
        </Button>
      }
    >
      {`${data ? 'The list could not be loaded again. ' : ''}${failureWords(error)}`}
    </Notice>
  );
}

function PendingCases({ cases }: { cases: readonly CaseSummary[] }) {
  const { user } = useSession();
  const own = cases.filter(({ createdBy }) => createdBy.id === user.id);
  const others = cases.filter(({ createdBy }) => createdBy.id !== user.id);
  return (
    <>
      {others.length === 0 ? (
        <EmptyState title="Nothing waits for your decision">
          New requests that need an approval appear here by themselves.
        </EmptyState>
      ) : (
        <CaseList title="Waiting for your decision" cases={others} />
      )}
      {own.length > 0 && (
        <CaseList
          title="Created by you"
          lead="Another approver of your team has to decide on these."
          cases={own}
          isOwn
        />
      )}
    </>
  );
}

interface CaseListProps {
  title: string;
  lead?: string;
  cases: readonly CaseSummary[];
  isOwn?: boolean;
}

function CaseList({ title, lead, cases, isOwn = false }: CaseListProps) {
  return (
    <section className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {lead && <p className="mt-1 text-quiet">{lead}</p>}
      </div>
      <ul aria-label={title} className="grid gap-4">
        {cases.map((item) => (
          <li
            key={item.id}
            className="grid items-center gap-x-6 gap-y-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-6"
          >
            <h3 className="text-lg font-semibold tabular-nums">{tradeWords(item)}</h3>
            <div className="sm:col-span-2 sm:row-start-2">
              <Facts
                items={[
                  { label: 'Client', value: item.clientName },
                  { label: 'Desk', value: item.deskName },
                  { label: 'Fee of the desk', value: feeWords(item) },
                  ...(isOwn ? [] : [{ label: 'Created by', value: item.createdBy.name }]),
                  { label: 'Waiting since', value: formatMoment(item.createdAt) },
                ]}
              />
            </div>
            <ButtonLink to={`/cases/${item.id}`} kind={isOwn ? 'secondary' : 'primary'}>
              {isOwn ? `Open ${item.id}` : `Decide on ${item.id}`}
            </ButtonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
