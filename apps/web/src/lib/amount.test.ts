import { describe, expect, it } from 'vitest';
import { approvalsNeeded, readAmount } from './amount';

describe('an amount is never guessed', () => {
  it.each([
    ['600000', '600000.00'],
    ['600,000', '600000.00'],
    ['1,000,000.50', '1000000.50'],
    ['1 000 000', '1000000.00'],
    ['1\u00a0000\u202f000', '1000000.00'],
    [' 600000.5 ', '600000.50'],
    ['0.01', '0.01'],
    ['999,999,999,999.99', '999999999999.99'],
  ])('%s is understood', (text, amount) => {
    expect(readAmount(text)).toEqual({ ok: true, amount });
  });

  it.each([
    ['', 'Enter the amount.'],
    ['0', 'more than zero'],
    ['0.00', 'more than zero'],
    ['12.345', 'at most two digits after the point'],
    ['1.000.000,50', 'Commas or spaces go between thousands'],
    ['0,500', 'Commas or spaces go between thousands'],
    ['1,5', 'Commas or spaces go between thousands'],
    ['1,00,000', 'Commas or spaces go between thousands'],
    ['1,000 000', 'Commas or spaces go between thousands'],
    ['1,0000', 'Commas or spaces go between thousands'],
    ['1.', 'Commas or spaces go between thousands'],
    ['-5', 'only digits'],
    ['1e6', 'only digits'],
    ['abc', 'only digits'],
    ['600,000 EUR', 'only digits'],
    ['1234567890123', 'at most 12 digits before the point'],
    ['1,234,567,890,123', 'at most 12 digits before the point'],
  ])('%s gets a sentence', (text, words) => {
    const reading = readAmount(text);
    expect(reading.ok ? reading.amount : reading.problem).toContain(words);
  });

  it('a currency is refused without naming a field that not every form has', () => {
    expect(readAmount('600,000 EUR')).toEqual({
      ok: false,
      problem: 'Write only digits, like 1,000,000.50, and no currency.',
    });
  });
});

it.each([
  ['0.01', 0],
  ['500000.00', 0],
  ['500000.01', 1],
  ['1500000.00', 1],
  ['1500000.01', 2],
  ['999999999999.99', 2],
])('an amount of %s needs %i approvals', (amount, approvals) => {
  expect(approvalsNeeded(amount)).toBe(approvals);
});
