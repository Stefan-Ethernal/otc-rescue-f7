import { expect, it } from 'vitest';
import { isConsentValid } from './consent.js';

it.each([
  ['2027-03-10T00:00:00.000Z', true],
  ['2027-03-10T23:59:59.999Z', true],
  ['2027-03-11T00:00:00.000Z', false],
  ['2027-03-11T00:30:00.000+01:00', true],
])('a consent holds through its last day in UTC: at %s', (now, valid) => {
  expect(isConsentValid('2027-03-10', new Date(now))).toBe(valid);
});
