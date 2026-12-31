import type { CaseSummary, Role, User } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import { amountLeft, approvalsMissing, hasOwned, isOwner, waitsFor } from './case-progress';

function person(id: string, role: Role = 'APPROVER'): User {
  const teamId = role === 'ADMIN' ? null : 'team-north';
  return { id, name: id, email: `${id}@otc.example`, role, teamId };
}

/** A case of Nora's that needs two approvals and has those of the approvers. */
function caseWith(status: CaseSummary['status'], ...approvers: string[]): CaseSummary {
  return {
    id: 'case-0001',
    status,
    teamId: 'team-north',
    clientId: 'client-03',
    clientName: 'Copperfield Assets',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '2000000.00',
    approvalsNeeded: 2,
    approvals: approvers.map((id) => ({ by: { id, name: id }, at: '2027-03-10T10:00:00.000Z' })),
    settledAmount: '0.00',
    settlements: [],
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets',
    feePct: '0.40',
    feeAmount: '8000.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy: { id: 'nora', name: 'Nora Lind' },
    owner: { id: 'nora', name: 'Nora Lind' },
    previousOwners: [],
  };
}

/** The same case after it went from Nora to each of these people. */
function handedTo(...receivers: string[]): CaseSummary {
  const owners = ['nora', ...receivers].map((id) => ({ id, name: id }));
  return { ...caseWith('PENDING'), owner: owners.at(-1)!, previousOwners: owners.slice(0, -1) };
}

describe('who owns a case', () => {
  it('is the last to receive it, and everybody before has owned it', () => {
    const c = handedTo('nadia', 'niels');
    const asked = ['nora', 'nadia', 'niels', 'noah'].map((id) => person(id));
    expect(asked.map((user) => isOwner(user, c))).toEqual([false, false, true, false]);
    expect(asked.map((user) => hasOwned(user, c))).toEqual([true, true, true, false]);
  });

  it('is its creator before any handover', () => {
    const c = caseWith('PENDING');
    expect([isOwner(person('nora'), c), hasOwned(person('nora'), c)]).toEqual([true, true]);
    expect([isOwner(person('nadia'), c), hasOwned(person('nadia'), c)]).toEqual([false, false]);
  });
});

describe('waitsFor', () => {
  it('a pending case waits for every approver who has not approved it', () => {
    expect(waitsFor(person('nadia'), caseWith('PENDING'))).toBe(true);
    expect(waitsFor(person('noah'), caseWith('PENDING', 'nadia'))).toBe(true);
    expect(waitsFor(person('nadia'), caseWith('PENDING', 'nadia'))).toBe(false);
  });

  it('no case waits for its creator, a trader or an administrator', () => {
    expect(waitsFor(person('nora'), caseWith('PENDING'))).toBe(false);
    expect(waitsFor(person('niels', 'TRADER'), caseWith('PENDING'))).toBe(false);
    expect(waitsFor(person('adam', 'ADMIN'), caseWith('PENDING'))).toBe(false);
  });

  it('the number leaves out what one has owned', () => {
    expect(waitsFor(person('nadia'), handedTo('nadia'))).toBe(false);
    expect(waitsFor(person('nadia'), handedTo('nadia', 'niels'))).toBe(false);
    expect(waitsFor(person('noah'), handedTo('nadia', 'niels'))).toBe(true);
  });

  it.each(['APPROVED', 'PARTIALLY_SETTLED', 'REJECTED', 'SETTLED', 'CANCELLED'] as const)(
    '%s waits for nobody',
    (status) => {
      expect(waitsFor(person('noah'), caseWith(status, 'nadia'))).toBe(false);
    },
  );
});

describe('approvalsMissing', () => {
  it('counts what a pending case still needs', () => {
    expect(approvalsMissing(caseWith('PENDING'))).toBe(2);
    expect(approvalsMissing(caseWith('PENDING', 'nadia'))).toBe(1);
  });

  it.each(['APPROVED', 'PARTIALLY_SETTLED', 'REJECTED', 'SETTLED', 'CANCELLED'] as const)(
    'nothing is missing with one of two approvals: %s',
    (status) => {
      expect(approvalsMissing(caseWith(status, 'nadia'))).toBe(0);
    },
  );
});

it.each([
  ['400000.00', '0.00', '400000.00'],
  ['400000.00', '150000.50', '249999.50'],
  ['400000.00', '399999.99', '0.01'],
  ['400000.00', '399999.90', '0.10'],
  ['400000.00', '400000.00', '0.00'],
  // Neither these nor their difference fit into a JavaScript number with cents.
  ['999999999999.99', '0.01', '999999999999.98'],
  ['999999999999.99', '123456789012.34', '876543210987.65'],
])('of %s, with %s settled, %s is left', (amount, settledAmount, left) => {
  expect(amountLeft({ ...caseWith('PARTIALLY_SETTLED'), amount, settledAmount })).toBe(left);
});
