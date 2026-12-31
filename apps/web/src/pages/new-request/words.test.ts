import type { Desk, IneligibilityReason } from '@otc/contract';
import { expect, it } from 'vitest';
import { approvalWords, remedyWords } from './words';

const desk: Desk = {
  id: 'desk-quarry',
  name: 'Quarry Lane Markets',
  min: '50000.00',
  max: '1000000.00',
  currencies: ['GBP', 'EUR', 'USD'],
  perimeter: ['GB'],
  feeTiers: [{ upTo: '1000000.00', feePct: '0.60' }],
  hasAgreement: true,
  timezone: 'Europe/London',
  cutoff: '16:30',
  openLimit: '3000000.00',
};
const SMALLER = 'a smaller amount, but at least 50,000.00 GBP';
const WAITING =
  'waiting until enough of the open cases in GBP at the desk is settled, cancelled or rejected, and then searching again';

it.each<[IneligibilityReason[], string | null]>([
  [
    ['OPEN_LIMIT_REACHED'],
    `${SMALLER}; another currency (EUR or USD), which the desk counts separately; or ${WAITING}`,
  ],
  [
    ['PAST_CUTOFF', 'OPEN_LIMIT_REACHED'],
    `searching again while the desk is open, and also one of these: ${SMALLER}; another currency (EUR or USD), which the desk counts separately; or ${WAITING}`,
  ],
  [['CURRENCY_NOT_SUPPORTED', 'OPEN_LIMIT_REACHED'], 'another currency'],
  [['AMOUNT_ABOVE_MAX', 'OPEN_LIMIT_REACHED'], 'a smaller amount'],
  [['AMOUNT_BELOW_MIN', 'OPEN_LIMIT_REACHED'], `a larger amount and ${WAITING}`],
  [['AMOUNT_BELOW_MIN', 'NO_AGREEMENT'], null],
])('what would help never contradicts or repeats itself: %j', (reasons, words) => {
  expect(remedyWords(reasons, desk, { amount: '400000.00', currency: 'GBP' })).toBe(words);
});

it.each([
  ['400000.00', `${SMALLER}; or ${WAITING}`],
  ['50000.00', WAITING],
])('a full desk offers no way that it does not have: %s in its only currency', (amount, words) => {
  const oneCurrency = { ...desk, currencies: ['GBP'] };
  expect(remedyWords(['OPEN_LIMIT_REACHED'], oneCurrency, { amount, currency: 'GBP' })).toBe(words);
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
  expect(words('1500000.01', 'TRADER')).toBe(
    'Two different approvers of your team must approve before the trade can go on, because the amount is above 1,500,000.00 EUR. If the team has too few approvers, the case waits until it has enough.',
  );
  expect(words('1500000.01', 'APPROVER')).toBe(
    'The amount is above 1,500,000.00 EUR, and you cannot approve your own request. This needs two approvers besides you, so at least three in your team. With fewer, the case waits.',
  );
});

it.each([
  ['500000.00', 'up to 500,000.00 in any currency:'],
  ['500000.01', 'above 500,000.00 in any currency'],
  ['1500000.01', 'above 1,500,000.00 in any currency'],
])('without a currency, the limit for %s is one in any currency', (amount, limit) => {
  for (const role of ['TRADER', 'APPROVER'] as const)
    expect(approvalWords(amount, '', role).replaceAll('\u00a0', ' ')).toContain(limit);
});
