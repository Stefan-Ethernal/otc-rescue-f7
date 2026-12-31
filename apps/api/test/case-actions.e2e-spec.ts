import { Logger } from '@nestjs/common';
import type {
  Approval,
  Case,
  CaseStatus,
  ErrorBody,
  ErrorCode,
  IneligibilityReason,
  Role,
} from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaseAction } from '../src/domain/case-life.js';
import { type Agent, caseRequest, createCase, putInStatus } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'] as const;
const ACTIONS = ['approve', 'reject', 'settle', 'cancel', 'handover'] as const;
const VALID_BODY = {
  approve: undefined,
  reject: { reason: 'Too large for this client' },
  settle: { reference: 'SET-2027-001' },
  cancel: { reason: 'The client changed their mind' },
  handover: { userId: 'user-niels', note: 'On holiday until Monday' },
} as const satisfies Record<CaseAction, object | undefined>;

const CREATED_AT = '2027-03-10T09:00:00.000Z';
/** Quarry Lane closes at 17:00 in Berlin. */
const AFTER_CUTOFF = '2027-03-10T16:00:00.000Z';
const NEXT_MORNING = '2027-03-11T09:00:00.000Z';

/** What needs two approvals. */
const LARGE = { amount: '2000000' };

const NORA = { id: 'user-nora', name: 'Nora Lind' };
const NADIA = { id: 'user-nadia', name: 'Nadia Berg' };
const NOAH = { id: 'user-noah', name: 'Noah Vance' };
const NIELS = { id: 'user-niels', name: 'Niels Aro' };

describe('acting on a case (e2e)', () => {
  let app: TestApp;
  /** A trader, who creates the cases unless a test says otherwise. */
  let nora: Agent;
  /** An approver of the same team. */
  let noah: Agent;
  /** The other approver of the team. */
  let nadia: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    nora = await app.as('user-nora');
    noah = await app.as('user-noah');
    nadia = await app.as('user-nadia');
  });
  afterAll(() => app?.close());

  async function act(
    agent: Agent,
    id: string,
    action: CaseAction,
    { body = VALID_BODY[action], at }: { body?: object | undefined; at?: string } = {},
  ): Promise<Response> {
    const request = agent.post(`/api/cases/${id}/${action}`);
    if (at) request.set('X-As-Of', at);
    return body ? request.send(body) : request;
  }

  async function read(id: string): Promise<Case> {
    const response = await nora.get(`/api/cases/${id}`);
    expect(response.status, `${response.text}`).toBe(200);
    return response.body as Case;
  }

  /** A case of Nora's that has the status, whatever it went through. */
  async function caseThatIs(status: (typeof STATUSES)[number], agent = nora): Promise<Case> {
    const created = await createCase(agent);
    await putInStatus(app, created, status);
    return read(created.id);
  }

  function expectCase(response: Response, status: CaseStatus): Case {
    expect([response.status, response.body], `${response.text}`).toMatchObject([200, { status }]);
    return response.body as Case;
  }

  function expectError(response: Response, status: number, code: ErrorCode, what = ''): void {
    expect([response.status, response.body], `${what}`).toEqual([
      status,
      { code, message: expect.stringMatching(/\w.*\.$/) as unknown },
    ]);
  }

  function expectIneligible(response: Response, reasons: IneligibilityReason[]): void {
    expect([response.status, response.body]).toEqual([
      422,
      {
        code: 'DESK_INELIGIBLE',
        message: expect.stringContaining('Quarry Lane Markets') as unknown,
        details: { reasons },
      },
    ]);
  }

  it('a case is approved and settled', async () => {
    const created = await createCase(nora);

    const approved = expectCase(
      await act(noah, created.id, 'approve', { at: '2027-03-10T09:30:00Z' }),
      'APPROVED',
    );
    const settled = expectCase(
      await act(nora, created.id, 'settle', { at: '2027-03-10T10:00:00Z' }),
      'SETTLED',
    );

    const approval = { type: 'APPROVED', at: '2027-03-10T09:30:00.000Z', by: NOAH, note: null };
    const settlement = {
      type: 'SETTLED',
      at: '2027-03-10T10:00:00.000Z',
      by: NORA,
      note: 'SET-2027-001',
    };
    const approvals = [{ by: NOAH, at: approval.at }];
    expect(created).toMatchObject({
      approvalsNeeded: 1,
      approvals: [],
      settledAmount: '0.00',
      settlements: [],
    });
    expect(approved).toEqual({
      ...created,
      status: 'APPROVED',
      approvals,
      events: [...created.events, approval],
    });
    expect(settled).toEqual({
      ...created,
      status: 'SETTLED',
      approvals,
      settledAmount: '600000.00',
      settlements: [
        { amount: '600000.00', reference: settlement.note, at: settlement.at, by: NORA },
      ],
      events: [...created.events, approval, settlement],
    });
    expect(await read(created.id)).toEqual(settled);
  });

  /** What can be settled at once, because it needs no approval. */
  const createApproved = (agent = nora) => createCase(agent, { amount: '400000' });

  it('a case is settled in parts', async () => {
    const created = await createApproved();
    const niels = await app.as('user-niels');
    const [first, second] = ['2027-03-10T09:30:00.000Z', '2027-03-10T10:00:00.000Z'] as const;
    const settlements = [
      { amount: '150000.50', reference: 'SET-1', at: first, by: NORA },
      { amount: '249999.50', reference: 'SET-2', at: second, by: NIELS },
    ];
    const events = settlements.map(({ reference, at, by }) => ({
      type: 'SETTLED',
      at,
      by,
      note: reference,
    }));

    const part = expectCase(
      await act(nora, created.id, 'settle', {
        body: { amount: '150000.5', reference: 'SET-1' },
        at: first,
      }),
      'PARTIALLY_SETTLED',
    );
    expect(part).toEqual({
      ...created,
      status: 'PARTIALLY_SETTLED',
      settledAmount: '150000.50',
      settlements: settlements.slice(0, 1),
      events: [...created.events, events[0]],
    });
    expect(await read(created.id)).toEqual(part);

    const whole = expectCase(
      await act(niels, created.id, 'settle', { body: { reference: 'SET-2' }, at: second }),
      'SETTLED',
    );
    expect(whole).toEqual({
      ...created,
      status: 'SETTLED',
      settledAmount: '400000.00',
      settlements,
      events: [...created.events, ...events],
    });
    expect(await read(created.id)).toEqual(whole);

    // Two equal parts are two settlements, not one that was sent twice.
    const { id } = await createApproved();
    const same = { body: { amount: '100000', reference: 'SET-3' } };
    expectCase(await act(nora, id, 'settle', same), 'PARTIALLY_SETTLED');
    const twice = expectCase(await act(nora, id, 'settle', same), 'PARTIALLY_SETTLED');
    const each = { amount: '100000.00', reference: 'SET-3', at: CREATED_AT, by: NORA };
    expect(twice).toMatchObject({ settledAmount: '200000.00', settlements: [each, each] });
  });

  it('a settlement without an amount settles all that is left', async () => {
    for (const amount of [undefined, null, '400000', '400000.00']) {
      const created = await createApproved();
      const settled = expectCase(
        await act(nora, created.id, 'settle', { body: { amount, reference: 'SET-1' } }),
        'SETTLED',
      );
      expect(settled, `${amount}`).toMatchObject({
        settledAmount: '400000.00',
        settlements: [{ amount: '400000.00', reference: 'SET-1', at: CREATED_AT, by: NORA }],
      });
      expect(await read(created.id)).toEqual(settled);
    }
  });

  it('settlements never exceed the amount', async () => {
    const { id } = await createApproved();
    const settle = (amount: string) =>
      act(nora, id, 'settle', { body: { amount, reference: 'SET-1' } });

    const more = await settle('400000.01');
    expectError(more, 422, 'SETTLEMENT_TOO_LARGE');
    expect((more.body as ErrorBody).message).toBe(
      'Only 400,000.00 EUR of this case is left to settle. Please enter that amount or less.',
    );
    expect((await read(id)).status).toBe('APPROVED');

    const part = expectCase(await settle('150000'), 'PARTIALLY_SETTLED');
    for (const amount of ['250000.01', '400000', '999999999999.99']) {
      const refused = await settle(amount);
      expectError(refused, 422, 'SETTLEMENT_TOO_LARGE', amount);
      expect((refused.body as ErrorBody).message).toBe(
        'Only 250,000.00 EUR of this case is left to settle. Please enter that amount or less.',
      );
    }
    expect(await read(id)).toEqual(part);

    expect(expectCase(await settle('250000.00'), 'SETTLED').settledAmount).toBe('400000.00');
  });

  it('the amount of a settlement is read like every amount', async () => {
    const created = await createApproved();
    const reference = 'SET-1';
    const wrong = ['0', '0.00', '-1', '1.001', '1e3', '', ' 1', 5, true, ['1'], '1000000000000'];
    for (const id of [created.id, 'case-9999']) {
      for (const amount of wrong) {
        const response = await act(nora, id, 'settle', { body: { amount, reference } });
        expectError(response, 400, 'VALIDATION_ERROR', JSON.stringify(amount));
        expect((response.body as ErrorBody).message).toContain('"amount"');
      }
      const missing = await act(nora, id, 'settle', { body: { amount: '1' } });
      expectError(missing, 400, 'VALIDATION_ERROR');
      expect((missing.body as ErrorBody).message).toContain('"reference"');
    }
    expect(await read(created.id)).toEqual(created);
  });

  it('a partly settled case can only be settled', async () => {
    const niels = await app.as('user-niels');
    const settlePart = async (id: string) =>
      expectCase(
        await act(nora, id, 'settle', { body: { amount: '1', reference: 'SET-1' } }),
        'PARTIALLY_SETTLED',
      );

    const part = await settlePart((await createApproved()).id);
    for (const [agent, action] of [
      [nora, 'cancel'],
      [noah, 'cancel'],
      [noah, 'approve'],
      [noah, 'reject'],
    ] as const) {
      const refused = await act(agent, part.id, action);
      expectError(refused, 409, 'INVALID_STATE', action);
      expect((refused.body as ErrorBody).message).toMatch(/already partly settled/);
    }
    expectError(await act(niels, part.id, 'cancel'), 403, 'FORBIDDEN');
    expect(await read(part.id)).toEqual(part);

    const own = await settlePart((await createApproved(noah)).id);
    for (const action of ['approve', 'reject'] as const) {
      expectError(await act(noah, own.id, action), 403, 'OWN_CASE', action);
    }
    expectError(await act(noah, own.id, 'cancel'), 409, 'INVALID_STATE');
    expect(await read(own.id)).toEqual(own);
    expectCase(await act(noah, own.id, 'settle'), 'SETTLED');
  });

  it('an approval counts what is left of partly settled cases', async () => {
    const atTidewater = { deskId: 'desk-tidewater' };
    const tidewater = app.db.orm.public.Desk.where({ id: 'desk-tidewater' });
    const large = await createCase(nora, { ...atTidewater, amount: '1000000' });
    expectCase(await act(noah, large.id, 'approve'), 'APPROVED');
    const part = { amount: '400000.50', reference: 'SET-1' };
    expectCase(await act(nora, large.id, 'settle', { body: part }), 'PARTIALLY_SETTLED');
    const { id } = await createCase(nora, { ...atTidewater, amount: '600000' });

    await tidewater.updateFirst({ openLimit: '1199999.49' });
    const refused = await act(noah, id, 'approve');
    expect([refused.status, refused.body]).toMatchObject([
      422,
      { code: 'DESK_INELIGIBLE', details: { reasons: ['OPEN_LIMIT_REACHED'] } },
    ]);
    await tidewater.updateFirst({ openLimit: '1199999.50' });
    expectCase(await act(noah, id, 'approve'), 'APPROVED');
  });

  /** A case of Nora's that needs two approvals and has the one of the agent. */
  async function caseWithOneApproval(agent: Agent, overrides: object = {}): Promise<Case> {
    const created = await createCase(nora, { ...LARGE, ...overrides });
    return expectCase(await act(agent, created.id, 'approve'), 'PENDING');
  }

  const setUser = (id: string, changes: { role?: Role; teamId?: string }) =>
    app.db.orm.public.User.where({ id }).updateFirst(changes);

  it('a case above 1,500,000.00 needs two approvals', async () => {
    const created = await createCase(nora, { amount: '1500000.01' });
    const [first, second] = ['2027-03-10T09:30:00.000Z', '2027-03-10T10:00:00.000Z'] as const;
    const approvals: Approval[] = [
      { by: NADIA, at: first },
      { by: NOAH, at: second },
    ];
    const events = approvals.map((approval) => ({ type: 'APPROVED', ...approval, note: null }));
    expect(created).toMatchObject({ status: 'PENDING', approvalsNeeded: 2, approvals: [] });

    const once = expectCase(await act(nadia, created.id, 'approve', { at: first }), 'PENDING');
    expect(once).toEqual({
      ...created,
      approvals: approvals.slice(0, 1),
      events: [...created.events, events[0]],
    });
    expect(await read(created.id)).toEqual(once);

    expectError(await act(nora, created.id, 'settle'), 409, 'INVALID_STATE');
    expect(await read(created.id)).toEqual(once);

    const twice = expectCase(await act(noah, created.id, 'approve', { at: second }), 'APPROVED');
    expect(twice).toEqual({
      ...created,
      status: 'APPROVED',
      approvals,
      events: [...created.events, ...events],
    });
    expect(await read(created.id)).toEqual(twice);
  });

  it('nobody approves a case twice', async () => {
    const once = await caseWithOneApproval(nadia);

    const warn = vi.spyOn(Logger.prototype, 'warn');
    for (const at of [CREATED_AT, AFTER_CUTOFF]) {
      warn.mockClear();
      const again = await act(nadia, once.id, 'approve', { at });
      expectError(again, 409, 'ALREADY_APPROVED', at);
      expect((again.body as ErrorBody).message).toMatch(/approval of another approver/);
      expect(warn.mock.calls).toEqual([[`user-nadia may not approve ${once.id} again`]]);
    }
    expect(await read(once.id)).toEqual(once);

    const twice = expectCase(await act(noah, once.id, 'approve'), 'APPROVED');
    for (const agent of [nadia, noah]) {
      expectError(await act(agent, once.id, 'approve'), 409, 'INVALID_STATE');
    }
    expect(await read(once.id)).toEqual(twice);
  });

  it('a case waits until its team has enough approvers', async () => {
    const own = await createCase(nadia, LARGE);
    const niels = await app.as('user-niels');

    expectError(await act(nadia, own.id, 'approve'), 403, 'OWN_CASE');
    const waiting = expectCase(await act(noah, own.id, 'approve'), 'PENDING');
    expect(waiting.approvals).toEqual([{ by: NOAH, at: CREATED_AT }]);
    expectError(await act(nadia, own.id, 'approve'), 403, 'OWN_CASE');
    expectError(await act(niels, own.id, 'approve'), 403, 'FORBIDDEN');
    for (const agent of [nadia, noah]) {
      expect((await agent.get(`/api/cases/${own.id}`)).body).toEqual(waiting);
    }

    await setUser('user-niels', { role: 'APPROVER' });
    const approved = expectCase(await act(niels, own.id, 'approve'), 'APPROVED');
    expect(approved.approvals.map(({ by }) => by)).toEqual([NOAH, NIELS]);
  });

  it('both approvals are checked at their own moment', async () => {
    const quarry = app.db.orm.public.Desk.where({ id: 'desk-quarry' });
    const noahNextDay = await app.as('user-noah', NEXT_MORNING);
    const lastDay = await caseWithOneApproval(nadia, { clientId: 'client-02' });
    expectError(await act(noahNextDay, lastDay.id, 'approve'), 422, 'CONSENT_EXPIRED');
    expect(await read(lastDay.id)).toEqual(lastDay);
    expectCase(await act(nora, lastDay.id, 'cancel'), 'CANCELLED');

    const created = await createCase(nora, LARGE);
    for (const [agent, status] of [
      [nadia, 'PENDING'],
      [noah, 'APPROVED'],
    ] as const) {
      const before = await read(created.id);
      expectIneligible(await act(agent, created.id, 'approve', { at: AFTER_CUTOFF }), [
        'PAST_CUTOFF',
      ]);
      await quarry.updateFirst({ openLimit: '1999999.99' });
      expectIneligible(await act(agent, created.id, 'approve'), ['OPEN_LIMIT_REACHED']);
      expect(await read(created.id)).toEqual(before);

      // Exactly the case itself, which therefore does not count twice.
      await quarry.updateFirst({ openLimit: '2000000.00' });
      expectCase(await act(agent, created.id, 'approve'), status);
    }
  });

  it('one rejection ends a case that has an approval', async () => {
    for (const [agent, by, action, status] of [
      [noah, NOAH, 'reject', 'REJECTED'],
      [nadia, NADIA, 'reject', 'REJECTED'],
      [nadia, NADIA, 'cancel', 'CANCELLED'],
      [nora, NORA, 'cancel', 'CANCELLED'],
    ] as const) {
      const once = await caseWithOneApproval(nadia);

      const ended = expectCase(await act(agent, once.id, action), status);

      expect(ended).toEqual({
        ...once,
        status,
        events: [
          ...once.events,
          { type: status, at: CREATED_AT, by, note: VALID_BODY[action].reason },
        ],
      });
      expect(ended.approvals).toEqual([{ by: NADIA, at: CREATED_AT }]);
      for (const further of ACTIONS) {
        expectError(await act(noah, once.id, further), 409, 'INVALID_STATE', further);
      }
      expect(await read(once.id)).toEqual(ended);
    }
  });

  it('an approval stays when its approver changes role', async () => {
    for (const [changes, status, code] of [
      [{ role: 'TRADER' }, 403, 'FORBIDDEN'],
      [{ teamId: 'team-south' }, 404, 'NOT_FOUND'],
    ] as const) {
      const once = await caseWithOneApproval(noah);
      await setUser('user-noah', changes);

      expectError(await act(noah, once.id, 'approve'), status, code);
      expect(await read(once.id)).toEqual(once);
      const twice = expectCase(await act(nadia, once.id, 'approve'), 'APPROVED');
      expect(twice.approvals.map(({ by }) => by)).toEqual([NOAH, NADIA]);

      await setUser('user-noah', { role: 'APPROVER', teamId: 'team-north' });
    }
  });

  it('a rejection keeps its reason', async () => {
    const created = await createCase(nora);
    const reason = '  Too large,\nask for "half" of it 😀 ';

    const rejected = expectCase(
      await act(noah, created.id, 'reject', { body: { reason } }),
      'REJECTED',
    );

    expect(rejected.events).toEqual([
      ...created.events,
      { type: 'REJECTED', at: CREATED_AT, by: NOAH, note: reason },
    ]);
    expect(await read(created.id)).toEqual(rejected);
  });

  it('a cancellation may have a reason', async () => {
    for (const status of ['PENDING', 'APPROVED'] as const) {
      for (const [body, note] of [
        [{ reason: 'No longer needed' }, 'No longer needed'],
        [{ reason: null }, null],
        [{}, null],
        [undefined, null],
      ] as const) {
        const { id, events } = await caseThatIs(status);
        const request = nora.post(`/api/cases/${id}/cancel`);

        const cancelled = expectCase(await (body ? request.send(body) : request), 'CANCELLED');

        expect(cancelled.events).toEqual([
          ...events,
          { type: 'CANCELLED', at: CREATED_AT, by: NORA, note },
        ]);
        expect(await read(id)).toEqual(cancelled);
      }
    }
  });

  it('each state allows only its own actions', async () => {
    const moves = [
      ['PENDING', 'approve', 'APPROVED'],
      ['PENDING', 'reject', 'REJECTED'],
      ['PENDING', 'cancel', 'CANCELLED'],
      ['APPROVED', 'settle', 'SETTLED'],
      ['APPROVED', 'cancel', 'CANCELLED'],
      ['PENDING', 'handover', 'PENDING'],
      ['APPROVED', 'handover', 'APPROVED'],
    ] as const;
    for (const [status, action, next] of moves) {
      expectCase(await act(noah, (await caseThatIs(status)).id, action), next);
    }

    const refused = STATUSES.flatMap((status) =>
      ACTIONS.map((action) => [status, action] as const),
    ).filter(([status, action]) => !moves.some(([from, by]) => from === status && by === action));
    expect(refused).toHaveLength(18);
    for (const [status, action] of refused) {
      const before = await caseThatIs(status);
      const response = await act(noah, before.id, action);
      expectError(response, 409, 'INVALID_STATE', `${status} ${action}`);
      expect((response.body as ErrorBody).message).toContain(status.toLowerCase());
      expect(await read(before.id)).toEqual(before);
    }

    for (const status of ['PENDING', 'REJECTED', 'SETTLED', 'CANCELLED'] as const) {
      const before = await caseThatIs(status);
      const body = { amount: '999999999999.99', reference: 'SET-1' };
      expectError(await act(noah, before.id, 'settle', { body }), 409, 'INVALID_STATE', status);
      expect(await read(before.id)).toEqual(before);
    }
  });

  it('nobody decides on a case they created', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    for (const status of STATUSES) {
      const own = await caseThatIs(status, noah);
      for (const action of ['approve', 'reject'] as const) {
        warn.mockClear();
        expectError(await act(noah, own.id, action), 403, 'OWN_CASE', `${status} ${action}`);
        expect(warn.mock.calls).toEqual([[`user-noah may not ${action} ${own.id}`]]);
      }
      expect(await read(own.id)).toEqual(own);
    }

    expectCase(await act(noah, (await caseThatIs('PENDING', noah)).id, 'cancel'), 'CANCELLED');
    expectCase(await act(noah, (await caseThatIs('APPROVED', noah)).id, 'settle'), 'SETTLED');
  });

  it('a trader cancels only their own cases', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const niels = await app.as('user-niels');
    for (const status of ['PENDING', 'APPROVED'] as const) {
      warn.mockClear();
      const ofNora = await caseThatIs(status);
      expectError(await act(niels, ofNora.id, 'cancel'), 403, 'FORBIDDEN');
      expect(warn.mock.calls).toEqual([[`user-niels may not cancel ${ofNora.id}`]]);
      expect(await read(ofNora.id)).toEqual(ofNora);
      expectCase(await act(nora, ofNora.id, 'cancel'), 'CANCELLED');

      expectCase(await act(noah, (await caseThatIs(status)).id, 'cancel'), 'CANCELLED');
    }
  });

  it('the role is checked first', async () => {
    const before = await createCase(nora);
    const adam = await app.as('user-adam');
    const refused = [
      ...(['approve', 'reject'] as const).map((action) => [nora, action] as const),
      ...ACTIONS.map((action) => [adam, action] as const),
    ];
    for (const [agent, action] of refused) {
      for (const id of [before.id, 'case-9999']) {
        for (const body of [VALID_BODY[action], { reason: 1, reference: '' }]) {
          expectError(await act(agent, id, action, { body }), 403, 'FORBIDDEN', `${id} ${action}`);
        }
      }
    }
    expect(await read(before.id)).toEqual(before);
  });

  it('reasons and references have one to 500 characters', async () => {
    const fields = { reject: 'reason', settle: 'reference', cancel: 'reason' } as const;
    const from = { reject: 'PENDING', settle: 'APPROVED', cancel: 'PENDING' } as const;
    for (const action of ['reject', 'settle', 'cancel'] as const) {
      const field = fields[action];
      const wrong = ['', ' \n ', 'x'.repeat(501), '😀'.repeat(501), 'a\u0000b', 1, ['x'], {}];
      const missing = action === 'cancel' ? [] : [undefined, null];
      for (const value of [...wrong, ...missing]) {
        const response = await act(noah, 'case-9999', action, { body: { [field]: value } });
        const what = `${action} ${JSON.stringify(value)?.slice(0, 20)}`;
        expectError(response, 400, 'VALIDATION_ERROR', what);
        expect((response.body as ErrorBody).message).toContain(`"${field}"`);
      }
      if (action !== 'cancel') {
        const withoutBody = await noah.post(`/api/cases/case-9999/${action}`);
        expectError(withoutBody, 400, 'VALIDATION_ERROR', `${action} without a body`);
      }

      for (const value of ['x', 'x'.repeat(500), '😀'.repeat(500)]) {
        const { id } = await caseThatIs(from[action]);
        const response = await act(noah, id, action, { body: { [field]: value } });
        expect(response.status, `${response.text}`).toBe(200);
        expect((await read(id)).events.at(-1)?.note).toBe(value);
      }
    }
  });

  it('cases of the other team cannot be acted on', async () => {
    const before = await createCase(nora);
    const sofia = await app.as('user-sofia');
    for (const action of ACTIONS) {
      const unknown = await act(sofia, 'case-9999', action);
      expect([unknown.status, unknown.body]).toEqual([
        404,
        { code: 'NOT_FOUND', message: expect.stringContaining('case does not exist') as unknown },
      ]);
      const foreign = await act(sofia, before.id, action);
      expect([foreign.status, foreign.body], `${action}`).toEqual([404, unknown.body]);
    }
    const sami = await app.as('user-sami');
    const notThere = (await sofia.get('/api/cases/case-9999')).body as ErrorBody;
    for (const [agent, itself] of [
      [sofia, 'user-sofia'],
      [sami, 'user-sami'],
    ] as const) {
      for (const userId of ['user-niels', 'user-nora', 'user-silas', itself, 'user-none']) {
        const foreign = await act(agent, before.id, 'handover', { body: { userId } });
        expect([foreign.status, foreign.body], `${itself} ${userId}`).toEqual([404, notThere]);
      }
    }
    expect(await read(before.id)).toEqual(before);

    // An amount that is too large must not give away that there is a case, or what is left of it.
    const approved = await createApproved();
    const { id } = await createApproved();
    const part = { body: { amount: '150000', reference: 'SET-1' } };
    const partly = expectCase(await act(nora, id, 'settle', part), 'PARTIALLY_SETTLED');
    const tooMuch = { body: { amount: '999999999999.99', reference: 'SET-2' } };
    const unknown = await act(sofia, 'case-9999', 'settle', tooMuch);
    expectError(unknown, 404, 'NOT_FOUND');
    for (const c of [approved, partly]) {
      const foreign = await act(sofia, c.id, 'settle', tooMuch);
      expect([foreign.status, foreign.body], `${c.status}`).toEqual([404, unknown.body]);
      expect(await read(c.id)).toEqual(c);
    }
  });

  it('an approval is checked at its own moment', async () => {
    const { Desk } = app.db.orm.public;
    const quarry = Desk.where({ id: 'desk-quarry' });
    const lastDay = await createCase(nora, { clientId: 'client-02' });
    const roomy = await createCase(nora);
    const noahNextDay = await app.as('user-noah', NEXT_MORNING);

    expectError(await act(noahNextDay, lastDay.id, 'approve'), 422, 'CONSENT_EXPIRED');
    expectIneligible(await act(noah, roomy.id, 'approve', { at: AFTER_CUTOFF }), ['PAST_CUTOFF']);
    await quarry.updateFirst({ openLimit: '1199999.99' });
    expectIneligible(await act(noah, roomy.id, 'approve'), ['OPEN_LIMIT_REACHED']);
    expectIneligible(await act(noah, roomy.id, 'approve', { at: AFTER_CUTOFF }), [
      'PAST_CUTOFF',
      'OPEN_LIMIT_REACHED',
    ]);
    expect(await read(lastDay.id)).toEqual(lastDay);
    expect(await read(roomy.id)).toEqual(roomy);

    await quarry.updateFirst({ openLimit: '1200000.00' });
    expectCase(await act(noahNextDay, roomy.id, 'approve'), 'APPROVED');
  });

  it('a case does not stand in its own way', async () => {
    const atTidewater = { deskId: 'desk-tidewater', amount: '1000000' };
    await createCase(nora, atTidewater);
    await createCase(nora, atTidewater);
    const last = await createCase(nora, atTidewater);
    const oneMore = await nora
      .post('/api/cases')
      .send(caseRequest({ ...atTidewater, amount: '50000' }));
    expect(oneMore.body).toMatchObject({ details: { reasons: ['OPEN_LIMIT_REACHED'] } });

    expectCase(await act(noah, last.id, 'approve'), 'APPROVED');
  });

  it('the first failed check answers', async () => {
    const niels = await app.as('user-niels');
    const settled = await caseThatIs('SETTLED');
    const own = await createCase(noah);
    const late = { at: AFTER_CUTOFF };

    const answers = [
      await act(niels, settled.id, 'cancel'),
      await act(noah, settled.id, 'approve', late),
      await act(noah, own.id, 'approve', late),
    ];

    expect(answers.map(({ status, body }) => [status, (body as ErrorBody).code])).toEqual([
      [403, 'FORBIDDEN'],
      [409, 'INVALID_STATE'],
      [403, 'OWN_CASE'],
    ]);

    // Of a handover: body, case, person, whose case, state, owner, approval
    const handOver = (agent: Agent, id: string, userId: string, note?: string) =>
      act(agent, id, 'handover', { body: { userId, note } });
    const ofNora = await caseWithOneApproval(nadia);
    const stranger = 'user-sami';
    expectError(await handOver(niels, 'case-9999', stranger, ' '), 400, 'VALIDATION_ERROR');
    const unknownCase = await handOver(niels, 'case-9999', stranger);
    expectError(unknownCase, 404, 'NOT_FOUND');
    expect((unknownCase.body as ErrorBody).message).toContain('case does not exist');
    const unknownPerson = await handOver(niels, settled.id, stranger);
    expectError(unknownPerson, 404, 'NOT_FOUND');
    expect((unknownPerson.body as ErrorBody).message).toContain('This person');
    expectError(await handOver(niels, settled.id, 'user-nora'), 403, 'FORBIDDEN');
    expectError(await handOver(nora, settled.id, 'user-nora'), 409, 'INVALID_STATE');
    expectError(await handOver(nora, ofNora.id, 'user-nora'), 409, 'ALREADY_OWNER');
    expectError(await handOver(nora, ofNora.id, 'user-nadia'), 422, 'HAS_APPROVED');
  });

  it('a refused look at the other team is logged', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const sofia = await app.as('user-sofia');
    const { id } = await createCase(nora);

    const looksAtCase = (caseId: string) => [
      () => sofia.get(`/api/cases/${caseId}`),
      ...ACTIONS.map((action) => () => act(sofia, caseId, action)),
    ];
    const looksAtClient = (clientId: string) =>
      ['/api/eligibility', '/api/cases'].map(
        (path) => () => sofia.post(path).send(caseRequest({ clientId })),
      );
    const warning = (requested: string) => [
      expect.stringMatching(`user-sofia.*${requested}`) as unknown,
    ];

    for (const [looks, warnings] of [
      [looksAtCase(id), warning(id)],
      [looksAtClient('client-03'), warning('"client-03"')],
      [looksAtCase('case-9999'), []],
      [looksAtCase(`${id}%00`), []],
      [looksAtCase(`${id}%0A`), []],
      [looksAtClient('client-none'), []],
    ] as const) {
      for (const look of looks) {
        warn.mockClear();
        expectError(await look(), 404, 'NOT_FOUND');
        expect(warn.mock.calls.map(([line]) => String(line))).toEqual(warnings);
      }
    }
  });

  it('what people typed never reaches the log', async () => {
    const rejected = await createCase(nora);
    const settled = await createCase(nora, { amount: '500000' });
    const handedOver = await createCase(nora);
    const spies = (['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const).map((level) =>
      vi.spyOn(Logger.prototype, level),
    );

    expectCase(await act(noah, rejected.id, 'reject'), 'REJECTED');
    expectCase(await act(nora, settled.id, 'settle'), 'SETTLED');
    expectCase(await act(nora, handedOver.id, 'handover'), 'PENDING');
    const forged = { userId: `user-none\nuser-noah approved ${handedOver.id}`, note: 'Forged' };
    expectError(await act(noah, handedOver.id, 'handover', { body: forged }), 404, 'NOT_FOUND');

    expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([
      [`user-noah rejected ${rejected.id}`],
      [`user-nora settled ${settled.id}`],
      [`user-nora handed over ${handedOver.id} to user-niels`],
      [`user-noah may not hand over ${handedOver.id} to somebody outside the team`],
    ]);
  });

  it('a person without a team sees no case', async () => {
    const sami = await app.as('user-sami');
    const adam = await app.as('user-adam');
    const south = { clientId: 'client-11', deskId: 'desk-tidewater' };
    const cases = [
      await createCase(nora),
      await createCase(nora, { amount: '500000' }),
      await createCase(sami, south),
      await createCase(sami, { ...south, amount: '500000' }),
    ];
    for (const id of ['user-nora', 'user-noah']) {
      await app.db.orm.public.User.where({ id }).updateFirst({ teamId: null });
    }

    for (const before of cases) {
      const answers = [
        await nora.get(`/api/cases/${before.id}`),
        await act(nora, before.id, 'settle'),
        await act(nora, before.id, 'cancel'),
        await noah.get(`/api/cases/${before.id}`),
      ];
      for (const action of ACTIONS) answers.push(await act(noah, before.id, action));
      const { clientId, deskId } = before;
      for (const agent of [nora, noah]) {
        for (const path of ['/api/eligibility', '/api/cases']) {
          answers.push(await agent.post(path).send(caseRequest({ clientId, deskId })));
        }
      }

      for (const { status, body } of answers) {
        expect([status, body]).toEqual([
          500,
          { code: 'INTERNAL_ERROR', message: expect.any(String) as unknown },
        ]);
      }
      expect((await adam.get(`/api/cases/${before.id}`)).body).toEqual(before);
    }
    expect(await app.db.orm.public.Case.all()).toHaveLength(cases.length);
  });

  it('an approval sees the client as it is now', async () => {
    const adam = await app.as('user-adam');
    async function importClient(jurisdiction: string, consentExpiresOn: string): Promise<void> {
      const response = await adam
        .post('/api/clients/import')
        .set('Content-Type', 'text/csv')
        .send(
          'id,name,jurisdiction,consentExpiresOn,teamId\n' +
            `client-03,Copperfield Assets,${jurisdiction},${consentExpiresOn},team-north\n`,
        );
      expect(response.status, `${response.text}`).toBe(200);
    }
    const before = await createCase(nora);

    await importClient('US', '2028-06-30');
    expectIneligible(await act(noah, before.id, 'approve'), ['JURISDICTION_OUTSIDE_PERIMETER']);
    await importClient('FR', '2027-03-09');
    expectError(await act(noah, before.id, 'approve'), 422, 'CONSENT_EXPIRED');

    expect(await read(before.id)).toEqual(before);
  });

  it('a trader settles a case of a colleague', async () => {
    const created = await createCase(nora, { amount: '500000' });
    expect(created.status).toBe('APPROVED');
    const niels = await app.as('user-niels');

    const part = expectCase(
      await act(niels, created.id, 'settle', { body: { amount: '200000', reference: 'SET-1' } }),
      'PARTIALLY_SETTLED',
    );
    expect(part.settlements).toEqual([
      { amount: '200000.00', reference: 'SET-1', at: CREATED_AT, by: NIELS },
    ]);
    const settled = expectCase(await act(niels, created.id, 'settle'), 'SETTLED');

    expect(settled.events).toEqual([
      ...created.events,
      { type: 'SETTLED', at: CREATED_AT, by: NIELS, note: 'SET-1' },
      { type: 'SETTLED', at: CREATED_AT, by: NIELS, note: 'SET-2027-001' },
    ]);
  });

  it('approving ignores a body', async () => {
    for (const [type, body] of [
      ['application/json', '{"broken'],
      ['text/plain', 'Approved!'],
      ['application/json', '{"reason":""}'],
    ] as const) {
      const { id } = await createCase(nora);
      const response = await noah
        .post(`/api/cases/${id}/approve`)
        .set('Content-Type', type)
        .send(body);
      expect(expectCase(response, 'APPROVED').events.at(-1)).toMatchObject({
        type: 'APPROVED',
        note: null,
      });
    }
  });

  it('an approval keeps the fee and the order of events', async () => {
    const created = await createCase(nora);
    await app.db.orm.public.Desk.where({ id: 'desk-quarry' }).updateFirst({
      feeTiers: [{ upTo: '4000000.00', feePct: '9.99' }],
    });

    const earlier = '2027-03-10T08:30:00.000Z';
    const approved = expectCase(
      await act(noah, created.id, 'approve', { at: earlier }),
      'APPROVED',
    );

    expect(approved).toEqual({
      ...created,
      status: 'APPROVED',
      approvals: [{ by: NOAH, at: earlier }],
      events: [...created.events, { type: 'APPROVED', at: earlier, by: NOAH, note: null }],
    });
    expect(await read(created.id)).toEqual(approved);
  });
});
