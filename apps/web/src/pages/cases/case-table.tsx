import type { Asset, CaseStatus, CaseSummary, Side } from '@otc/contract';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { amountLeft, approvalsMissing } from '../../lib/case-progress';
import { formatMoment, formatMoney } from '../../lib/format';
import { teamName } from '../../lib/words';
import { StatusBadge } from '../../ui/status-badge';

const sideWords: Record<Side, string> = { BUY: 'Buy', SELL: 'Sell' };

const names = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** Who has to act on an approved case. For a pending one, the missing approvals say it. */
const nextSteps: Partial<Record<CaseStatus, string>> = {
  APPROVED: 'Waiting for the team to settle it',
  PARTIALLY_SETTLED: 'Waiting for the team to settle the rest',
};

const columns = ['Case', 'Client', 'Trade', 'Amount', 'Desk', 'Status', 'Created'] as const;

export interface CaseTableProps {
  cases: readonly CaseSummary[];
  /** For someone who sees the cases of both teams. */
  showTeam: boolean;
  /** The next list is still loading. */
  isOld: boolean;
}

/** A table where there is room for its columns; below that, each row is a card. */
export function CaseTable({ cases, showTeam, isOld }: CaseTableProps) {
  return (
    <div className="lg:overflow-hidden lg:rounded-xl lg:border lg:border-line lg:bg-surface">
      <table
        aria-busy={isOld}
        aria-label="Cases, newest first"
        className={`w-full max-lg:block ${isOld ? 'opacity-70' : ''}`}
      >
        <thead className="max-lg:sr-only">
          <tr className="text-left text-sm text-quiet">
            {columns.map((name) => (
              <th
                key={name}
                scope="col"
                className={`px-3 py-3 font-medium first:pl-5 last:pr-5 ${name === 'Amount' ? 'text-right' : ''}`}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-lg:grid max-lg:gap-3">
          {cases.map((one) => (
            <CaseRow key={one.id} one={one} showTeam={showTeam} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CaseRow({ one, showTeam }: { one: CaseSummary; showTeam: boolean }) {
  return (
    <tr className="relative hover:bg-accent-soft max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-3 max-lg:rounded-xl max-lg:border max-lg:border-line max-lg:bg-surface max-lg:p-4 lg:border-t lg:border-line">
      <Cell className="max-lg:order-1 max-lg:col-start-1 max-lg:row-start-1">
        {/* The link covers its whole row, which is then easy to hit with one stop for the keyboard. */}
        <Link
          to={`/cases/${encodeURIComponent(one.id)}`}
          className="font-semibold whitespace-nowrap text-accent underline-offset-4 after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
        >
          {one.id}
        </Link>
      </Cell>
      <Cell className="max-lg:order-3 max-lg:col-span-2" label="Client">
        <span className="font-medium">{one.clientName}</span>
        {showTeam && <Quiet>{`Team ${teamName(one.teamId)}`}</Quiet>}
      </Cell>
      <Cell className="max-lg:order-4 lg:whitespace-nowrap" label="Trade">
        {tradeWords(one.side, one.asset)}
      </Cell>
      <Cell className="max-lg:order-5 lg:text-right" label="Amount">
        <span className="font-medium tabular-nums lg:whitespace-nowrap">
          {formatMoney(one.amount, one.currency)}
        </span>
      </Cell>
      <Cell className="max-lg:order-6" label="Desk">
        {one.deskName}
      </Cell>
      {/* On a card it begins beside the number, and its words have the whole width below. */}
      <Cell className="max-lg:order-2 max-lg:col-span-2 max-lg:col-start-1 max-lg:row-start-1">
        <div className="max-lg:text-right">
          <StatusBadge status={one.status} />
        </div>
        <Progress one={one} />
        {nextSteps[one.status] && <Quiet>{nextSteps[one.status]}</Quiet>}
      </Cell>
      <Cell className="max-lg:order-7" label="Created">
        <time dateTime={one.createdAt}>{formatMoment(one.createdAt)}</time>
        <Quiet>{`by ${one.createdBy.name}`}</Quiet>
      </Cell>
    </tr>
  );
}

/** Who has approved, what is missing, and how much is settled and left. */
function Progress({ one }: { one: CaseSummary }) {
  const missing = approvalsMissing(one);
  return (
    <>
      {approvalWords(one) && <Line>{approvalWords(one)}</Line>}
      {missing > 0 && (
        <Line>{missing === 1 ? '1 approval is missing' : `${missing} approvals are missing`}</Line>
      )}
      {one.status === 'PARTIALLY_SETTLED' && (
        <Line>
          <Money>{formatMoney(one.settledAmount)}</Money>
          {' of '}
          <Money>{formatMoney(one.amount, one.currency)}</Money>
          {' settled, '}
          <Money>{formatMoney(amountLeft(one), one.currency)}</Money>
          {' left'}
        </Line>
      )}
    </>
  );
}

/** `null` without an approval, and where the case ended without the trade. */
function approvalWords(one: CaseSummary): string | null {
  if (one.approvals.length === 0) return null;
  if (one.status === 'PENDING') return givenWords(one);
  if (one.status === 'REJECTED' || one.status === 'CANCELLED') return null;
  return `Approved by ${approverNames(one)}`;
}

/** `1 of 2 approvals: Nadia Berg`, for a pending case that has one. */
export function givenWords(one: CaseSummary): string {
  return `${one.approvals.length} of ${one.approvalsNeeded} approvals: ${approverNames(one)}`;
}

function approverNames({ approvals }: CaseSummary): string {
  return names.format(approvals.map(({ by }) => by.name));
}

function tradeWords(side: Side, asset: Asset): string {
  return `${sideWords[side]} ${asset}`;
}

/** `label` names the value on a card, where no column does. */
function Cell({
  label,
  className,
  children,
}: {
  label?: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <td
      className={`min-w-0 align-top [overflow-wrap:anywhere] lg:px-3 lg:py-3.5 lg:text-sm lg:first:pl-5 lg:last:pr-5 ${className}`}
    >
      {label && (
        <span aria-hidden="true" className="block text-sm text-quiet lg:hidden">
          {label}
        </span>
      )}
      {children}
    </td>
  );
}

function Line({ children }: { children: ReactNode }) {
  return <span className="mt-1 block text-sm">{children}</span>;
}

/** An amount that no line of the table ends inside. */
function Money({ children }: { children: string }) {
  return <span className="tabular-nums lg:whitespace-nowrap">{children}</span>;
}

function Quiet({ children }: { children: ReactNode }) {
  return <span className="mt-0.5 block text-sm text-quiet">{children}</span>;
}
