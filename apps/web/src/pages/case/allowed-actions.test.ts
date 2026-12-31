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
    settledAmount: '0.00',
    settlements: [],
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets',
    feePct: '0.40',
    feeAmount: '2400.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy: { id: creator, name: creator },
    owner: { id: creator, name: creator },
    previousOwners: [],
    events: [],
  };
}

const own = 'Me';
const other = 'Nora';
const NO_CANCELLING =
  /^A part is settled, so nobody can cancel this case any more\. It can only be settled further\.$/;

describe('only possible actions are offered', () => {
  it.each<[Role, string, CaseStatus, CaseAction[], RegExp]>([
    ['TRADER', own, 'PENDING', ['cancel'], /^An approver of team North/],
    ['TRADER', other, 'PENDING', [], /approver of team North.*Only Nora.*can cancel/],
    ['TRADER', own, 'APPROVED', ['settle', 'cancel'], /^nobody else$/],
    ['TRADER', other, 'APPROVED', ['settle'], /^Only Nora.*can cancel/],
    ['APPROVER', own, 'PENDING', ['cancel'], /another approver of team North/],
    ['APPROVER', other, 'PENDING', ['approve', 'reject', 'cancel'], /^nobody else$/],
    ['APPROVER', own, 'APPROVED', ['settle', 'cancel'], /^nobody else$/],
    ['APPROVER', other, 'APPROVED', ['settle', 'cancel'], /^nobody else$/],
    ['TRADER', own, 'PARTIALLY_SETTLED', ['settle'], NO_CANCELLING],
    ['TRADER', other, 'PARTIALLY_SETTLED', ['settle'], NO_CANCELLING],
    ['APPROVER', own, 'PARTIALLY_SETTLED', ['settle'], NO_CANCELLING],
    ['APPROVER', other, 'PARTIALLY_SETTLED', ['settle'], NO_CANCELLING],
    [
      'ADMIN',
      other,
      'PARTIALLY_SETTLED',
      [],
      /^As an administrator you can only look\. A trader or an approver of team North settles the rest\.$/,
    ],
    ['ADMIN', other, 'PENDING', [], /only look.*approver of team North/],
    ['ADMIN', other, 'APPROVED', [], /only look.*trader or an approver of team North/],
  ])('%s, case of %s, %s', (role, creator, status, actions, sentence) => {
    const user = person(own, role);
    const c = caseOf(creator, status);
    expect(allowedActions(user, c)).toEqual(actions);
    expect(whyNot(user, c) ?? 'nobody else').toMatch(sentence);
  });

  /** Needs two approvals and has the one of this person. */
  function caseWithOneApproval(creator: string, approver: string): Case {
    return {
      ...caseOf(creator, 'PENDING'),
      amount: '2000000.00',
      approvalsNeeded: 2,
      approvals: [{ by: { id: approver, name: approver }, at: '2027-03-10T10:00:00.000Z' }],
    };
  }

  it('an approver who has approved may still reject or cancel, and learns what is missing', () => {
    const c = caseWithOneApproval(other, own);
    expect(allowedActions(person(own, 'APPROVER'), c)).toEqual(['reject', 'cancel']);
    expect(whyNot(person(own, 'APPROVER'), c)).toBe(
      'You have approved this case. Another approver of team North has to approve it too. ' +
        'The person who created a case cannot approve it. ' +
        'If the team has no other approver, the case waits until it has one. ' +
        'No message is sent, so tell the other approvers of your team if it is urgent.',
    );

    const colleague = person('Noah', 'APPROVER');
    expect(allowedActions(colleague, c)).toEqual(['approve', 'reject', 'cancel']);
    expect(whyNot(colleague, c)).toBeNull();
  });

  it.each<[string, Role, string, string]>([
    [
      'a trader',
      'TRADER',
      other,
      'Noah has approved this case. A second approver of team North has to approve or reject it. ' +
        'No message is sent, so tell an approver if it is urgent. ' +
        'Only Nora, who created it, or an approver can cancel it.',
    ],
    [
      'the trader who created it',
      'TRADER',
      own,
      'Noah has approved this case. A second approver of team North has to approve or reject it. ' +
        'No message is sent, so tell an approver if it is urgent.',
    ],
    [
      'the approver who created it',
      'APPROVER',
      own,
      'Noah has approved this case. You created it, so a second approver of team North has to approve or reject it. ' +
        'If the team has no other approver, the case waits until it has one. ' +
        'No message is sent, so tell an approver if it is urgent.',
    ],
    [
      'an administrator',
      'ADMIN',
      other,
      'As an administrator you can only look. ' +
        'Noah has approved this case. A second approver of team North has to approve or reject it.',
    ],
  ])('after a first approval %s learns who gave it', (_name, role, creator, sentence) => {
    const c = caseWithOneApproval(creator, 'Noah');
    expect(whyNot(person(own, role), c)).toBe(sentence);
    expect(allowedActions(person(own, role), c)).toEqual(
      creator === own && role !== 'ADMIN' ? ['cancel'] : [],
    );
  });

  it('a case without any of its two approvals needs two people', () => {
    const c = { ...caseWithOneApproval(own, 'Noah'), approvals: [] };
    expect(whyNot(person(own, 'TRADER'), c)).toBe(
      'Two approvers of team North have to approve this case, or one of them rejects it. ' +
        'No message is sent, so tell the approvers of your team if it is urgent.',
    );
    expect(whyNot(person(own, 'APPROVER'), c)).toBe(
      'You created this case, so two other approvers of team North have to approve it, or one of them rejects it. ' +
        'If the team has fewer, the case waits until it has them. ' +
        'No message is sent, so tell the other approvers of your team if it is urgent.',
    );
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
