import type { CaseStatus } from '@otc/contract';

export type CaseAction = 'approve' | 'reject' | 'settle' | 'cancel';

/** What a case can become; nothing makes it `PENDING` again. */
type NextStatus = Exclude<CaseStatus, 'PENDING'>;

const NOTHING = { approve: null, reject: null, settle: null, cancel: null } as const;

const NEXT: Readonly<Record<CaseStatus, Readonly<Record<CaseAction, NextStatus | null>>>> = {
  PENDING: { approve: 'APPROVED', reject: 'REJECTED', settle: null, cancel: 'CANCELLED' },
  APPROVED: { approve: null, reject: null, settle: 'SETTLED', cancel: 'CANCELLED' },
  REJECTED: NOTHING,
  SETTLED: NOTHING,
  CANCELLED: NOTHING,
};

/** The status after the action, or `null` when a case with this status does not allow it. */
export function nextStatus(status: CaseStatus, action: CaseAction): NextStatus | null {
  return NEXT[status][action];
}
