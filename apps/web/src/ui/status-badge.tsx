import type { CaseStatus } from '@otc/contract';
import { statusWords } from '../lib/words';

const colours: Record<CaseStatus, string> = {
  PENDING: 'bg-pending-soft text-pending',
  APPROVED: 'bg-approved-soft text-approved',
  PARTIALLY_SETTLED: 'bg-partly-settled-soft text-partly-settled',
  SETTLED: 'bg-settled-soft text-settled',
  REJECTED: 'bg-rejected-soft text-rejected',
  CANCELLED: 'bg-cancelled-soft text-cancelled',
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  return (
    <span
      className={`inline-block self-center justify-self-start rounded-md px-2 py-0.5 text-sm font-medium whitespace-nowrap ${colours[status]}`}
    >
      {statusWords[status]}
    </span>
  );
}
