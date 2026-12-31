import type { IneligibilityReason } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import seed from '../../../../spec/seed.json';
import { failureWords, reasonWords, statusWords, teamName } from './words';

const trade = { currency: 'USD', jurisdiction: 'US' };
const tidewater = seed.desks.find(({ id }) => id === 'desk-tidewater')!;

describe('every reason has words', () => {
  it.each<[IneligibilityReason, string]>([
    ['AMOUNT_BELOW_MIN', '50,000.00 USD'],
    ['AMOUNT_ABOVE_MAX', '1,000,000.00 USD'],
    ['CURRENCY_NOT_SUPPORTED', 'EUR, GBP and USD'],
    ['JURISDICTION_OUTSIDE_PERIMETER', 'United States'],
    ['NO_AGREEMENT', 'Tidewater Exchange'],
    ['PAST_CUTOFF', '16:30'],
    ['OPEN_LIMIT_REACHED', '3,000,000.00 USD'],
  ])('%s', (reason, fact) => {
    const words = reasonWords(reason, tidewater, trade);
    expect(words).toContain(fact);
    expect(words).toMatch(/^[A-Z].+\.$/);
    expect(words).not.toMatch(/_|desk-|undefined/);
  });
});

it('a closed desk is explained at the weekend too', () => {
  const words = reasonWords('PAST_CUTOFF', tidewater, trade);
  expect(words).toContain('Monday to Friday');
  expect(words).toContain('London time');
  expect(words).not.toMatch(/today|tomorrow/i);
});

it('a full desk says that both teams count', () => {
  // A rule, also true when the other team has nothing there: nobody learns whether it has.
  expect(reasonWords('OPEN_LIMIT_REACHED', tidewater, { ...trade, currency: 'GBP' })).toBe(
    'With this trade, the open cases in GBP of both teams at the desk would exceed its limit of ' +
      '3,000,000.00 GBP. The desk counts both teams together. You see only the cases of your own ' +
      'team: cases of the other team would not be in your list.',
  );
});

it('the team names are those of the seed', () => {
  for (const { id, name } of seed.teams) expect(teamName(id)).toBe(name);
  expect(teamName('team-east')).toBe('team-east');
});

it('every status has words of its own', () => {
  expect(new Set(Object.values(statusWords)).size).toBe(6);
});

it('a failure of the page itself has words', () => {
  expect(failureWords(new TypeError('x is undefined'))).toBe(
    'Something went wrong on this page. Reload it and try again.',
  );
});
