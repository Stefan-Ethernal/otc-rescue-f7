import type { CaseStatus } from '@otc/contract';

export type CaseAction = 'approve' | 'reject' | 'settle' | 'cancel' | 'handover';

const NOTHING = {
  approve: null,
  reject: null,
  settle: null,
  cancel: null,
  handover: null,
} as const;

const NEXT: Readonly<Record<CaseStatus, Readonly<Record<CaseAction, CaseStatus | null>>>> = {
  PENDING: {
    approve: 'APPROVED',
    reject: 'REJECTED',
    settle: null,
    cancel: 'CANCELLED',
    handover: 'PENDING',
  },
  APPROVED: {
    approve: null,
    reject: null,
    settle: 'SETTLED',
    cancel: 'CANCELLED',
    handover: 'APPROVED',
  },
  PARTIALLY_SETTLED: {
    approve: null,
    reject: null,
    settle: 'SETTLED',
    cancel: null,
    handover: 'PARTIALLY_SETTLED',
  },
  REJECTED: NOTHING,
  SETTLED: NOTHING,
  CANCELLED: NOTHING,
};

/**
 * The status after the action, or `null` when a case with this status does not allow it. A pending case
 * stays pending until the last of the `approvalsMissing` before the action is given. For a settlement
 * it is the status once nothing is left: `settlementOf` knows whether that is so.
 */
export function nextStatus(
  status: CaseStatus,
  action: CaseAction,
  approvalsMissing: number,
): CaseStatus | null {
  if (status === 'PENDING' && action === 'approve' && approvalsMissing > 1) return 'PENDING';
  return NEXT[status][action];
}

export interface SettledPart {
  readonly status: 'PARTIALLY_SETTLED' | 'SETTLED';
  readonly amount: bigint;
}

/**
 * What a settlement makes of a case of which `settled` is settled already: `asked`, or all that is left
 * when that is `null`. The result is `null` when more is asked than is left.
 */
export function settlementOf(
  amount: bigint,
  settled: bigint,
  asked: bigint | null,
): SettledPart | null {
  const left = amount - settled;
  const part = asked ?? left;
  if (part > left) return null;
  return { status: part === left ? 'SETTLED' : 'PARTIALLY_SETTLED', amount: part };
}
