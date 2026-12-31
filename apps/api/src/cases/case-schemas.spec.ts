import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { createCaseRequest, handover, settlement, tradeRequest } from './case-schemas.js';

const trade = {
  clientId: 'client-03',
  side: 'BUY',
  asset: 'BTC',
  currency: 'EUR',
  amount: '600000',
};
const creation = {
  ...trade,
  deskId: 'desk-quarry',
  requestId: '6f1c1a52-8a6d-4c0e-9a51-0d3f0b0a1c01',
};

/** The fields that the schema finds wrong. */
function wrongFields(schema: z.ZodType, input: unknown): string[] {
  const { error } = schema.safeParse(input);
  return [...new Set(error?.issues.map(({ path }) => path.join('.')))];
}

describe('case schemas', () => {
  it('a valid request is read, with the amount in hundredths', () => {
    expect(tradeRequest.parse(trade)).toEqual({ ...trade, amount: 600_000_00n });
    expect(createCaseRequest.parse(creation)).toEqual({ ...creation, amount: 600_000_00n });
    for (const [amount, hundredths] of [
      ['0.01', 1n],
      ['600000.5', 600_000_50n],
      ['999999999999.99', 999_999_999_999_99n],
    ] as const) {
      expect(tradeRequest.parse({ ...trade, amount }).amount).toBe(hundredths);
    }
  });

  it('a settlement may leave its amount out', () => {
    const reference = 'SET-1';
    expect(settlement.parse({ amount: '150000.5', reference })).toEqual({
      amount: 150_000_50n,
      reference,
    });
    expect(settlement.parse({ reference })).toEqual({ reference });
    expect(settlement.parse({ amount: null, reference })).toEqual({ amount: null, reference });
    for (const amount of ['0', '-1', '1.001', '1e3', '', 5, '1000000000000']) {
      expect(wrongFields(settlement, { amount, reference }), `${amount}`).toEqual(['amount']);
    }
    expect(wrongFields(settlement, { amount: '1' })).toEqual(['reference']);
  });

  it('a handover names a person and may have a note', () => {
    const userId = 'user-niels';
    for (const note of ['On holiday', null, '😀'.repeat(500)]) {
      expect(handover.parse({ userId, note })).toEqual({ userId, note });
    }
    expect(handover.parse({ userId })).toEqual({ userId });
    for (const note of ['', ' \n', 'x'.repeat(501), 'a\u0000', 5]) {
      expect(wrongFields(handover, { userId, note }), `${note}`).toEqual(['note']);
    }
    for (const wrong of [undefined, null, 5, '', 'user\u0000', 'x'.repeat(101)]) {
      expect(wrongFields(handover, { userId: wrong }), `${wrong}`).toEqual(['userId']);
    }
  });

  it('unknown fields are ignored', () => {
    expect(tradeRequest.parse({ ...trade, feePct: '0.01' })).not.toHaveProperty('feePct');
  });

  it('a request id is a UUID of any version in any letter case', () => {
    for (const requestId of [
      creation.requestId.toUpperCase(),
      '6f1c1a52-8a6d-fc0e-0a51-0d3f0b0a1c01',
      '00000000-0000-0000-0000-000000000000',
    ]) {
      expect(createCaseRequest.safeParse({ ...creation, requestId }).success, `${requestId}`).toBe(
        true,
      );
    }
  });

  it('a request that is not valid is refused', () => {
    const wrong: Record<keyof typeof creation, unknown[]> = {
      clientId: ['', '   ', 'x'.repeat(101), 'client\u0000', 3],
      deskId: ['', '   ', 'x'.repeat(101), 'desk\u0000', 3],
      side: ['', 'buy', 'HOLD', 1],
      asset: ['', 'btc', 'DOGE', 1],
      currency: ['', 'eur', 'EU', 'EURO', 'EUR\n', ' EUR', 'ÉUR', 978],
      amount: [
        ...['', '0', '0.00', '-1', '+1', '1.', '.5', '1.234', '1e6', '1,000', ' 1', '1\n'],
        ...['1000000000000', 'NaN', '٣', 600_000],
      ],
      requestId: [
        ...['', '1', '6f1c1a528a6d4c0e9a510d3f0b0a1c01', `{${creation.requestId}}`],
        ...[`${creation.requestId}\n`, '6f1c1a52-8a6d-4c0e-9a51-0d3f0b0a1c0g', 1],
      ],
    };
    for (const [field, values] of Object.entries(wrong)) {
      for (const value of [undefined, null, [], {}, true, ...values]) {
        const input = { ...creation, [field]: value };
        const schemas = field in trade ? [createCaseRequest, tradeRequest] : [createCaseRequest];
        for (const schema of schemas) {
          expect(wrongFields(schema, input), `${field}: ${JSON.stringify(value)}`).toEqual([field]);
        }
      }
    }
    for (const input of [undefined, null, [], 'text', 1]) {
      expect(tradeRequest.safeParse(input).success, `${JSON.stringify(input)}`).toBe(false);
    }
  });
});
