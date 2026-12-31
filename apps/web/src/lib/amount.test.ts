import { describe, expect, it } from 'vitest';
import { needsApproval, readAmount } from './amount';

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
});

it('an approval is needed above 500,000.00 and not at it', () => {
  expect(needsApproval('500000.00')).toBe(false);
  expect(needsApproval('500000.01')).toBe(true);
  expect(needsApproval('999999999999.99')).toBe(true);
  expect(needsApproval('0.01')).toBe(false);
});
