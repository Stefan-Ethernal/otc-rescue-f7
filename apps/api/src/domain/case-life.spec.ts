import type { CaseStatus } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import { type CaseAction, nextStatus, settlementOf } from './case-life.js';

const STATUSES = [
  'PENDING',
  'APPROVED',
  'PARTIALLY_SETTLED',
  'REJECTED',
  'SETTLED',
  'CANCELLED',
] as const;
const ACTIONS = ['approve', 'reject', 'settle', 'cancel', 'handover'] as const;

describe('nextStatus', () => {
  it('each state allows only its own actions', () => {
    const moves = STATUSES.flatMap((status) =>
      ACTIONS.map((action): [CaseStatus, CaseAction, CaseStatus | null] => [
        status,
        action,
        nextStatus(status, action, 1),
      ]),
    );

    expect(moves.filter(([, , next]) => next !== null)).toEqual([
      ['PENDING', 'approve', 'APPROVED'],
      ['PENDING', 'reject', 'REJECTED'],
      ['PENDING', 'cancel', 'CANCELLED'],
      ['PENDING', 'handover', 'PENDING'],
      ['APPROVED', 'settle', 'SETTLED'],
      ['APPROVED', 'cancel', 'CANCELLED'],
      ['APPROVED', 'handover', 'APPROVED'],
      ['PARTIALLY_SETTLED', 'settle', 'SETTLED'],
      ['PARTIALLY_SETTLED', 'handover', 'PARTIALLY_SETTLED'],
    ]);
  });

  it('only the last approval that is missing changes the status', () => {
    expect(nextStatus('PENDING', 'approve', 2)).toBe('PENDING');
    expect(nextStatus('PENDING', 'approve', 1)).toBe('APPROVED');
  });

  it('missing approvals hold up an approval, and nothing settles a pending case', () => {
    expect(nextStatus('PENDING', 'reject', 2)).toBe('REJECTED');
    expect(nextStatus('PENDING', 'cancel', 2)).toBe('CANCELLED');
    expect(nextStatus('PENDING', 'settle', 1)).toBeNull();
    expect(nextStatus('PENDING', 'settle', 2)).toBeNull();
    // Approved with one approval, before a second one was needed.
    expect(nextStatus('APPROVED', 'approve', 1)).toBeNull();
    expect(nextStatus('APPROVED', 'settle', 1)).toBe('SETTLED');
  });
});

describe('settlementOf', () => {
  const AMOUNT = 400_000_00n;

  it('the case is settled only when nothing is left', () => {
    expect(settlementOf(AMOUNT, 0n, 399_999_99n)).toEqual({
      status: 'PARTIALLY_SETTLED',
      amount: 399_999_99n,
    });
    expect(settlementOf(AMOUNT, 399_999_99n, 1n)).toEqual({ status: 'SETTLED', amount: 1n });
  });

  it('without an amount it is all that is left', () => {
    expect(settlementOf(AMOUNT, 0n, null)).toEqual({ status: 'SETTLED', amount: AMOUNT });
    expect(settlementOf(AMOUNT, 399_999_99n, null)).toEqual({ status: 'SETTLED', amount: 1n });
  });

  it('nothing beyond what is left can be settled', () => {
    expect(settlementOf(AMOUNT, 0n, AMOUNT + 1n)).toBeNull();
    expect(settlementOf(AMOUNT, 150_000_00n, 250_000_01n)).toBeNull();
    expect(settlementOf(AMOUNT, 150_000_00n, 250_000_00n)).toEqual({
      status: 'SETTLED',
      amount: 250_000_00n,
    });
  });
});
