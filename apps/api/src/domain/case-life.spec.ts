import type { CaseStatus } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import { type CaseAction, nextStatus } from './case-life.js';

const STATUSES = [
  'PENDING',
  'APPROVED',
  'PARTIALLY_SETTLED',
  'REJECTED',
  'SETTLED',
  'CANCELLED',
] as const;
const ACTIONS = ['approve', 'reject', 'settle', 'cancel'] as const;

describe('nextStatus', () => {
  it('each state allows only its own actions', () => {
    const moves = STATUSES.flatMap((status) =>
      ACTIONS.map((action): [CaseStatus, CaseAction, CaseStatus | null] => [
        status,
        action,
        nextStatus(status, action),
      ]),
    );

    expect(moves.filter(([, , next]) => next !== null)).toEqual([
      ['PENDING', 'approve', 'APPROVED'],
      ['PENDING', 'reject', 'REJECTED'],
      ['PENDING', 'cancel', 'CANCELLED'],
      ['APPROVED', 'settle', 'SETTLED'],
      ['APPROVED', 'cancel', 'CANCELLED'],
    ]);
  });
});
