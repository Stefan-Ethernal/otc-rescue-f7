import type { Case, ErrorCode } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tx } from '../src/db/db.js';
import type { CaseAction } from '../src/domain/case-life.js';
import { type Agent, caseRequest, createCase } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const ROUNDS = 10;
/** The most that Tidewater takes in one trade: three of them reach its limit. */
const THIRD_OF_LIMIT = { deskId: 'desk-tidewater', amount: '1000000' };

/** What needs two approvals. */
const LARGE = { amount: '2000000' };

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

  /**
   * Sends the requests while a transaction holds the rows that `hold` locks, and lets go when all of
   * them wait: so they meet, however fast the machine is. With `inOrder` each is sent once those before
   * it wait, so the first of them is the first to act.
   */
  async function meet(
    hold: (tx: Tx) => Promise<unknown>,
    requests: readonly (() => Promise<Response>)[],
    { inOrder = false } = {},
  ): Promise<Response[]> {
    const queued = (count: number) =>
      vi.waitFor(async () => expect(await waiting()).toBe(count), { timeout: 5_000 });
    const { answers } = await app.db.transaction(
      async (tx) => {
        await hold(tx);
        const sent: Promise<Response>[] = [];
        for (const send of requests) {
          sent.push(send());
          if (inOrder) await queued(sent.length);
        }
        await queued(requests.length);
        return { answers: Promise.all(sent) }; // in an object, or the transaction would wait for it
      },
      { timeout: 10_000 },
    );
    return answers;
  }

  /**
   * How many connections to this database wait for a lock, also behind one another. It is asked
   * outside the transaction, in which PostgreSQL would go on showing the connections of the first look.
   */
  async function waiting(): Promise<number> {
    const { db } = app;
    const rows = await db.query(
      db.raw.sql`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0
      `
        .returnsRow({ waiting: 'pg/int4@1' })
        .build(),
    );
    return rows[0]!.waiting;
  }

  const holdCase = (id: string) => (tx: Tx) => tx.orm.public.Case.where({ id }).forUpdate().first();

  /** The status of each answer, with the code of a refusal. */
  const outcomes = (responses: readonly Response[]) =>
    responses.map(({ status, body }) =>
      status === 200 ? 200 : `${status} ${(body as { code: ErrorCode }).code}`,
    );

  const winnersFirst = (a: string | number, b: string | number) =>
    String(a).localeCompare(String(b));

  /** The case as it is stored, whose approvals are its events `APPROVED`. */
  async function stored(id: string): Promise<Case> {
    const c = (await nora.get(`/api/cases/${id}`)).body as Case;
    expect(c.approvals).toEqual(
      c.events.filter(({ type }) => type === 'APPROVED').map(({ by, at }) => ({ by, at })),
    );
    return c;
  }

  const approversOf = (c: Case) => c.approvals.map(({ by }) => by.id).toSorted();

  it('two approvals that meet both count', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { id } = await createCase(nora, LARGE);

      const responses = await meet(holdCase(id), [
        () => act(nadia, id, 'approve'),
        () => act(noah, id, 'approve'),
      ]);

      expect(outcomes(responses)).toEqual([200, 200]);
      const c = await stored(id);
      expect(c).toMatchObject({ status: 'APPROVED', approvalsNeeded: 2 });
      expect(approversOf(c)).toEqual(['user-nadia', 'user-noah']);
      expect(c.events).toHaveLength(3);
    }
  });

  it('no approval too many counts', async () => {
    const niels = await app.as('user-niels');
    await app.db.orm.public.User.where({ id: 'user-niels' }).updateFirst({ role: 'APPROVER' });
    const approve = (agent: Agent, id: string) => () => act(agent, id, 'approve');

    const large = await createCase(nora, LARGE);
    const three = await meet(
      holdCase(large.id),
      [nadia, noah, niels].map((agent) => approve(agent, large.id)),
    );
    expect(outcomes(three).toSorted(winnersFirst)).toEqual([200, 200, '409 INVALID_STATE']);
    expect(await stored(large.id)).toMatchObject({ status: 'APPROVED' });
    expect((await stored(large.id)).approvals).toHaveLength(2);

    const small = await createCase(nora);
    const two = await meet(holdCase(small.id), [approve(nadia, small.id), approve(noah, small.id)]);
    expect(outcomes(two).toSorted(winnersFirst)).toEqual([200, '409 INVALID_STATE']);
    expect((await stored(small.id)).approvals).toHaveLength(1);

    const twice = await createCase(nora, LARGE);
    const same = await meet(holdCase(twice.id), [
      approve(nadia, twice.id),
      approve(nadia, twice.id),
    ]);
    expect(outcomes(same).toSorted(winnersFirst)).toEqual([200, '409 ALREADY_APPROVED']);
    const waiting = await stored(twice.id);
    expect([waiting.status, approversOf(waiting)]).toEqual(['PENDING', ['user-nadia']]);

    // One approval was enough, so the second try of the same person finds an approved case.
    const smallTwice = await createCase(nora);
    const met = await meet(holdCase(smallTwice.id), [
      approve(nadia, smallTwice.id),
      approve(nadia, smallTwice.id),
    ]);
    expect(outcomes(met).toSorted(winnersFirst)).toEqual([200, '409 INVALID_STATE']);
    expect(outcomes([await act(nadia, smallTwice.id, 'approve')])).toEqual(['409 INVALID_STATE']);
    const approved = await stored(smallTwice.id);
    expect([approved.status, approversOf(approved)]).toEqual(['APPROVED', ['user-nadia']]);
  });

  it('an approval and a rejection that meet do not both succeed', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      for (const [agent, action, body, ended] of [
        [nadia, 'reject', { reason: 'Too large' }, 'REJECTED'],
        [nora, 'cancel', {}, 'CANCELLED'],
      ] as const) {
        const { id } = await createCase(nora, LARGE);
        const requests = [() => act(noah, id, 'approve'), () => act(agent, id, action, body)];
        const isApprovalFirst = round % 2 === 0;

        const met = await meet(holdCase(id), isApprovalFirst ? requests : requests.toReversed(), {
          inOrder: true,
        });

        expect(outcomes(met)).toEqual([200, '409 INVALID_STATE']);
        const c = await stored(id);
        expect([c.status, c.events.map(({ type }) => type)]).toEqual(
          isApprovalFirst ? ['PENDING', ['CREATED', 'APPROVED']] : [ended, ['CREATED', ended]],
        );
      }
    }
  });

  it('two approvals and a rejection that meet leave one outcome', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const niels = await app.as('user-niels');
      await app.db.orm.public.User.where({ id: 'user-niels' }).updateFirst({ role: 'APPROVER' });
      const { id } = await createCase(nora, LARGE);
      const reject = () => act(niels, id, 'reject', { reason: 'Too large' });
      const requests = [() => act(nadia, id, 'approve'), () => act(noah, id, 'approve')];
      // The rejection wins only where it is the first: after an approval it has missed something.
      const place = round % 3;

      const met = await meet(holdCase(id), requests.toSpliced(place, 0, reject), {
        inOrder: true,
      });

      const isRejected = place === 0;
      expect(outcomes(met.toSpliced(place, 1))).toEqual(
        isRejected ? ['409 INVALID_STATE', '409 INVALID_STATE'] : [200, 200],
      );
      expect(outcomes([met[place]!])).toEqual([isRejected ? 200 : '409 INVALID_STATE']);
      const c = await stored(id);
      expect([c.status, approversOf(c)]).toEqual(
        isRejected ? ['REJECTED', []] : ['APPROVED', ['user-nadia', 'user-noah']],
      );
    }
  });

  it('only one of two people succeeds', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const created = await createCase(nora);
      const { id } = created;
      const responses = await meet(holdCase(id), [
        () => act(noah, id, 'approve'),
        () => act(nadia, id, 'reject', { reason: 'Too large' }),
        () => act(nora, id, 'cancel'),
      ]);
      const { status } = await expectOneWinner(created, responses);
      expect(responses.map((response) => response.status)).toEqual(
        ['APPROVED', 'REJECTED', 'CANCELLED'].map((won) => (won === status ? 200 : 409)),
      );
    }
  });

  it('an approval and a cancellation that meet do not both succeed', async () => {
    const created = await createCase(nora);
    const responses = await meet(holdCase(created.id), [
      () => act(noah, created.id, 'approve'),
      () => act(nora, created.id, 'cancel'),
    ]);
    await expectOneWinner(created, responses);
    expect(responses.find(({ status }) => status === 409)!.body).toMatchObject({
      message: expect.stringContaining('Somebody else has just acted on this case') as unknown,
    });

    const later = await createCase(nora);
    expect((await act(noah, later.id, 'approve')).status).toBe(200);
    expect((await act(nora, later.id, 'cancel')).status).toBe(200);
  });

  it('a double click is told as one', async () => {
    const created = await createCase(nora);
    const cancel = () => act(nora, created.id, 'cancel');

    const responses = await meet(holdCase(created.id), [cancel, cancel]);

    await expectOneWinner(created, responses);
    expect(responses.find(({ status }) => status === 409)!.body).toMatchObject({
      message: expect.stringMatching(/^You have just acted on this case/) as unknown,
    });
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

  it('approvals and new cases wait for a change of the desk', async () => {
    const { id } = await createCase(nora, THIRD_OF_LIMIT);

    const responses = await meet(
      (tx) =>
        tx.orm.public.Desk.where({ id: THIRD_OF_LIMIT.deskId }).updateFirst({
          openLimit: '999999.99',
        }),
      [
        () => act(noah, id, 'approve'),
        () => Promise.resolve(nora.post('/api/cases').send(caseRequest(THIRD_OF_LIMIT))),
      ],
    );

    for (const { status, body } of responses) {
      expect([status, body]).toMatchObject([
        422,
        { code: 'DESK_INELIGIBLE', details: { reasons: ['OPEN_LIMIT_REACHED'] } },
      ]);
    }
  });
});
