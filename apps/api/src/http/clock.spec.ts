import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseAsOf } from './clock.js';

describe('parseAsOf', () => {
  it.each([
    ['2027-03-10T09:00:00Z', '2027-03-10T09:00:00.000Z'],
    ['2027-03-10T09:00Z', '2027-03-10T09:00:00.000Z'],
    ['2027-03-10T09:00:00.5Z', '2027-03-10T09:00:00.500Z'],
    ['2027-03-10T09:00:00.1239999Z', '2027-03-10T09:00:00.123Z'],
    [`2027-03-10T09:00:00.${'1'.repeat(40)}Z`, '2027-03-10T09:00:00.111Z'],
    ['2027-03-10T09:00:00+05:30', '2027-03-10T03:30:00.000Z'],
    ['2027-03-10T00:30-01:00', '2027-03-10T01:30:00.000Z'],
    ['2028-02-29T12:00Z', '2028-02-29T12:00:00.000Z'],
    ['0001-01-01T00:00:00Z', '0001-01-01T00:00:00.000Z'],
    ['9999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z'],
  ])('every accepted form gives the right moment: %s', (text, moment) => {
    expect(parseAsOf(text)?.toISOString()).toBe(moment);
  });

  it('every accepted form gives the right moment: any moment as it is written in UTC', async () => {
    const moments = fc.date({
      min: new Date('0001-01-01T00:00:00.000Z'),
      max: new Date('9999-12-31T23:59:59.999Z'),
      noInvalidDate: true,
    });
    await fc.assert(
      fc.property(moments, (moment) => {
        expect(parseAsOf(moment.toISOString())).toEqual(moment);
      }),
    );
  });

  it.each([
    '',
    'now',
    '2027-03-10',
    '2027-03-10T09:00:00',
    '2027-03-10 09:00:00Z',
    '2027-02-30T09:00:00Z',
    '2027-02-29T09:00:00Z',
    '2027-13-01T09:00:00Z',
    '2027-03-10T24:00:00Z',
    '2027-03-10T09:60:00Z',
    '2027-03-10T09:00:60Z',
    '2027-03-10T09:00:00.Z',
    '2027-03-10T09:00:00+25:00',
    '2027-03-10T09:00:00+0530',
    '0000-06-01T09:00:00Z',
    '0001-01-01T00:00:00+00:01',
    '9999-12-31T23:59:59-23:59',
    '+12027-03-10T09:00:00Z',
    '2027-03-10T09:00:00Z, 2027-03-10T09:00:00Z',
    '2027-03-10T09:00:00Z\n',
  ])('anything else is not a time: %j', (text) => {
    expect(parseAsOf(text)).toBeNull();
  });
});
