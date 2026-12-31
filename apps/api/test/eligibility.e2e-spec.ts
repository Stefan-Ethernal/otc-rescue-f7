import type { Eligibility, IneligibilityReason, TradeRequest } from '@otc/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Agent, createCase, fillTidewater, putInStatus } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const SATURDAY = '2027-03-13T09:00:00Z';

const TRADE: TradeRequest = {
  clientId: 'client-03',
  side: 'BUY',
  asset: 'BTC',
  currency: 'EUR',
  amount: '600000',
};

describe('eligibility (e2e)', () => {
  let app: TestApp;
  let nora: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    nora = await app.as('user-nora');
  });
  afterAll(() => app?.close());

  async function search(agent: Agent, trade: Partial<TradeRequest>): Promise<Eligibility> {
    const response = await agent.post('/api/eligibility').send({ ...TRADE, ...trade });
    expect(response.status, `${response.text}`).toBe(200);
    return response.body as Eligibility;
  }

  /** `null` when the desk can take the trade. */
  async function reasonsOf(
    deskId: string,
    trade: Partial<TradeRequest>,
    agent = nora,
  ): Promise<IneligibilityReason[] | null> {
    const { eligible, ineligible } = await search(agent, trade);
    if (eligible.some((desk) => desk.deskId === deskId)) return null;
    return ineligible.find((desk) => desk.deskId === deskId)!.reasons;
  }

  it('the desks that can take the trade come first, the cheapest on top', async () => {
    expect(await search(nora, {})).toEqual({
      asOf: '2027-03-10T09:00:00.000Z',
      eligible: [
        {
          deskId: 'desk-quarry',
          deskName: 'Quarry Lane Markets',
          feePct: '0.40',
          feeAmount: '2400.00',
        },
        {
          deskId: 'desk-tidewater',
          deskName: 'Tidewater Exchange',
          feePct: '0.45',
          feeAmount: '2700.00',
        },
      ],
      ineligible: [
        {
          deskId: 'desk-ironwood',
          deskName: 'Ironwood Settlement',
          reasons: ['JURISDICTION_OUTSIDE_PERIMETER'],
        },
        {
          deskId: 'desk-larkspur',
          deskName: 'Larkspur Trading House',
          reasons: ['NO_AGREEMENT'],
        },
        {
          deskId: 'desk-saltmarsh',
          deskName: 'Saltmarsh Brokerage',
          reasons: ['JURISDICTION_OUTSIDE_PERIMETER'],
        },
      ],
    });
  });

  it('desks with the same fee are sorted by name', async () => {
    const { eligible } = await search(nora, { clientId: 'client-01' });

    expect(eligible.map(({ deskName, feePct }) => [deskName, feePct])).toEqual([
      ['Saltmarsh Brokerage', '0.35'],
      ['Ironwood Settlement', '0.40'],
      ['Quarry Lane Markets', '0.40'],
      ['Tidewater Exchange', '0.45'],
    ]);
  });

  it('when no desk can take the trade, every reason is given', async () => {
    const onSaturday = await app.as('user-nora', SATURDAY);
    const trade = { clientId: 'client-10', currency: 'JPY', amount: '10' };
    const outside = [
      'AMOUNT_BELOW_MIN',
      'CURRENCY_NOT_SUPPORTED',
      'JURISDICTION_OUTSIDE_PERIMETER',
    ];

    expect(await search(onSaturday, trade)).toEqual({
      asOf: '2027-03-13T09:00:00.000Z',
      eligible: [],
      ineligible: [
        ['desk-ironwood', 'Ironwood Settlement', [...outside, 'PAST_CUTOFF']],
        ['desk-larkspur', 'Larkspur Trading House', [...outside, 'NO_AGREEMENT', 'PAST_CUTOFF']],
        ['desk-quarry', 'Quarry Lane Markets', [...outside, 'PAST_CUTOFF']],
        ['desk-saltmarsh', 'Saltmarsh Brokerage', [...outside, 'PAST_CUTOFF']],
        ['desk-tidewater', 'Tidewater Exchange', [...outside, 'PAST_CUTOFF']],
      ].map(([deskId, deskName, reasons]) => ({ deskId, deskName, reasons })),
    });
  });

  it('the search counts the open cases of both teams', async () => {
    const sami = await app.as('user-sami');
    const atTidewater = { deskId: 'desk-tidewater' };
    await createCase(nora, { ...atTidewater, amount: '1000000' });
    await createCase(nora, { ...atTidewater, amount: '400000.50' });
    await createCase(sami, { ...atTidewater, clientId: 'client-11', amount: '1000000' });
    await createCase(sami, { ...atTidewater, clientId: 'client-11', currency: 'USD' });
    for (const status of ['REJECTED', 'SETTLED', 'CANCELLED'] as const) {
      await putInStatus(app, await createCase(nora, { ...atTidewater, amount: '50000' }), status);
    }

    expect(await reasonsOf('desk-tidewater', { amount: '599999.50' })).toBeNull();
    expect(await reasonsOf('desk-tidewater', { amount: '599999.51' })).toEqual([
      'OPEN_LIMIT_REACHED',
    ]);
  });

  it('what is settled frees the limit, the rest does not', async () => {
    const sami = await app.as('user-sami');
    await fillTidewater(app, nora, sami);

    for (const [agent, clientId] of [
      [nora, 'client-03'],
      [sami, 'client-11'],
    ] as const) {
      const reasonsFor = (amount: string) =>
        reasonsOf('desk-tidewater', { clientId, amount }, agent);
      expect(await reasonsFor('400000.50')).toBeNull();
      expect(await reasonsFor('400000.51')).toEqual(['OPEN_LIMIT_REACHED']);
    }
  });
});
