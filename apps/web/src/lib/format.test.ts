import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDay, formatMoment, formatMoney } from './format';

afterEach(() => vi.unstubAllEnvs());

describe('days, moments and money keep their value', () => {
  it('west of UTC a day stays the same day, and a moment names its zone', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(new Date('2027-03-10T09:00:00.000Z').getHours()).toBe(1); // the zone is in effect
    expect(formatDay('2027-03-10')).toBe('10 Mar 2027');
    expect(formatMoment('2027-03-10T09:00:00.000Z')).toBe('10 Mar 2027, 01:00 GMT-8');
    expect(formatMoment('2027-03-10T03:00:00.000Z')).toBe('9 Mar 2027, 19:00 GMT-8');
  });

  it('no digit of the money changes', () => {
    expect(formatMoney('999999999999.99', 'EUR')).toBe('999,999,999,999.99 EUR');
    expect(formatMoney('600000.00', 'EUR')).toBe('600,000.00 EUR');
    expect(formatMoney('0.05')).toBe('0.05');
    expect(formatMoney('100.00')).toBe('100.00');
  });
});
