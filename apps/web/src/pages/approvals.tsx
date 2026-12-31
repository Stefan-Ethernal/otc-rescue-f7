import type { CaseSummary, Desk, User } from '@otc/contract';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import {
  approverNames,
  givenWords,
  neededWords,
  TWO_BESIDES_YOU,
  urgentWords,
} from '../lib/approval-words';
import { approvalsMissing, hasApproved, hasOwned, isOwner, waitsFor } from '../lib/case-progress';
import { formatMoment } from '../lib/format';
import { useDesks, usePendingCases } from '../lib/queries';
import { useSession } from '../lib/session';
import { failureWords, zoneWords } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { type Fact, Facts } from '../ui/facts';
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
      lead="Cases of your team that cannot go ahead before they are approved. In each section, the one that has waited longest is on top."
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
  const { data: desks } = useDesks();
  const owned = cases.filter((each) => hasOwned(user, each));
  const waiting = cases.filter((each) => waitsFor(user, each));
  const approved = cases.filter((each) => hasApproved(user, each));
  return (
    <>
      {waiting.length === 0 ? (
        <EmptyState title="Nothing waits for your decision">
          New cases that need an approval appear here by themselves.
        </EmptyState>
      ) : (
        <CaseList title="Waiting for your decision" cases={waiting} desks={desks} />
      )}
      {approved.length > 0 && (
        <CaseList
          title="Approved by you"
          lead={`Until another approver decides, you can still reject or cancel these. ${urgentWords(user)}`}
          cases={approved}
          isDone
        />
      )}
      {owned.length > 0 && (
        <CaseList
          title="Owned by you now or before"
          lead={`Nobody decides on a case that they own or have ever owned, so other approvers of your team have to. ${urgentWords(user)}`}
          cases={owned}
          isDone
        />
      )}
    </>
  );
}

interface CaseListProps {
  title: string;
  lead?: string;
  cases: readonly CaseSummary[];
  /** With them, each case says until when its desk takes trades. */
  desks?: readonly Desk[] | undefined;
  /** This person can add no approval. */
  isDone?: boolean;
}

function CaseList({ title, lead, cases, desks, isDone = false }: CaseListProps) {
  const { user } = useSession();
  return (
    <section className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {lead && <p className="mt-1 max-w-prose text-quiet">{lead}</p>}
      </div>
      <ul aria-label={title} className="grid gap-4">
        {cases.map((item) => (
          <li
            key={item.id}
            className="grid items-center gap-x-6 gap-y-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-6"
          >
            <h3 className="text-lg font-semibold tabular-nums">{tradeWords(item)}</h3>
            <div className="grid gap-4 sm:col-span-2 sm:row-start-2">
              <p className="max-w-prose">{progressWords(user, item)}</p>
              <Facts
                items={[
                  { label: 'Client', value: item.clientName },
                  { label: 'Waiting since', value: formatMoment(item.createdAt) },
                  { label: 'Desk', value: item.deskName },
                  ...hoursOf(desks?.find(({ id }) => id === item.deskId)),
                  { label: 'Fee of the desk', value: feeWords(item) },
                  ...peopleOf(item),
                ]}
              />
            </div>
            <ButtonLink to={`/cases/${item.id}`} kind={isDone ? 'secondary' : 'primary'}>
              {isDone ? `Open ${item.id}` : `Decide on ${item.id}`}
            </ButtonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Whose case it is, and who created it. */
function peopleOf({ owner, createdBy }: CaseSummary): Fact[] {
  if (owner.id === createdBy.id) return [{ label: 'Owner and creator', value: owner.name }];
  return [
    { label: 'Owner', value: owner.name },
    { label: 'Created by', value: createdBy.name },
  ];
}

/** In the words of the page of the case; nothing while the desk is not known. */
function hoursOf(desk: Desk | undefined): Fact[] {
  if (!desk) return [];
  const value = `Monday to Friday before ${desk.cutoff}, ${zoneWords(desk.timezone)}`;
  return [{ label: 'Takes trades', value }];
}

/** Which approvals a pending case has, and whose it still needs. */
function progressWords(user: User, c: CaseSummary): string {
  const isLast = approvalsMissing(c) === 1;
  const given = c.approvals.length > 0 ? `${givenWords(c, user)}. ` : '';
  if (waitsFor(user, c)) {
    if (given) return `${given}Yours is the last approval needed.`;
    return isLast
      ? 'Your approval is enough.'
      : 'No approval yet. After yours, one more approver has to approve before the trade can go ahead.';
  }
  if (c.previousOwners.length > 0) return given + neededWords(c, user);

  const isOwn = isOwner(user, c);
  if (isOwn && !given) {
    return isLast
      ? 'Another approver of your team has to approve. If there is none, the case waits.'
      : TWO_BESIDES_YOU;
  }
  // Nobody here knows whether the creator is an approver, so the sentence excludes them either way.
  const excluded = isOwn ? approverNames(c) : `${c.createdBy.name}, who created it`;
  return `${given}One more approval is needed, from an approver other than you and ${excluded}. If there is none, the case waits.`;
}
