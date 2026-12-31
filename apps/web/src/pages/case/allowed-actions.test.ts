import type { Case, CaseStatus, Role, User } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import { allowedActions, type CaseAction, whyNot } from './allowed-actions';

function person(id: string, role: Role): User {
  const teamId = role === 'ADMIN' ? null : 'team-north';
  return { id, name: id, email: `${id}@otc.example`, role, teamId };
}

function caseOf(creator: string, status: CaseStatus): Case {
  return {
    id: 'case-0001',
    status,
    teamId: 'team-north',
    clientId: 'client-03',
    clientName: 'Copperfield Assets',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000.00',
    approvalsNeeded: 1,
    approvals: [],
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets',
    feePct: '0.40',
    feeAmount: '2400.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy: { id: creator, name: creator },
    events: [],
  };
}

const own = 'Me';
const other = 'Nora';

describe('only possible actions are offered', () => {
  it('nobody can act on a partly settled case yet', () => {
    for (const role of ['TRADER', 'APPROVER', 'ADMIN'] as const) {
      const c = caseOf(own, 'PARTIALLY_SETTLED');
      expect(allowedActions(person(own, role), c)).toEqual([]);
      expect(whyNot(person(own, role), c)).toBeNull();
    }
  });

  it.each<[Role, string, CaseStatus, CaseAction[], RegExp]>([
    ['TRADER', own, 'PENDING', ['cancel'], /^An approver of team North/],
    ['TRADER', other, 'PENDING', [], /approver of team North.*Only Nora.*can cancel/],
    ['TRADER', own, 'APPROVED', ['settle', 'cancel'], /^nobody else$/],
    ['TRADER', other, 'APPROVED', ['settle'], /^Only Nora.*can cancel/],
    ['APPROVER', own, 'PENDING', ['cancel'], /another approver of team North/],
    ['APPROVER', other, 'PENDING', ['approve', 'reject', 'cancel'], /^nobody else$/],
    ['APPROVER', own, 'APPROVED', ['settle', 'cancel'], /^nobody else$/],
    ['APPROVER', other, 'APPROVED', ['settle', 'cancel'], /^nobody else$/],
    ['ADMIN', other, 'PENDING', [], /only look.*approver of team North/],
    ['ADMIN', other, 'APPROVED', [], /only look.*trader or an approver of team North/],
  ])('%s, case of %s, %s', (role, creator, status, actions, sentence) => {
    const user = person(own, role);
    const c = caseOf(creator, status);
    expect(allowedActions(user, c)).toEqual(actions);
    expect(whyNot(user, c) ?? 'nobody else').toMatch(sentence);
  });

  it('an approver who has approved may still reject or cancel, and learns what is missing', () => {
    const at = '2027-03-10T10:00:00.000Z';
    const c: Case = {
      ...caseOf(other, 'PENDING'),
      amount: '2000000.00',
      approvalsNeeded: 2,
      approvals: [{ by: { id: own, name: own }, at }],
    };
    expect(allowedActions(person(own, 'APPROVER'), c)).toEqual(['reject', 'cancel']);
    expect(whyNot(person(own, 'APPROVER'), c)).toMatch(
      /^You have approved this case\. Another approver of team North has to approve it too/,
    );

    const colleague = person('Noah', 'APPROVER');
    expect(allowedActions(colleague, c)).toEqual(['approve', 'reject', 'cancel']);
    expect(whyNot(colleague, c)).toBeNull();
  });

  it.each<CaseStatus>(['REJECTED', 'SETTLED', 'CANCELLED'])(
    '%s is final for everybody',
    (status) => {
      for (const role of ['TRADER', 'APPROVER', 'ADMIN'] as const) {
        for (const creator of [own, other]) {
          const c = caseOf(creator, status);
          expect(allowedActions(person(own, role), c)).toEqual([]);
          expect(whyNot(person(own, role), c)).toBeNull();
        }
      }
    },
  );
});
