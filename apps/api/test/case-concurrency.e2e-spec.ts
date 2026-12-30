import type { Case, CreateCaseRequest } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tx } from '../src/db/db.js';
import { type Agent, caseRequest, createCase } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

/** The most that Tidewater takes in one trade: three of them reach its limit. */
const THIRD_OF_LIMIT = { deskId: 'desk-tidewater', amount: '1000000' };

describe('cases at the same moment (e2e)', () => {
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

  function create(agent: Agent, request: CreateCaseRequest): Promise<Response> {
    return Promise.resolve(agent.post('/api/cases').send(request));
  }

  async function storedAmounts(): Promise<string[]> {
    const cases = await app.db.orm.public.Case.all();
    return cases.map(({ amount }) => amount);
  }

  function statusesOf(responses: Response[]): number[] {
    return responses.map(({ status }) => status).toSorted((a, b) => a - b);
  }

  /** One 201 and else 200, all with the same case. */
  function expectOneCase(responses: Response[]): Case {
    expect(statusesOf(responses)).toEqual([...responses.slice(1).map(() => 200), 201]);
    const created = responses.find(({ status }) => status === 201)!.body as Case;
    for (const { body } of responses) expect(body).toEqual(created);
    return created;
  }

  it('the limit holds when trades arrive together', async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        index % 2 === 0
          ? create(nora, caseRequest(THIRD_OF_LIMIT))
          : create(sami, caseRequest({ ...THIRD_OF_LIMIT, clientId: 'client-11' })),
      ),
    );

    expect(statusesOf(responses)).toEqual([201, 201, 201, 422, 422, 422, 422, 422, 422, 422]);
    for (const { body } of responses.filter(({ status }) => status === 422)) {
      expect(body).toMatchObject({
        code: 'DESK_INELIGIBLE',
        details: { reasons: ['OPEN_LIMIT_REACHED'] },
      });
    }
    expect(await storedAmounts()).toEqual(['1000000.00', '1000000.00', '1000000.00']);
  });

  it('a request creates one case, however often it is sent', async () => {
    const roomy = caseRequest();
    const first = expectOneCase(
      await Promise.all(Array.from({ length: 10 }, () => create(nora, roomy))),
    );
    const later = await create(nora, roomy);
    expect([later.status, later.body]).toEqual([200, first]);
    expect(await storedAmounts()).toEqual(['600000.00']);

    await createCase(nora, THIRD_OF_LIMIT);
    await createCase(nora, THIRD_OF_LIMIT);
    const last = caseRequest(THIRD_OF_LIMIT);
    const filling = expectOneCase(
      await Promise.all(Array.from({ length: 10 }, () => create(nora, last))),
    );
    const again = await create(nora, last);
    expect([again.status, again.body]).toEqual([200, filling]);
    expect(await storedAmounts()).toHaveLength(4);
  });

  it('one request id sent for two desks at once creates one case', async () => {
    const request = caseRequest();
    const deskIds = ['desk-quarry', 'desk-tidewater'];

    expectOneCase(
      await Promise.all(
        Array.from({ length: 10 }, (_, index) =>
          create(nora, { ...request, deskId: deskIds[index % 2]! }),
        ),
      ),
    );

    expect(await storedAmounts()).toHaveLength(1);
    expect(await app.db.orm.public.CaseEvent.all()).toHaveLength(1);
  });

  it('a case never outruns an import', async () => {
    const { answer } = await app.db.transaction(
      async (tx) => {
        await tx.orm.public.Client.where({ id: 'client-03' }).updateFirst({
          consentExpiresOn: '2027-03-09',
        });
        const creation = create(nora, caseRequest());
        await vi.waitFor(async () => expect(await waitingFor(tx)).toBe(1), { timeout: 5_000 });
        return { answer: creation }; // in an object, or the transaction would wait for it
      },
      { timeout: 10_000 },
    );

    const response = await answer;
    expect([response.status, response.body]).toMatchObject([422, { code: 'CONSENT_EXPIRED' }]);
    expect(await storedAmounts()).toEqual([]);
  });

  /** How many connections wait for a lock that the transaction holds. */
  async function waitingFor(tx: Tx): Promise<number> {
    const rows = await tx.query(
      tx.raw.sql`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))
      `
        .returnsRow({ waiting: 'pg/int4@1' })
        .build(),
    );
    return rows[0]!.waiting;
  }
});
