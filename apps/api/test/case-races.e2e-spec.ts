import type { Case } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CaseAction } from '../src/domain/case-life.js';
import { type Agent, caseRequest, createCase } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const ROUNDS = 10;
/** The most that Tidewater takes in one trade: three of them reach its limit. */
const THIRD_OF_LIMIT = { deskId: 'desk-tidewater', amount: '1000000' };

describe('acting at the same moment (e2e)', () => {
  let app: TestApp;
  let nora: Agent;
  let nadia: Agent;
  let noah: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    nora = await app.as('user-nora');
    nadia = await app.as('user-nadia');
    noah = await app.as('user-noah');
  });
  afterAll(() => app?.close());

  function act(agent: Agent, id: string, action: CaseAction, body = {}): Promise<Response> {
    return Promise.resolve(agent.post(`/api/cases/${id}/${action}`).send(body));
  }

  /** One request won, the others found the case changed, and only the winner is in the history. */
  async function expectOneWinner(created: Case, responses: Response[]): Promise<Case> {
    const winners = responses.filter(({ status }) => status === 200);
    expect(winners, `${responses.map(({ text }) => text).join('\n')}`).toHaveLength(1);
    for (const { status, body } of responses.filter((response) => response !== winners[0])) {
      expect([status, body]).toMatchObject([409, { code: 'INVALID_STATE' }]);
    }
    const stored = (await nora.get(`/api/cases/${created.id}`)).body as Case;
    expect(stored).toEqual(winners[0]!.body);
    expect(stored.events).toHaveLength(created.events.length + 1);
    expect(stored.events.at(-1)!.type).toBe(stored.status);
    return stored;
  }

  it('only one of two people succeeds', async () => {
    const approve = (id: string) => act(noah, id, 'approve');
    const reject = (id: string) => act(nadia, id, 'reject', { reason: 'Too large' });
    const cancel = (id: string) => act(nora, id, 'cancel');
    for (let round = 0; round < ROUNDS; round += 1) {
      for (const rivals of [
        [approve, reject],
        [cancel, reject],
        [approve, approve],
      ]) {
        const created = await createCase(nora);
        await expectOneWinner(created, await Promise.all(rivals.map((rival) => rival(created.id))));
      }

      // An approved case may still be cancelled, so here a second one can follow the approval.
      const { id } = await createCase(nora);
      const responses = await Promise.all([approve(id), reject(id), cancel(id)]);
      const { events } = (await nora.get(`/api/cases/${id}`)).body as Case;
      const history = events.map(({ type }) => type).join(' ');
      expect(history).toMatch(/^CREATED (APPROVED|REJECTED|CANCELLED|APPROVED CANCELLED)$/);
      const statuses = responses.map(({ status }) => status);
      expect(statuses).toEqual(
        ['APPROVED', 'REJECTED', 'CANCELLED'].map((type) => (history.includes(type) ? 200 : 409)),
      );
    }
  });

  it('an approved case ends only once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const settledOrNot = await createCase(nora, { amount: '500000' });
      const mixed = await expectOneWinner(
        settledOrNot,
        await Promise.all([
          act(noah, settledOrNot.id, 'settle', { reference: 'SET-1' }),
          act(nora, settledOrNot.id, 'cancel', { reason: 'Too late' }),
        ]),
      );
      expect(mixed.events.at(-1)!.note).toBe(mixed.status === 'SETTLED' ? 'SET-1' : 'Too late');

      const settledTwice = await createCase(nora, { amount: '500000' });
      const responses = await Promise.all([
        act(noah, settledTwice.id, 'settle', { reference: 'SET-A' }),
        act(nora, settledTwice.id, 'settle', { reference: 'SET-B' }),
      ]);
      const settled = await expectOneWinner(settledTwice, responses);
      const note = responses[0]!.status === 200 ? 'SET-A' : 'SET-B';
      expect(settled.events.at(-1)!.note).toBe(note);
    }
  });

  it('approvals and new cases share the limit', async () => {
    const sami = await app.as('user-sami');
    const pending = [
      await createCase(nora, THIRD_OF_LIMIT),
      await createCase(nora, THIRD_OF_LIMIT),
    ];
    const create = (agent: Agent, clientId: string) =>
      Promise.resolve(agent.post('/api/cases').send(caseRequest({ ...THIRD_OF_LIMIT, clientId })));

    const [creations, approvals] = await Promise.all([
      Promise.all([
        create(nora, 'client-03'),
        create(sami, 'client-11'),
        create(nora, 'client-03'),
        create(sami, 'client-11'),
      ]),
      Promise.all(pending.map(({ id }) => act(noah, id, 'approve'))),
    ]);

    expect(approvals.map(({ status }) => status)).toEqual([200, 200]);
    expect(creations.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([
      201, 422, 422, 422,
    ]);
    const stored = await app.db.orm.public.Case.all();
    expect(stored.map(({ amount }) => amount)).toEqual(['1000000.00', '1000000.00', '1000000.00']);
    expect(stored.filter(({ status }) => status === 'APPROVED')).toHaveLength(2);
  });
});
