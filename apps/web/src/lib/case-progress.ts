import type { CaseSummary, User } from '@otc/contract';
import { hundredths } from './amount';

/** Whether the case waits for the approval of this very person. */
export function waitsFor(user: User, c: CaseSummary): boolean {
  return (
    c.status === 'PENDING' &&
    user.role === 'APPROVER' &&
    user.id !== c.createdBy.id &&
    !hasApproved(user, c)
  );
}

export function hasApproved(user: User, { approvals }: CaseSummary): boolean {
  return approvals.some(({ by }) => by.id === user.id);
}

/** An older case may be approved with fewer than a new one needs: nothing is missing there. */
export function approvalsMissing({ status, approvalsNeeded, approvals }: CaseSummary): number {
  return status === 'PENDING' ? approvalsNeeded - approvals.length : 0;
}

/** What is still to be settled, with two decimals. */
export function amountLeft({ amount, settledAmount }: CaseSummary): string {
  const digits = (hundredths(amount) - hundredths(settledAmount)).toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
