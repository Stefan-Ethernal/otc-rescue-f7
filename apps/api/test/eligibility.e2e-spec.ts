import type { Case, Eligibility, IneligibilityReason, TradeRequest } from '@otc/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Agent,
  caseRequest,
  createCase,
  fillTidewater,
  putInStatus,
} from './support/cases.js';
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

  describe('a desk that is full for both teams together', () => {
    const IN_POUNDS = { deskId: 'desk-tidewater', clientId: 'client-12', currency: 'GBP' };
    const REFUSAL =
      'Tidewater Exchange cannot take this trade: the open cases of both teams in this currency ' +
      'would exceed its limit, and you see only those of your own team.';

    async function createForSouth(...amounts: string[]): Promise<Case[]> {
      const sami = await app.as('user-sami');
      const cases: Case[] = [];
      for (const amount of amounts) {
        cases.push(await createCase(sami, { ...IN_POUNDS, clientId: 'client-05', amount }));
      }
      return cases;
    }

    /** The report of a trader: one open case of the own team, and the desk is full. */
    async function fillInPounds(): Promise<Case[]> {
      const ofSouth = await createForSouth('1000000', '1000000', '600000');
      await createCase(nora, { ...IN_POUNDS, amount: '400000' });
      return ofSouth;
    }

    const askForMore = () =>
      nora.post('/api/cases').send(caseRequest({ ...IN_POUNDS, amount: '100000' }));

    function expectNothingOf(cases: readonly Case[], text: string): void {
      expect(cases).not.toHaveLength(0);
      for (const { id, clientId, clientName, createdBy, amount } of cases) {
        const whole = amount.replace('.00', '');
        for (const fact of [id, clientId, clientName, createdBy.id, createdBy.name, whole]) {
          expect(text).not.toContain(fact);
        }
      }
      expect(text).not.toMatch(/south|\d{4}/i);
    }

    it('one open case of the own team can be too many', async () => {
      await fillInPounds();

      expect(await reasonsOf('desk-tidewater', { ...IN_POUNDS, amount: '100000' })).toEqual([
        'OPEN_LIMIT_REACHED',
      ]);
      expect((await nora.get('/api/cases')).body).toMatchObject({
        total: 1,
        items: [{ amount: '400000.00', currency: 'GBP' }],
      });
    });

    it('the refusal of a full desk says that both teams count', async () => {
      const ofSouth = await fillInPounds();

      const response = await askForMore();

      expect([response.status, response.body]).toEqual([
        422,
        {
          code: 'DESK_INELIGIBLE',
          message: REFUSAL,
          details: { reasons: ['OPEN_LIMIT_REACHED'] },
        },
      ]);
      expectNothingOf(ofSouth, response.text);
    });

    it('a full desk says the same when only the own team filled it', async () => {
      for (let count = 0; count < 3; count += 1) {
        await createCase(nora, { ...IN_POUNDS, amount: '1000000' });
      }

      const response = await askForMore();

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ message: REFUSAL });
    });

    it('a desk that is full in one currency takes another', async () => {
      await fillInPounds();

      const refused = await askForMore();
      const inEuros = { ...IN_POUNDS, currency: 'EUR', amount: '100000' };

      expect(refused.status).toBe(422);
      expect(refused.body).toMatchObject({ message: REFUSAL });
      expect(await reasonsOf('desk-tidewater', inEuros)).toBeNull();
      expect(await createCase(nora, inEuros)).toMatchObject({ currency: 'EUR' });
    });

    it('an approval refused for the limit says that both teams count', async () => {
      const ofSouth = await createForSouth('1000000');
      const { id } = await createCase(nora, { ...IN_POUNDS, amount: '700000' });
      await app.db.orm.public.Desk.where({ id: 'desk-tidewater' }).updateFirst({
        openLimit: '1500000.00',
      });
      const nadia = await app.as('user-nadia');

      const response = await nadia.post(`/api/cases/${id}/approve`);

      expect([response.status, response.body]).toEqual([
        422,
        {
          code: 'DESK_INELIGIBLE',
          message: REFUSAL,
          details: { reasons: ['OPEN_LIMIT_REACHED'] },
        },
      ]);
      expectNothingOf(ofSouth, response.text);
      expect((await nora.get(`/api/cases/${id}`)).body).toMatchObject({
        status: 'PENDING',
        approvals: [],
      });
    });
  });
});
