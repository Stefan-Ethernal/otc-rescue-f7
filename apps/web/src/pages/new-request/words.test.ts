import type { IneligibilityReason } from '@otc/contract';
import { expect, it } from 'vitest';
import { remedyWords } from './words';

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
