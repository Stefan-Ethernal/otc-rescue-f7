import type { IneligibilityReason } from '@otc/contract';
import { expect, it } from 'vitest';
import { approvalWords, remedyWords } from './words';

const WAITING =
  'waiting until enough of the open cases at the desk is settled, cancelled or rejected';

it.each<[IneligibilityReason[], string | null]>([
  [['OPEN_LIMIT_REACHED'], `a smaller amount, or ${WAITING}`],
  [['AMOUNT_ABOVE_MAX', 'OPEN_LIMIT_REACHED'], 'a smaller amount'],
  [['AMOUNT_BELOW_MIN', 'OPEN_LIMIT_REACHED'], `a larger amount and ${WAITING}`],
  [['AMOUNT_BELOW_MIN', 'NO_AGREEMENT'], null],
])('what would help never contradicts or repeats itself: %j', (reasons, words) => {
  expect(remedyWords({ deskId: 'desk-quarry', deskName: 'Quarry Lane Markets', reasons })).toBe(
    words,
  );
});

it('the page says how many approvals an amount needs', () => {
  const words = (amount: string, role: 'TRADER' | 'APPROVER') =>
    approvalWords(amount, 'EUR', role).replaceAll('\u00a0', ' ');
  for (const role of ['TRADER', 'APPROVER'] as const) {
    expect(words('500000.00', role)).toMatch(/^No approval is needed up to 500,000\.00 EUR:/);
  }
  for (const amount of ['500000.01', '1500000.00']) {
    expect(words(amount, 'TRADER')).toMatch(/^An approver of your team must agree .*500,000\.00/);
    expect(words(amount, 'APPROVER')).toMatch(/^Another approver of your team must agree /);
  }
  const tooFew = 'If the team has too few approvers, the case waits until it has enough.';
  expect(words('1500000.01', 'TRADER')).toBe(
    `Two different approvers of your team must agree before the trade can go on, because the amount is above 1,500,000.00 EUR. ${tooFew}`,
  );
  expect(words('1500000.01', 'APPROVER')).toBe(
    `Two other approvers of your team must agree before the trade can go on, because the amount is above 1,500,000.00 EUR and you cannot approve your own request. ${tooFew}`,
  );
});
