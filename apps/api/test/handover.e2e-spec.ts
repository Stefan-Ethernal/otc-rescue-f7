import { Logger } from '@nestjs/common';
import type {
  Case,
  CasePage,
  CreateCaseRequest,
  ErrorBody,
  ErrorCode,
  HandoverRequest,
} from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaseAction } from '../src/domain/case-life.js';
import { type Agent, createCase, putInStatus } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const AT = '2027-03-10T09:00:00.000Z';
/** Needs no approval. */
const SMALL = { amount: '400000' };
/** Needs two approvals. */
const LARGE = { amount: '2000000' };

const NORA = { id: 'user-nora', name: 'Nora Lind' };
const NIELS = { id: 'user-niels', name: 'Niels Aro' };
const NADIA = { id: 'user-nadia', name: 'Nadia Berg' };
const NOAH = { id: 'user-noah', name: 'Noah Vance' };

describe('handing a case over (e2e)', () => {
  let app: TestApp;
  /** Traders of North. */
  let nora: Agent;
  let niels: Agent;
  /** Approvers of North. */
  let nadia: Agent;
  let noah: Agent;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(async () => {
    await app.reset();
    nora = await app.as('user-nora');
    niels = await app.as('user-niels');
    nadia = await app.as('user-nadia');
    noah = await app.as('user-noah');
  });
  afterAll(() => app?.close());

  function act(agent: Agent, id: string, action: CaseAction, body: object = {}): Promise<Response> {
    return Promise.resolve(agent.post(`/api/cases/${id}/${action}`).send(body));
  }

  const handOver = (agent: Agent, id: string, { id: userId }: { id: string }, note?: string) =>
    act(agent, id, 'handover', {
      userId,
      ...(note !== undefined && { note }),
    } satisfies HandoverRequest);

  function expectCase(response: Response, expected: Partial<Case> = {}): Case {
    expect([response.status, response.body], `${response.text}`).toMatchObject([200, expected]);
    return response.body as Case;
  }

  function expectError(response: Response, status: number, code: ErrorCode, what = ''): string {
    expect([response.status, response.body], `${what}`).toEqual([
      status,
      { code, message: expect.stringMatching(/\w.*\.$/) as unknown },
    ]);
    return (response.body as ErrorBody).message;
  }

  async function read(id: string): Promise<Case> {
    return expectCase(await nora.get(`/api/cases/${id}`));
  }

  async function readInList(id: string): Promise<object | undefined> {
    const { items } = (await nora.get('/api/cases')).body as CasePage;
    return items.find((item) => item.id === id);
  }

  async function mineOf(agent: Agent): Promise<string[]> {
    const response = await agent.get('/api/cases?mine=true');
    expect(response.status, `${response.text}`).toBe(200);
    return (response.body as CasePage).items.map(({ id }) => id);
  }

  async function partlySettled(agent: Agent, overrides: Partial<CreateCaseRequest> = {}) {
    const { id } = await createCase(agent, { ...SMALL, ...overrides });
    const part = { amount: '150000', reference: 'SET-1' };
    return expectCase(await act(agent, id, 'settle', part), { status: 'PARTIALLY_SETTLED' });
  }

  async function approvedByNadia(overrides: Partial<CreateCaseRequest> = {}): Promise<Case> {
    const { id } = await createCase(nora, overrides);
    return expectCase(await act(nadia, id, 'approve'));
  }

  it('the owner hands a case over', async () => {
    const approved = await approvedByNadia();
    const settledInPart = await approvedByNadia();
    const partly = expectCase(
      await act(nora, settledInPart.id, 'settle', { amount: '1', reference: 'SET-1' }),
      { status: 'PARTIALLY_SETTLED' },
    );
    for (const before of [
      await createCase(nora),
      await approvedByNadia(LARGE),
      approved,
      partly,
      await partlySettled(nora),
    ]) {
      expect(before).toMatchObject({ owner: NORA, previousOwners: [] });
      const note = '  On holiday\nuntil <b>Monday</b> 😀 ';

      const after = expectCase(await handOver(nora, before.id, NIELS, note));

      // Everything else stays, the status, the approvals and the settlements too
      expect(after).toEqual({
        ...before,
        owner: NIELS,
        previousOwners: [NORA],
        events: [...before.events, { type: 'HANDED_OVER', at: AT, by: NORA, note }],
      });
      expect(await read(before.id)).toEqual(after);
      const { events, ...summary } = after;
      expect(events).toHaveLength(before.events.length + 1);
      expect(await readInList(before.id)).toEqual(summary);
    }

    for (const body of [{ userId: NIELS.id }, { userId: NIELS.id, note: null }]) {
      const { id } = await createCase(nora);
      const { events } = expectCase(await act(nora, id, 'handover', body), { owner: NIELS });
      expect(events.at(-1)).toEqual({ type: 'HANDED_OVER', at: AT, by: NORA, note: null });
    }
  });

  it('an approver hands over any case of the team', async () => {
    const { id } = await createCase(nora);
    expectCase(await handOver(nadia, id, NIELS), { owner: NIELS, previousOwners: [NORA] });

    const taken = await createCase(nora);
    const after = expectCase(await handOver(nadia, taken.id, NADIA), {
      owner: NADIA,
      previousOwners: [NORA],
    });
    expect(after.events.at(-1)).toMatchObject({ type: 'HANDED_OVER', by: NADIA });
  });

  it('a trader hands over only what they own', async () => {
    const adam = await app.as('user-adam');
    const before = await createCase(nora);
    for (const receiver of [NIELS, NADIA, NORA]) {
      expect(expectError(await handOver(niels, before.id, receiver), 403, 'FORBIDDEN')).toBe(
        'Only Nora Lind, who owns this case, or an approver can hand it over. Please ask one of them.',
      );
      expectError(await handOver(adam, before.id, receiver), 403, 'FORBIDDEN');
    }
    expect(await read(before.id)).toEqual(before);

    const after = expectCase(await handOver(nora, before.id, NIELS));
    for (const receiver of [NORA, NIELS, NOAH]) {
      expect(expectError(await handOver(nora, before.id, receiver), 403, 'FORBIDDEN')).toContain(
        'Niels Aro',
      );
    }
    expect(await read(before.id)).toEqual(after);
  });

  it('only people of the team receive a case', async () => {
    await app.db.orm.public.User.where({ id: NOAH.id }).updateFirst({ teamId: null });
    const before = await createCase(nora);
    const message =
      'This person is not a trader or an approver of your team. Please choose somebody else.';
    for (const id of ['user-none', 'user-sami', 'user-sofia', 'user-adam', NOAH.id, 'USER-NIELS']) {
      for (const agent of [nora, nadia]) {
        const response = await handOver(agent, before.id, { id });
        expect(expectError(response, 404, 'NOT_FOUND', id)).toBe(message);
      }
    }
    // An administrator receives nothing, even with a team by mistake.
    await app.db.orm.public.User.where({ id: 'user-adam' }).updateFirst({ teamId: 'team-north' });
    expectError(await handOver(nora, before.id, { id: 'user-adam' }), 404, 'NOT_FOUND');
    expect(await read(before.id)).toEqual(before);
  });

  it('who cannot become the owner', async () => {
    const { id } = await createCase(nora);
    expect(expectError(await handOver(nora, id, NORA), 409, 'ALREADY_OWNER')).toBe(
      'You own this case already. Please choose somebody else.',
    );
    expect(expectError(await handOver(nadia, id, NORA), 409, 'ALREADY_OWNER')).toBe(
      'Nora Lind owns this case already. Please choose somebody else.',
    );

    const approved = await approvedByNadia();
    const partly = await approvedByNadia();
    const warn = vi.spyOn(Logger.prototype, 'warn');
    await act(nora, partly.id, 'settle', { amount: '1', reference: 'SET-1' });
    for (const c of [await approvedByNadia(LARGE), approved, partly]) {
      const before = await read(c.id);
      for (const [agent, who, userId] of [
        [nora, 'Nadia Berg has', NORA.id],
        [nadia, 'You have', NADIA.id],
      ] as const) {
        warn.mockClear();
        expect(expectError(await handOver(agent, c.id, NADIA), 422, 'HAS_APPROVED')).toBe(
          `${who} approved this case and so cannot become its owner. Please choose somebody else.`,
        );
        expect(warn.mock.calls).toEqual([
          [`${userId} may not hand over ${c.id} to user-nadia, who has approved it`],
        ]);
      }
      expect(await read(c.id)).toEqual(before);
      expectCase(await handOver(nora, c.id, NOAH), { owner: NOAH });
      // Whoever approved it can never own it, whoever owns it meanwhile.
      expectError(await handOver(noah, c.id, NADIA), 422, 'HAS_APPROVED');
    }
  });

  it('a finished case stays where it is', async () => {
    for (const status of ['SETTLED', 'REJECTED', 'CANCELLED'] as const) {
      const { id } = await approvedByNadia(LARGE);
      await putInStatus(app, await read(id), status);
      const before = await read(id);
      for (const receiver of [NIELS, NORA, NADIA]) {
        for (const agent of [nora, noah]) {
          const response = await handOver(agent, id, receiver);
          expect(expectError(response, 409, 'INVALID_STATE', status)).toBe(
            `This case is already ${status.toLowerCase()}, so it cannot be handed over. Its history shows what happened.`,
          );
        }
      }
      expect(await read(id)).toEqual(before);
    }
  });

  it('the new owner may what the creator may', async () => {
    for (const overrides of [{}, SMALL]) {
      const { id } = await createCase(nora, overrides);
      const handedOver = expectCase(await handOver(nora, id, NIELS));
      expect(expectError(await act(nora, id, 'cancel'), 403, 'FORBIDDEN')).toBe(
        'Only Niels Aro, who owns this case, or an approver can cancel it. Please ask one of them.',
      );
      expect(await read(id)).toEqual(handedOver);
      expectCase(await act(niels, id, 'cancel'), { status: 'CANCELLED' });
    }

    // Settling never came from having created the case.
    for (const agent of [nora, niels, nadia]) {
      const { id } = await createCase(nora, SMALL);
      expectCase(await handOver(nora, id, NIELS));
      expectCase(await act(agent, id, 'settle', { reference: 'SET-1' }), { status: 'SETTLED' });
    }

    // An approver keeps what the role gives.
    const { id } = await createCase(nadia);
    expectCase(await handOver(nadia, id, NIELS));
    expectCase(await act(nadia, id, 'cancel'), { status: 'CANCELLED', owner: NIELS });
  });

  it('nobody decides on a case they have ever owned', async () => {
    const created = await createCase(nadia);
    expectCase(await handOver(nadia, created.id, NORA));
    const between = await createCase(nora);
    expectCase(await handOver(nora, between.id, NADIA));
    expectCase(await handOver(nadia, between.id, NIELS), { previousOwners: [NORA, NADIA] });
    const taken = await createCase(nora);
    expectCase(await handOver(nadia, taken.id, NADIA));

    for (const { id } of [created, between, taken]) {
      const before = await read(id);
      for (const [action, word] of [
        ['approve', 'approved'],
        ['reject', 'rejected'],
      ] as const) {
        const refused = await act(nadia, id, action, { reason: 'Too large' });
        expect(expectError(refused, 403, 'OWN_CASE', `${id} ${action}`)).toBe(
          `You own this case or have owned it before. It can only be ${word} by an approver who has never owned it.`,
        );
      }
      expect(await read(id)).toEqual(before);
      expectCase(await act(noah, id, 'approve'), { status: 'APPROVED' });
      expectError(await act(nadia, id, 'reject', { reason: 'Too large' }), 403, 'OWN_CASE');
    }
  });

  it('a case can come back to a former owner', async () => {
    const { id } = await createCase(nora);
    expectCase(await handOver(nora, id, NIELS));
    const back = expectCase(await handOver(niels, id, NORA), {
      owner: NORA,
      previousOwners: [NORA, NIELS],
    });
    expect(await read(id)).toEqual(back);
    expect(await readInList(id)).toMatchObject({ owner: NORA, previousOwners: [NORA, NIELS] });
    expect(await mineOf(nora)).toEqual([id]);
    expect(await mineOf(niels)).toEqual([]);

    expectError(await act(niels, id, 'cancel'), 403, 'FORBIDDEN');
    expectError(await handOver(niels, id, NOAH), 403, 'FORBIDDEN');
    expectCase(await handOver(nora, id, NIELS), { previousOwners: [NORA, NIELS, NORA] });
    expectCase(await handOver(niels, id, NORA));
    expectCase(await act(nora, id, 'cancel'), { status: 'CANCELLED' });
  });

  it('an approval from before a handover still counts', async () => {
    const byNadia = { by: NADIA, at: AT };
    const toTrader = await approvedByNadia(LARGE);
    expectCase(await handOver(nora, toTrader.id, NIELS), {
      status: 'PENDING',
      approvals: [byNadia],
    });
    expectCase(await act(noah, toTrader.id, 'approve'), {
      status: 'APPROVED',
      approvals: [byNadia, { by: NOAH, at: AT }],
    });

    const toApprover = await approvedByNadia(LARGE);
    const waiting = expectCase(await handOver(nora, toApprover.id, NOAH), {
      status: 'PENDING',
      approvals: [byNadia],
    });
    expectError(await act(noah, toApprover.id, 'approve'), 403, 'OWN_CASE');
    expect(await read(toApprover.id)).toEqual(waiting);
  });

  it('a handover does not check the trade', async () => {
    // The consent of this client ends on the day of the case, and the desk closes at 17:00 in Berlin.
    const { id } = await createCase(nora, { clientId: 'client-02' });
    await app.db.orm.public.Desk.where({ id: 'desk-quarry' }).updateFirst({ openLimit: '0.00' });

    const late = '2027-03-11T16:30:00.000Z';
    const noraLate = await app.as('user-nora', late);
    const after = expectCase(await handOver(noraLate, id, NIELS), { owner: NIELS });

    expect(after.events.at(-1)).toMatchObject({ at: late });
    const noahLate = await app.as('user-noah', late);
    expectError(await act(noahLate, id, 'approve'), 422, 'CONSENT_EXPIRED');
    const closed = await act(noah, id, 'approve');
    expect([closed.status, closed.body]).toMatchObject([
      422,
      { code: 'DESK_INELIGIBLE', details: { reasons: ['OPEN_LIMIT_REACHED'] } },
    ]);
    expect(await read(id)).toEqual(after);
  });

  it('a handover is checked before it is looked up', async () => {
    const before = await createCase(nora);
    const userId = NIELS.id;
    for (const id of [before.id, 'case-9999']) {
      for (const [field, body] of [
        ['userId', {}],
        ['userId', { userId: null }],
        ['userId', { userId: 5 }],
        ['userId', { userId: '' }],
        ['userId', { userId: 'user-niels\u0000' }],
        ['userId', { userId: 'x'.repeat(101) }],
        ['note', { userId, note: '' }],
        ['note', { userId, note: ' \n ' }],
        ['note', { userId, note: 'x'.repeat(501) }],
        ['note', { userId, note: '😀'.repeat(501) }],
        ['note', { userId, note: 'a\u0000b' }],
        ['note', { userId, note: 5 }],
      ] as const) {
        const response = await act(nora, id, 'handover', body);
        const what = JSON.stringify(body).slice(0, 40);
        expect(expectError(response, 400, 'VALIDATION_ERROR', what)).toContain(`"${field}"`);
      }
      expectError(await nora.post(`/api/cases/${id}/handover`), 400, 'VALIDATION_ERROR');
    }
    expectError(await handOver(nora, 'case-9999', NIELS), 404, 'NOT_FOUND');
    expect(await read(before.id)).toEqual(before);

    const note = '😀'.repeat(500);
    const { events } = expectCase(await handOver(nora, before.id, NIELS, note));
    expect(events.at(-1)?.note).toBe(note);
  });
});
