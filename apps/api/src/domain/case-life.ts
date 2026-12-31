import type { CaseStatus } from '@otc/contract';

export type CaseAction = 'approve' | 'reject' | 'settle' | 'cancel';

/** What an action can make of a case. Nothing makes it `PENDING` again, or settles a part of it yet. */
type NextStatus = Exclude<CaseStatus, 'PENDING' | 'PARTIALLY_SETTLED'>;

const NOTHING = { approve: null, reject: null, settle: null, cancel: null } as const;

const NEXT: Readonly<Record<CaseStatus, Readonly<Record<CaseAction, NextStatus | null>>>> = {
  PENDING: { approve: 'APPROVED', reject: 'REJECTED', settle: null, cancel: 'CANCELLED' },
  APPROVED: { approve: null, reject: null, settle: 'SETTLED', cancel: 'CANCELLED' },
  PARTIALLY_SETTLED: NOTHING,
  REJECTED: NOTHING,
  SETTLED: NOTHING,
  CANCELLED: NOTHING,
};

/** The status after the action, or `null` when a case with this status does not allow it. */
export function nextStatus(status: CaseStatus, action: CaseAction): NextStatus | null {
  return NEXT[status][action];
}
