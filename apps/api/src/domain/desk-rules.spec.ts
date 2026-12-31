import { readFileSync } from 'node:fs';
import type { Desk } from '@otc/contract';
import { describe, expect, it } from 'vitest';
import {
  type Assessment,
  approvalsNeeded,
  assessDesk,
  type DeskRules,
  type TradeFacts,
} from './desk-rules.js';
import { toHundredths } from './money.js';

const seedFile = new URL('../../../../spec/seed.json', import.meta.url);
const seed = JSON.parse(readFileSync(seedFile, 'utf8')) as { desks: Desk[] };

function deskOf(id: string): DeskRules {
  const desk = seed.desks.find((candidate) => candidate.id === id)!;
  return {
    min: toHundredths(desk.min),
    max: toHundredths(desk.max),
    openLimit: toHundredths(desk.openLimit),
    currencies: desk.currencies,
    perimeter: desk.perimeter,
    feeTiers: desk.feeTiers.map((tier) => ({
      upTo: toHundredths(tier.upTo),
      feePct: toHundredths(tier.feePct),
    })),
    hasAgreement: desk.hasAgreement,
    timezone: desk.timezone,
    cutoff: desk.cutoff,
  };
}

/** A trade that Tidewater, Quarry Lane and Saltmarsh take. */
function trade(changes: Partial<TradeFacts> = {}): TradeFacts {
  return {
    amount: toHundredths('600000.00'),
    currency: 'EUR',
    jurisdiction: 'DE',
    openWithoutThis: 0n,
    now: new Date('2027-03-10T09:00:00Z'),
    ...changes,
  };
}

function reasonsOf(assessment: Assessment) {
  return assessment.eligible ? [] : assessment.reasons;
}

describe('assessDesk', () => {
  it.each([
    ['500000.00', 50n, '2500.00'],
    ['500000.01', 40n, '2000.00'],
    ['600000.00', 40n, '2400.00'],
  ])('the first tier that reaches the amount applies: %s', (amount, feePct, feeAmount) => {
    expect(assessDesk(deskOf('desk-quarry'), trade({ amount: toHundredths(amount) }))).toEqual({
      eligible: true,
      feePct,
      feeAmount: toHundredths(feeAmount),
    });
  });

  it('every reason is given, in order', () => {
    const desk = deskOf('desk-larkspur');
    const wrong = {
      currency: 'JPY',
      jurisdiction: 'JP',
      openWithoutThis: desk.openLimit,
      now: new Date('2027-03-13T12:00:00Z'),
    };
    const others = [
      'CURRENCY_NOT_SUPPORTED',
      'JURISDICTION_OUTSIDE_PERIMETER',
      'NO_AGREEMENT',
      'PAST_CUTOFF',
      'OPEN_LIMIT_REACHED',
    ];

    expect(assessDesk(desk, trade({ ...wrong, amount: desk.min - 1n }))).toEqual({
      eligible: false,
      reasons: ['AMOUNT_BELOW_MIN', ...others],
    });
    expect(assessDesk(desk, trade({ ...wrong, amount: desk.max + 1n }))).toEqual({
      eligible: false,
      reasons: ['AMOUNT_ABOVE_MAX', ...others],
    });
  });

  it('the bounds are included', () => {
    const desk = deskOf('desk-tidewater');
    const { amount } = trade();
    const reasons = (changes: Partial<TradeFacts>) => reasonsOf(assessDesk(desk, trade(changes)));

    expect(reasons({ amount: desk.min })).toEqual([]);
    expect(reasons({ amount: desk.min - 1n })).toEqual(['AMOUNT_BELOW_MIN']);
    expect(reasons({ amount: desk.max })).toEqual([]);
    expect(reasons({ amount: desk.max + 1n })).toEqual(['AMOUNT_ABOVE_MAX']);
    expect(reasons({ openWithoutThis: desk.openLimit - amount })).toEqual([]);
    expect(reasons({ openWithoutThis: desk.openLimit - amount + 1n })).toEqual([
      'OPEN_LIMIT_REACHED',
    ]);
  });

  // The offsets are written out, so that the expectation does not come from the library under test.
  it.each([
    ['desk-quarry', 'winter', '+01:00', '16:59', '17:00'],
    ['desk-quarry', 'summer', '+02:00', '16:59', '17:00'],
    ['desk-tidewater', 'winter', '+00:00', '16:29', '16:30'],
    ['desk-tidewater', 'summer', '+01:00', '16:29', '16:30'],
    ['desk-saltmarsh', 'winter', '-05:00', '15:59', '16:00'],
    ['desk-saltmarsh', 'summer', '-04:00', '15:59', '16:00'],
    ['desk-ironwood', 'winter', '+08:00', '17:59', '18:00'],
    ['desk-ironwood', 'summer', '+08:00', '17:59', '18:00'],
    ['desk-larkspur', 'winter', '+01:00', '17:29', '17:30'],
    ['desk-larkspur', 'summer', '+02:00', '17:29', '17:30'],
  ])(
    'a desk is closed from its cutoff and at weekends, in its own time: %s in %s',
    (id, season, offset, lastMinute, cutoff) => {
      const [friday, saturday, sunday, monday] =
        season === 'winter'
          ? ['2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18']
          : ['2027-07-16', '2027-07-17', '2027-07-18', '2027-07-19'];
      const isClosed = (day: string | undefined, time: string) => {
        const now = new Date(`${day}T${time}${offset}`);
        return reasonsOf(assessDesk(deskOf(id), trade({ now }))).includes('PAST_CUTOFF');
      };

      expect(isClosed(friday, `${lastMinute}:59.999`)).toBe(false);
      expect(isClosed(friday, `${cutoff}:00`)).toBe(true);
      expect(isClosed(saturday, '00:00:00')).toBe(true);
      expect(isClosed(sunday, '23:59:59.999')).toBe(true);
      expect(isClosed(monday, '00:00:00')).toBe(false);
    },
  );

  it('a desk without a tier for an amount it takes is a mistake in its data', () => {
    const desk = { ...deskOf('desk-quarry'), feeTiers: [] };
    expect(() => assessDesk(desk, trade())).toThrow('no fee tier');
  });
});

describe('approvalsNeeded', () => {
  it.each([
    ['0.01', 0],
    ['500000.00', 0],
    ['500000.01', 1],
    ['1500000.00', 1],
    ['1500000.01', 2],
    ['999999999999.99', 2],
  ])('the amount alone decides about the approvals: %s', (amount, needed) => {
    expect(approvalsNeeded(toHundredths(amount))).toBe(needed);
  });
});
