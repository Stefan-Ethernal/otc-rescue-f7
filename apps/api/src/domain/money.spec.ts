import { describe, expect, it } from 'vitest';
import { feeOf, formatHundredths, parseAmount, toHundredths } from './money.js';

describe('money', () => {
  it.each([
    ['600000', 60_000_000n, '600000.00'],
    ['600000.5', 60_000_050n, '600000.50'],
    ['999999999999.99', 99_999_999_999_999n, '999999999999.99'],
    ['0.01', 1n, '0.01'],
  ])('amounts are read and written exactly: %s', (text, hundredths, written) => {
    expect(parseAmount(text)).toBe(hundredths);
    expect(formatHundredths(hundredths)).toBe(written);
  });

  it.each([
    '0',
    '0.00',
    '-1',
    '+1',
    '1e5',
    '1.',
    '.5',
    '1.001',
    '1,000',
    '1234567890123',
    ' 1',
    '1 ',
    '1\n',
    '1 000',
    ' ',
    '',
    '١٢٣',
    '１２３',
  ])('anything else is not an amount: %j', (text) => {
    expect(parseAmount(text)).toBeNull();
  });

  it.each([
    ['600,000.00 at 0.40', 60_000_000n, 40n, 240_000n],
    ['exactly half a cent', 100n, 50n, 1n],
    ['just below half a cent', 99n, 50n, 0n],
    ['exactly one and a half cents', 300n, 50n, 2n],
    ['just below one and a half cents', 299n, 50n, 1n],
    ['the largest amount', 99_999_999_999_999n, 50n, 500_000_000_000n],
  ])('a fee is rounded half up: %s', (_case, amount, pct, fee) => {
    expect(feeOf(amount, pct)).toBe(fee);
  });

  it.each([
    ['0', 0n],
    ['0.00', 0n],
    ['0.4', 40n],
    ['98765432109876543210.12', 9_876_543_210_987_654_321_012n],
  ])('stored amounts and sums are read exactly: %s', (text, hundredths) => {
    expect(toHundredths(text)).toBe(hundredths);
  });

  it.each(['', 'abc', '1.', '1.234', 'NaN', '1e5'])(
    'stored amounts and sums are read exactly: %j is refused',
    (text) => {
      expect(() => toHundredths(text)).toThrow('is not a decimal');
    },
  );
});
