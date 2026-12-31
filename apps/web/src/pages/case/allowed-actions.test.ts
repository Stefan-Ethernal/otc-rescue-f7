import type { Case, CaseStatus, Role, User } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import { allowedActions, type CaseAction, whyNot } from './allowed-actions';

function person(id: string, role: Role): User {
  const teamId = role === 'ADMIN' ? null : 'team-north';
  return { id, name: id, email: `${id}@otc.example`, role, teamId };
}

/** A case that these people have owned one after the other, the creator first. */
function caseOf(owners: string | readonly string[], status: CaseStatus): Case {
  const people = [owners].flat().map((id) => ({ id, name: id }));
  const [creator] = people;
  const owner = people.pop();
  if (!creator || !owner) throw new Error('Every case has an owner');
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
    createdBy: creator,
    owner,
    previousOwners: people,
    events: [],
  };
}

const own = 'Me';
const other = 'Nora';
const NO_CANCELLING = /^A part is settled, so nobody can cancel this case any more\.$/;

describe('only possible actions are offered', () => {
  it.each<[Role, string | string[], CaseStatus, CaseAction[], RegExp]>([
    ['TRADER', own, 'PENDING', ['cancel', 'handover'], /^An approver of team North/],
    [
      'TRADER',
      other,
      'PENDING',
      [],
      /approver of team North.*Only Nora, who owns it, or an approver can cancel it or hand it over\.$/,
    ],
    ['TRADER', own, 'APPROVED', ['settle', 'cancel', 'handover'], /^nobody else$/],
    [
      'TRADER',
      other,
      'APPROVED',
      ['settle'],
      /^Only Nora, who owns it, or an approver can cancel it or hand it over\.$/,
    ],
    ['APPROVER', own, 'PENDING', ['cancel', 'handover'], /^You own this case, so another approver/],
    ['APPROVER', other, 'PENDING', ['approve', 'reject', 'cancel', 'handover'], /^nobody else$/],
    ['APPROVER', own, 'APPROVED', ['settle', 'cancel', 'handover'], /^nobody else$/],
    ['APPROVER', other, 'APPROVED', ['settle', 'cancel', 'handover'], /^nobody else$/],
    ['TRADER', own, 'PARTIALLY_SETTLED', ['settle', 'handover'], NO_CANCELLING],
    [
      'TRADER',
      other,
      'PARTIALLY_SETTLED',
      ['settle'],
      /any more\. Only Nora, who owns it, or an approver can hand it over\.$/,
    ],
    ['APPROVER', own, 'PARTIALLY_SETTLED', ['settle', 'handover'], NO_CANCELLING],
    ['APPROVER', other, 'PARTIALLY_SETTLED', ['settle', 'handover'], NO_CANCELLING],
    [
      'ADMIN',
      other,
      'PARTIALLY_SETTLED',
      [],
      /^As an administrator you can only look\. A trader or an approver of team North settles the rest\. Only Nora, who owns it, or an approver can hand it over\.$/,
    ],
    ['ADMIN', other, 'PENDING', [], /only look.*approver of team North.*Only Nora, who owns it/],
    [
      'ADMIN',
      other,
      'APPROVED',
      [],
      /only look.*trader or an approver of team North.*Only Nora, who owns it, or an approver can cancel it or hand it over\.$/,
    ],
    // After a handover: from the first to the present owner.
    ['TRADER', [own, 'Niels'], 'PENDING', [], /Only Niels, who owns it, or an approver/],
    ['TRADER', [own, 'Niels'], 'APPROVED', ['settle'], /^Only Niels, who owns it/],
    ['TRADER', [own, 'Niels'], 'PARTIALLY_SETTLED', ['settle'], /Only Niels, who owns it/],
    ['TRADER', [other, own], 'PENDING', ['cancel', 'handover'], /^An approver of team North/],
    ['TRADER', [own, 'Niels', own], 'APPROVED', ['settle', 'cancel', 'handover'], /^nobody else$/],
    ['TRADER', [other, own, other], 'PENDING', [], /Only Nora, who owns it, or an approver/],
    [
      'APPROVER',
      [own, 'Niels'],
      'PENDING',
      ['cancel', 'handover'],
      /^You have owned this case before, so another approver of team North has to approve or reject it\./,
    ],
    [
      'APPROVER',
      [other, own, 'Niels'],
      'PENDING',
      ['cancel', 'handover'],
      /^You have owned this case before/,
    ],
    ['APPROVER', [other, own], 'PENDING', ['cancel', 'handover'], /^You own this case/],
    ['APPROVER', [other, own], 'APPROVED', ['settle', 'cancel', 'handover'], /^nobody else$/],
    ['ADMIN', [other, 'Niels'], 'PENDING', [], /only look/],
  ])('%s, case of %s, %s', (role, creator, status, actions, sentence) => {
    const user = person(own, role);
    const c = caseOf(creator, status);
    expect(allowedActions(user, c)).toEqual(actions);
    expect(whyNot(user, c) ?? 'nobody else').toMatch(sentence);
  });

  /** Needs two approvals and has the one of this person. */
  function caseWithOneApproval(creator: string | string[], approver: string): Case {
    return {
      ...caseOf(creator, 'PENDING'),
      amount: '2000000.00',
      approvalsNeeded: 2,
      approvals: [{ by: { id: approver, name: approver }, at: '2027-03-10T10:00:00.000Z' }],
    };
  }

  it('an approver who has approved may still reject or cancel, and learns what is missing', () => {
    const c = caseWithOneApproval(other, own);
    expect(allowedActions(person(own, 'APPROVER'), c)).toEqual(['reject', 'cancel', 'handover']);
    expect(whyNot(person(own, 'APPROVER'), c)).toBe(
      'You have approved this case. Another approver of team North has to approve it too. ' +
        'Nobody who owns or has owned it can approve or reject it, so not Nora. ' +
        'If the team has no other approver, the case waits until it has one. ' +
        'No message is sent, so tell the other approvers of your team if it is urgent.',
    );

    const colleague = person('Noah', 'APPROVER');
    expect(allowedActions(colleague, c)).toEqual(['approve', 'reject', 'cancel', 'handover']);
    expect(whyNot(colleague, c)).toBeNull();
  });

  it('an approval from before a handover leaves its approver what the role gives', () => {
    const c = caseWithOneApproval([other, 'Niels'], own);
    expect(allowedActions(person(own, 'APPROVER'), c)).toEqual(['reject', 'cancel', 'handover']);
    expect(whyNot(person(own, 'APPROVER'), c)).toMatch(
      /Nobody who owns or has owned it.*so not Nora or Niels\./,
    );
  });

  it.each<[string, Role, string, string]>([
    [
      'a trader',
      'TRADER',
      other,
      'Noah has approved this case. A second approver of team North has to approve or reject it. ' +
        'Nobody who owns or has owned it can approve or reject it, so not Nora. ' +
        'No message is sent, so tell an approver if it is urgent. ' +
        'Only Nora, who owns it, or an approver can cancel it or hand it over.',
    ],
    [
      'the trader who owns it',
      'TRADER',
      own,
      'Noah has approved this case. A second approver of team North has to approve or reject it. ' +
        'No message is sent, so tell an approver if it is urgent.',
    ],
    [
      'the approver who owns it',
      'APPROVER',
      own,
      'Noah has approved this case. You own it, so a second approver of team North has to approve or reject it. ' +
        'If the team has no other approver, the case waits until it has one. ' +
        'No message is sent, so tell an approver if it is urgent.',
    ],
    [
      'an administrator',
      'ADMIN',
      other,
      'As an administrator you can only look. ' +
        'Noah has approved this case. A second approver of team North has to approve or reject it. ' +
        'Nobody who owns or has owned it can approve or reject it, so not Nora. ' +
        'Only Nora, who owns it, or an approver can cancel it or hand it over.',
    ],
  ])('after a first approval %s learns who gave it', (_name, role, creator, sentence) => {
    const c = caseWithOneApproval(creator, 'Noah');
    expect(whyNot(person(own, role), c)).toBe(sentence);
    expect(allowedActions(person(own, role), c)).toEqual(
      creator === own && role !== 'ADMIN' ? ['cancel', 'handover'] : [],
    );
  });

  it.each<[string, Role, string[], string | null]>([
    ['a trader', 'TRADER', [other, 'Nadia'], 'Nora or Nadia'],
    ['an administrator', 'ADMIN', [other, 'Nadia', other], 'Nora or Nadia'],
    ['an approver who owned it', 'APPROVER', [own, 'Nadia'], 'Nadia'],
    ['the only owner', 'TRADER', [own], null],
  ])('%s learns whom not to ask for the approval', (_name, role, owners, names) => {
    const words = whyNot(person(own, role), caseOf(owners, 'PENDING'));
    const named = /Nobody who owns or has owned it can approve or reject it, so not (.*?)\./;
    expect(named.exec(words ?? '')?.[1] ?? null).toBe(names);
  });

  it('a case without any of its two approvals needs two people', () => {
    const c = { ...caseWithOneApproval(own, 'Noah'), approvals: [] };
    expect(whyNot(person(own, 'TRADER'), c)).toBe(
      'Two approvers of team North have to approve this case, or one of them rejects it. ' +
        'No message is sent, so tell the approvers of your team if it is urgent.',
    );
    expect(whyNot(person(own, 'APPROVER'), c)).toBe(
      'You own this case, so two other approvers of team North have to approve it, or one of them rejects it. ' +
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
