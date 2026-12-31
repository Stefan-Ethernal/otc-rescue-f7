import type { CreateCaseRequest, IneligibilityReason } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type Agent,
  caseRequest,
  createCase,
  fillTidewater,
  putInStatus,
} from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

/** The last hours of Bramble & Finch's consent, and a time after it. */
const LAST_DAY = '2027-03-10T09:00:00Z';
const DAY_AFTER = '2027-03-11T09:00:00Z';
const WITHOUT_CONSENT = 'client-02';

const AT_TIDEWATER = { deskId: 'desk-tidewater' };

function expectError(response: Response, status: number, code: string, what = 'the answer'): void {
  expect([response.status, response.body], `${what}`).toEqual([
    status,
    { code, message: expect.stringMatching(/\w.*\.$/) as unknown },
  ]);
}

describe('creating and reading a case (e2e)', () => {
  let app: TestApp;
  let nora: Agent;
  let sami: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    nora = await app.as('user-nora');
    sami = await app.as('user-sami');
  });
  afterAll(() => app?.close());

  function create(agent: Agent, overrides: Partial<CreateCaseRequest> = {}): Promise<Response> {
    return Promise.resolve(agent.post('/api/cases').send(caseRequest(overrides)));
  }

  function search(agent: Agent, overrides: Partial<CreateCaseRequest> = {}): Promise<Response> {
    return Promise.resolve(agent.post('/api/eligibility').send(caseRequest(overrides)));
  }

  async function storedRows(): Promise<{ cases: number; events: number }> {
    const { Case, CaseEvent } = app.db.orm.public;
    const [{ cases }, { events }] = await Promise.all([
      Case.aggregate((all) => ({ cases: all.count() })),
      CaseEvent.aggregate((all) => ({ events: all.count() })),
    ]);
    return { cases, events };
  }

  function expectIneligible(response: Response, reasons: IneligibilityReason[], name: string) {
    expect([response.status, response.body]).toEqual([
      422,
      {
        code: 'DESK_INELIGIBLE',
        message: expect.stringContaining(name) as unknown,
        details: { reasons },
      },
    ]);
  }

  it('without consent nothing can be requested', async () => {
    const tooLate = await app.as('user-nora', DAY_AFTER);
    for (const trade of [{}, { currency: 'JPY', amount: '1', deskId: 'desk-larkspur' }]) {
      const request = { clientId: WITHOUT_CONSENT, ...trade };
      expectError(await search(tooLate, request), 422, 'CONSENT_EXPIRED');
      expectError(await create(tooLate, request), 422, 'CONSENT_EXPIRED');
    }
    expect(await storedRows()).toEqual({ cases: 0, events: 0 });

    expect((await search(nora, { clientId: WITHOUT_CONSENT })).status).toBe(200);
    expect((await create(nora, { clientId: WITHOUT_CONSENT })).status).toBe(201);
  });

  it('more than 500,000.00 needs an approval', async () => {
    const upTo = await create(nora, { amount: '500000' });
    const above = await create(nora, { amount: '500000.01', side: 'SELL', asset: 'USDC' });

    const by = { id: 'user-nora', name: 'Nora Lind' };
    const at = '2027-03-10T09:00:00.000Z';
    const common = {
      teamId: 'team-north',
      clientId: 'client-03',
      clientName: 'Copperfield Assets',
      currency: 'EUR',
      deskId: 'desk-quarry',
      deskName: 'Quarry Lane Markets',
      createdAt: at,
      createdBy: by,
      owner: by,
      previousOwners: [],
      approvals: [],
      settledAmount: '0.00',
      settlements: [],
      events: [{ type: 'CREATED', at, by, note: null }],
    };
    expect([upTo.status, upTo.body]).toEqual([
      201,
      {
        ...common,
        id: 'case-0001',
        status: 'APPROVED',
        approvalsNeeded: 0,
        side: 'BUY',
        asset: 'BTC',
        amount: '500000.00',
        feePct: '0.50',
        feeAmount: '2500.00',
      },
    ]);
    expect([above.status, above.body]).toEqual([
      201,
      {
        ...common,
        id: 'case-0002',
        status: 'PENDING',
        approvalsNeeded: 1,
        side: 'SELL',
        asset: 'USDC',
        amount: '500000.01',
        feePct: '0.40',
        feeAmount: '2000.00',
      },
    ]);
    for (const { body } of [upTo, above]) {
      const { id } = body as { id: string };
      const read = await nora.get(`/api/cases/${id}`);
      expect([read.status, read.body]).toEqual([200, body]);
    }
    expect(await storedRows()).toEqual({ cases: 2, events: 2 });
  });

  it('the amount says how many approvals are needed', async () => {
    for (const [amount, approvalsNeeded, status] of [
      ['500000.00', 0, 'APPROVED'],
      ['500000.01', 1, 'PENDING'],
      ['1500000.00', 1, 'PENDING'],
      ['1500000.01', 2, 'PENDING'],
    ] as const) {
      expect(await createCase(nora, { amount })).toMatchObject({
        amount,
        approvalsNeeded,
        approvals: [],
        status,
      });
    }
  });

  it('an approver creates cases under the same rule', async () => {
    const nadia = await app.as('user-nadia');
    const by = { id: 'user-nadia', name: 'Nadia Berg' };
    for (const [amount, status] of [
      ['500000.00', 'APPROVED'],
      ['500000.01', 'PENDING'],
    ] as const) {
      expect(await createCase(nadia, { amount })).toMatchObject({
        status,
        createdBy: by,
        events: [{ type: 'CREATED', by, note: null }],
      });
    }
  });

  it('everything is checked again when the case is created', async () => {
    const { Desk } = app.db.orm.public;
    expect(JSON.stringify((await search(nora)).body)).toMatch(/eligible":\[[^\]]*desk-tidewater/);

    const atCutoff = nora
      .post('/api/cases')
      .set('X-As-Of', '2027-03-10T16:30:00Z')
      .send(caseRequest(AT_TIDEWATER));
    expectIneligible(await atCutoff, ['PAST_CUTOFF'], 'Tidewater Exchange');

    await Desk.where({ id: 'desk-tidewater' }).updateFirst({ openLimit: '599999.99' });
    expectIneligible(
      await create(nora, AT_TIDEWATER),
      ['OPEN_LIMIT_REACHED'],
      'Tidewater Exchange',
    );

    await Desk.where({ id: 'desk-tidewater' }).updateFirst({ hasAgreement: false });
    expectIneligible(
      await create(nora, AT_TIDEWATER),
      ['NO_AGREEMENT', 'OPEN_LIMIT_REACHED'],
      'Tidewater Exchange',
    );

    await Desk.where({ id: 'desk-larkspur' }).updateFirst({ openLimit: '0.00' });
    const everythingWrong = nora
      .post('/api/cases')
      .set('X-As-Of', '2027-03-10T16:30:00Z')
      .send(
        caseRequest({
          clientId: 'client-10',
          deskId: 'desk-larkspur',
          currency: 'JPY',
          amount: '10',
        }),
      );
    expectIneligible(
      await everythingWrong,
      [
        'AMOUNT_BELOW_MIN',
        'CURRENCY_NOT_SUPPORTED',
        'JURISDICTION_OUTSIDE_PERIMETER',
        'NO_AGREEMENT',
        'PAST_CUTOFF',
        'OPEN_LIMIT_REACHED',
      ],
      'Larkspur Trading House',
    );
    expect(await storedRows()).toEqual({ cases: 0, events: 0 });
  });

  it('the limit counts the open cases of both teams', async () => {
    await createCase(nora, { ...AT_TIDEWATER, amount: '1000000' });
    await createCase(nora, { ...AT_TIDEWATER, amount: '400000.50' });
    await createCase(sami, { ...AT_TIDEWATER, clientId: 'client-11', amount: '1000000' });
    await createCase(sami, { ...AT_TIDEWATER, clientId: 'client-11', currency: 'USD' });
    for (const status of ['REJECTED', 'SETTLED', 'CANCELLED'] as const) {
      await putInStatus(app, await createCase(nora, { ...AT_TIDEWATER, amount: '50000' }), status);
    }

    expectIneligible(
      await create(nora, { ...AT_TIDEWATER, amount: '599999.51' }),
      ['OPEN_LIMIT_REACHED'],
      'Tidewater Exchange',
    );
    expect((await create(nora, { ...AT_TIDEWATER, amount: '599999.50' })).status).toBe(201);
  });

  it('what is settled frees the limit, the rest does not', async () => {
    for (const [agent, clientId] of [
      [() => nora, 'client-03'],
      [() => sami, 'client-11'],
    ] as const) {
      await app.reset();
      nora = await app.as('user-nora');
      sami = await app.as('user-sami');
      await fillTidewater(app, nora, sami);
      const trade = { ...AT_TIDEWATER, clientId };

      expectIneligible(
        await create(agent(), { ...trade, amount: '400000.51' }),
        ['OPEN_LIMIT_REACHED'],
        'Tidewater Exchange',
      );
      expect((await create(agent(), { ...trade, amount: '400000.50' })).status).toBe(201);
    }
  });

  it('a repeated request id answers the first case, for its sender only', async () => {
    // The first digit of the third group is the version, and no standard knows f.
    const requestId = '6f1c1a52-8a6d-fc0e-9a51-0d3f0b0a1c01';
    const request = { requestId, clientId: WITHOUT_CONSENT };
    const first = await createCase(await app.as('user-nora', LAST_DAY), request);

    const tooLate = await app.as('user-nora', DAY_AFTER);
    for (const [what, agent, repeated] of [
      ['the same', nora, request],
      ['in capitals', nora, { ...request, requestId: requestId.toUpperCase() }],
      ['another desk', nora, { ...request, ...AT_TIDEWATER, amount: '700000' }],
      ['an unknown desk', nora, { ...request, deskId: 'desk-none' }],
      ['an unknown client', nora, { ...request, clientId: 'client-none' }],
      ['after the consent ran out', tooLate, request],
    ] as const) {
      const response = await create(agent, repeated);
      expect([response.status, response.body], `${what}`).toEqual([200, first]);
    }
    expect(await storedRows()).toEqual({ cases: 1, events: 1 });

    const niels = await app.as('user-niels');
    const ofColleague = await create(niels, request);
    expect(ofColleague.status).toBe(201);
    expect(ofColleague.body).toMatchObject({ id: 'case-0002', createdBy: { id: 'user-niels' } });
  });

  it('a repeated request shows the approvals so far', async () => {
    const request = caseRequest({ amount: '2000000' });
    const created = await createCase(nora, request);
    const nadia = await app.as('user-nadia');
    const approved = await nadia.post(`/api/cases/${created.id}/approve`);

    const repeated = await create(nora, request);

    expect([repeated.status, repeated.body]).toEqual([200, approved.body]);
    expect(repeated.body).toMatchObject({
      id: created.id,
      status: 'PENDING',
      approvalsNeeded: 2,
      approvals: [{ by: { id: 'user-nadia', name: 'Nadia Berg' }, at: created.createdAt }],
    });
    expect(await storedRows()).toEqual({ cases: 1, events: 2 });
  });

  it('a repeated request finds a case that was handed over', async () => {
    const request = caseRequest();
    const created = await createCase(nora, request);
    const handedOver = await nora
      .post(`/api/cases/${created.id}/handover`)
      .send({ userId: 'user-niels' });
    expect(handedOver.status, `${handedOver.text}`).toBe(200);

    const repeated = await create(nora, request);

    expect([repeated.status, repeated.body]).toEqual([200, handedOver.body]);
    expect(repeated.body).toMatchObject({
      id: created.id,
      createdBy: { id: 'user-nora' },
      owner: { id: 'user-niels', name: 'Niels Aro' },
    });
    expect(await storedRows()).toEqual({ cases: 1, events: 2 });
    // It stays the request of its sender: the new owner's is another one.
    expect((await create(await app.as('user-niels'), request)).status).toBe(201);
  });

  it('a request that is not valid is refused', async () => {
    const wrong = {
      clientId: 3,
      side: 'HOLD',
      asset: 'DOGE',
      currency: 'eur',
      amount: 600_000,
      deskId: '',
      requestId: '1',
    };
    for (const [field, value] of Object.entries(wrong)) {
      for (const input of [value, undefined]) {
        const body = { ...caseRequest(), [field]: input };
        const paths = ['/api/cases'];
        if (field !== 'deskId' && field !== 'requestId') paths.push('/api/eligibility');
        for (const path of paths) {
          const response = await nora.post(path).send(body);
          expectError(response, 400, 'VALIDATION_ERROR', `${path} ${field}`);
          expect((response.body as { message: string }).message).toContain(`"${field}"`);
        }
      }
    }
    expect(await storedRows()).toEqual({ cases: 0, events: 0 });
  });

  it('clients of the other team do not exist', async () => {
    const ofSouth = { clientId: 'client-05' };
    const unknown = { clientId: 'client-none' };
    for (const send of [create, search]) {
      const [foreign, missing] = [await send(nora, ofSouth), await send(nora, unknown)];
      expectError(foreign, 404, 'NOT_FOUND');
      expect(foreign.body).toEqual(missing.body);
      expectError(await send(nora, { ...unknown, amount: '0' }), 400, 'VALIDATION_ERROR');
    }
    // Its consent ran out too, which Nora must not learn.
    expectError(await create(nora, { clientId: 'client-06' }), 404, 'NOT_FOUND');

    const noDesk = { deskId: 'desk-none' };
    expectError(await create(nora, noDesk), 404, 'NOT_FOUND');
    const tooLate = await app.as('user-nora', DAY_AFTER);
    const expired = { ...noDesk, clientId: WITHOUT_CONSENT };
    expectError(await create(tooLate, expired), 404, 'NOT_FOUND');
    expect(await storedRows()).toEqual({ cases: 0, events: 0 });
  });

  it('cases of the other team do not exist', async () => {
    const north = await createCase(nora);
    const south = await createCase(sami, { ...AT_TIDEWATER, clientId: 'client-11' });
    const missing = await nora.get('/api/cases/case-9999');
    expectError(missing, 404, 'NOT_FOUND');

    for (const id of [
      south.id,
      `${north.id}%00`,
      '%00',
      `${north.id}%0A`,
      `${north.id}%27`,
      '%22%27--',
      north.id.toUpperCase(),
    ]) {
      const response = await nora.get(`/api/cases/${id}`);
      expect([response.status, response.body], `${id}`).toEqual([404, missing.body]);
    }

    const adam = await app.as('user-adam');
    expect((await adam.get(`/api/cases/${north.id}`)).body).toEqual(north);
    expect((await adam.get(`/api/cases/${south.id}`)).body).toEqual(south);
    expectError(await app.http().get(`/api/cases/${north.id}`), 401, 'NOT_SIGNED_IN');
  });

  it('an administrator requests nothing', async () => {
    const adam = await app.as('user-adam');
    for (const path of ['/api/eligibility', '/api/cases']) {
      expectError(await adam.post(path).send(caseRequest()), 403, 'FORBIDDEN');
      expectError(await adam.post(path).send({ amount: 1 }), 403, 'FORBIDDEN');
    }
    expect(await storedRows()).toEqual({ cases: 0, events: 0 });
  });

  it('a colleague reads the case with the current name and the kept fee', async () => {
    const created = await createCase(nora);
    const { Client, Desk } = app.db.orm.public;
    await Client.where({ id: 'client-03' }).updateFirst({ name: 'Copperfield & Daughters' });
    await Desk.where({ id: 'desk-quarry' }).updateFirst({
      feeTiers: [{ upTo: '4000000.00', feePct: '9.99' }],
    });

    const niels = await app.as('user-niels');
    const read = await niels.get(`/api/cases/${created.id}`);

    expect([read.status, read.body]).toEqual([
      200,
      { ...created, clientName: 'Copperfield & Daughters' },
    ]);
  });

  it('case numbers go on after 9999', async () => {
    const { db } = app;
    await db.execute(db.raw.sql`SELECT setval('case_seq_seq', 9999)`.affectedCount().build());
    for (const id of ['case-10000', 'case-10001']) {
      const created = await createCase(nora, { requestId: randomUUID() });
      expect(created.id).toBe(id);
      expect((await nora.get(`/api/cases/${id}`)).body).toEqual(created);
    }
  });
});
