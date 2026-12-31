import type { Case, CasePage, CaseSummary } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Agent, createCase, putInStatus } from './support/cases.js';
import { startTestApp, TEST_TIME, type TestApp } from './support/test-app.js';

const PATH = '/api/cases';
const CSV_HEADER =
  'id,createdAt,status,client,side,asset,currency,amount,desk,feePct,feeAmount,createdBy,note,settledAmount';
const APPROVED = { amount: '400000' };
const AT_TIDEWATER = { deskId: 'desk-tidewater' };
const OF_ALDER = { clientId: 'client-01' };
/** A client of South that Quarry Lane takes. */
const OF_KESTREL = { clientId: 'client-11' };

describe('the list of cases (e2e)', () => {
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

  async function list(agent: Agent, query: Record<string, string> = {}): Promise<CasePage> {
    const response = await agent.get(PATH).query(query);
    expect(response.status, `${JSON.stringify(query)}`).toBe(200);
    return response.body as CasePage;
  }

  async function idsOf(agent: Agent, query: Record<string, string> = {}): Promise<string[]> {
    const { items, total } = await list(agent, query);
    expect(total, `${JSON.stringify(query)}`).toBe(items.length);
    return items.map(({ id }) => id);
  }

  /** Adds or renames clients of North, whom Quarry Lane takes. */
  async function importClients(...clients: { id: string; name: string }[]): Promise<void> {
    const lines = clients.map(({ id, name }) => `${id},${name},DE,2028-12-31,team-north`);
    const response = await (
      await app.as('user-adam')
    )
      .post('/api/clients/import')
      .set('Content-Type', 'text/csv')
      .send(['id,name,jurisdiction,consentExpiresOn,teamId', ...lines].join('\n'));
    expect(response.status).toBe(200);
  }

  function expectInvalid(response: Response, query: string): void {
    expect([response.status, response.body], `${query}`).toEqual([
      400,
      { code: 'VALIDATION_ERROR', message: expect.stringMatching(/\w.*\.$/) as unknown },
    ]);
  }

  it('the newest case comes first', async () => {
    const at = async (time: string) =>
      createCase(await app.as('user-nora', `2027-03-10T${time}:00Z`));
    const ten = await at('10:00');
    const nine = await at('09:00');
    const eleven = await at('11:00');
    const tenAgain = await at('10:00');

    const { items } = await list(nora);
    const { events, ...newest } = eleven;
    expect(events).toHaveLength(1);
    expect(items[0]).toEqual(newest satisfies CaseSummary);
    expect(items.map(({ id }) => id)).toEqual([eleven.id, tenAgain.id, ten.id, nine.id]);
  });

  it('the list says who has approved', async () => {
    const approve = async (userId: string, id: string, time: string) => {
      const agent = await app.as(userId, `2027-03-10T${time}:00Z`);
      const response = await agent.post(`${PATH}/${id}/approve`);
      expect(response.status, `${response.text}`).toBe(200);
    };
    const large = { amount: '2000000' };
    const none = await createCase(nora, APPROVED);
    const once = await createCase(nora, large);
    await approve('user-nadia', once.id, '10:00');
    const twice = await createCase(nora, large);
    await approve('user-noah', twice.id, '10:00');
    await approve('user-nadia', twice.id, '09:30'); // dated earlier, but given later

    const { items } = await list(nora);

    const nadia = { id: 'user-nadia', name: 'Nadia Berg' };
    const noah = { id: 'user-noah', name: 'Noah Vance' };
    expect(
      items.map(({ id, status, approvalsNeeded, approvals }) => ({
        id,
        status,
        approvalsNeeded,
        approvals,
      })),
    ).toEqual([
      {
        id: twice.id,
        status: 'APPROVED',
        approvalsNeeded: 2,
        approvals: [
          { by: noah, at: '2027-03-10T10:00:00.000Z' },
          { by: nadia, at: '2027-03-10T09:30:00.000Z' },
        ],
      },
      {
        id: once.id,
        status: 'PENDING',
        approvalsNeeded: 2,
        approvals: [{ by: nadia, at: '2027-03-10T10:00:00.000Z' }],
      },
      { id: none.id, status: 'APPROVED', approvalsNeeded: 0, approvals: [] },
    ]);
    for (const item of items) {
      const { events, ...summary } = (await nora.get(`${PATH}/${item.id}`)).body as Case;
      expect(item).toEqual(summary);
      expect(item.approvals).toEqual(
        events.filter(({ type }) => type === 'APPROVED').map(({ by, at }) => ({ by, at })),
      );
    }
  });

  /** Settles what is given of the case, or the rest. */
  async function settle(id: string, reference: string, amount?: string, time = '09:00') {
    const agent = await app.as('user-nora', `2027-03-10T${time}:00Z`);
    const response = await agent.post(`${PATH}/${id}/settle`).send({ amount, reference });
    expect(response.status, `${response.text}`).toBe(200);
  }

  it('the list says what is settled', async () => {
    const none = await createCase(nora, APPROVED);
    const once = await createCase(nora, APPROVED);
    await settle(once.id, 'SET-1');
    const twice = await createCase(nora, APPROVED);
    await settle(twice.id, 'SET-2', '100000.5', '10:00');
    await settle(twice.id, 'SET-3', '200000', '09:30'); // dated earlier, but made later

    const { items } = await list(nora);

    const by = { id: 'user-nora', name: 'Nora Lind' };
    expect(
      items.map(({ id, status, settledAmount, settlements }) => ({
        id,
        status,
        settledAmount,
        settlements,
      })),
    ).toEqual([
      {
        id: twice.id,
        status: 'PARTIALLY_SETTLED',
        settledAmount: '300000.50',
        settlements: [
          { amount: '100000.50', reference: 'SET-2', at: '2027-03-10T10:00:00.000Z', by },
          { amount: '200000.00', reference: 'SET-3', at: '2027-03-10T09:30:00.000Z', by },
        ],
      },
      {
        id: once.id,
        status: 'SETTLED',
        settledAmount: '400000.00',
        settlements: [
          { amount: '400000.00', reference: 'SET-1', at: '2027-03-10T09:00:00.000Z', by },
        ],
      },
      { id: none.id, status: 'APPROVED', settledAmount: '0.00', settlements: [] },
    ]);
    for (const item of items) {
      const { events, ...summary } = (await nora.get(`${PATH}/${item.id}`)).body as Case;
      expect(events.length).toBeGreaterThan(0);
      expect(item).toEqual(summary);
    }
  });

  it('the partly settled cases can be listed and exported', async () => {
    const parts: string[] = [];
    for (const amount of ['0.01', '399999.99']) {
      const { id } = await createCase(nora, APPROVED);
      await settle(id, 'SET-1', amount);
      parts.unshift(id);
    }
    for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'] as const) {
      await putInStatus(app, await createCase(nora, APPROVED), status);
    }
    const sumsOf = async (query: object) => {
      const file = await nora.get(`${PATH}/export`).query(query);
      expect(file.status, `${file.text}`).toBe(200);
      const [header, ...lines] = file.text.trimEnd().split('\n');
      expect(header).toBe(CSV_HEADER);
      expect(header).toMatch(/,note,settledAmount$/);
      return lines.map((line) => {
        const fields = line.split(',');
        return [fields[0], fields[2], fields.at(-1)];
      });
    };

    const partly = { status: 'PARTIALLY_SETTLED' };
    expect(await idsOf(nora, partly)).toEqual(parts);
    expect(await sumsOf(partly)).toEqual([
      [parts[0], 'PARTIALLY_SETTLED', '399999.99'],
      [parts[1], 'PARTIALLY_SETTLED', '0.01'],
    ]);
    expect((await sumsOf({})).map(([, ...rest]) => rest)).toEqual([
      ['CANCELLED', '0.00'],
      ['SETTLED', '400000.00'],
      ['REJECTED', '0.00'],
      ['APPROVED', '0.00'],
      ['PENDING', '0.00'],
      ['PARTIALLY_SETTLED', '399999.99'],
      ['PARTIALLY_SETTLED', '0.01'],
    ]);
  });

  it('a page after the last one is empty', async () => {
    const created: string[] = [];
    for (let count = 0; count < 25; count += 1) created.unshift((await createCase(nora)).id);

    for (const [page, expected] of [
      [1, created.slice(0, 20)],
      [2, created.slice(20)],
      [9, []],
      [Number.MAX_SAFE_INTEGER, []],
    ] as const) {
      const { items, ...rest } = await list(nora, { page: String(page) });
      expect(rest).toEqual({ total: 25, page, pageSize: 20 });
      expect(
        items.map(({ id }) => id),
        `page ${page}`,
      ).toEqual(expected);
    }

    const third = await list(nora, { page: '3', pageSize: '7' });
    expect(third).toMatchObject({ total: 25, page: 3, pageSize: 7 });
    expect(third.items.map(({ id }) => id)).toEqual(created.slice(14, 21));
  });

  it('filters narrow together', async () => {
    const wanted = await createCase(nora, { ...OF_ALDER, ...AT_TIDEWATER });
    const approved = await createCase(nora, { ...OF_ALDER, ...AT_TIDEWATER, ...APPROVED });
    const atQuarry = await createCase(nora, OF_ALDER);
    const ofCopperfield = await createCase(nora, AT_TIDEWATER);

    expect(await idsOf(nora, { status: 'PENDING', deskId: 'desk-tidewater', q: 'alder' })).toEqual([
      wanted.id,
    ]);
    expect(await idsOf(nora, { status: 'APPROVED' })).toEqual([approved.id]);
    expect(await idsOf(nora, { deskId: 'desk-quarry' })).toEqual([atQuarry.id]);
    expect(await idsOf(nora, { q: 'copper' })).toEqual([ofCopperfield.id]);
    expect(await list(nora, { deskId: 'desk-tidewater', pageSize: '2' })).toMatchObject({
      total: 3,
      items: [{ id: ofCopperfield.id }, { id: approved.id }],
    });
  });

  it('the search looks into number and client', async () => {
    const alder = await createCase(nora, OF_ALDER);
    const copperfield = await createCase(nora);

    for (const q of [copperfield.id, copperfield.id.toUpperCase(), copperfield.id.slice(4)]) {
      expect(await idsOf(nora, { q }), `${q}`).toEqual([copperfield.id]);
    }
    for (const q of ['Alder Quay Group', 'aLDER', 'quay g', 'GROUP']) {
      expect(await idsOf(nora, { q }), `${q}`).toEqual([alder.id]);
    }

    await importClients({ id: 'client-01', name: 'Marlow Reed' });
    expect(await idsOf(nora, { q: 'marlow' })).toEqual([alder.id]);
    expect(await idsOf(nora, { q: 'alder' })).toEqual([]);
  });

  it('wildcards are ordinary characters', async () => {
    await importClients(
      { id: 'client-31', name: String.raw`50%_Off\ Co` },
      { id: 'client-32', name: '50 percent' },
    );
    const special = await createCase(nora, { clientId: 'client-31' });
    const plain = await createCase(nora, { clientId: 'client-32' });

    for (const q of ['%', '_', '\\', '50%_', String.raw`f\ c`]) {
      expect(await idsOf(nora, { q }), `${q}`).toEqual([special.id]);
    }
    expect(await idsOf(nora, { q: '50' })).toEqual([plain.id, special.id]);
  });

  it('letter case does not matter beyond ASCII', async () => {
    await importClients({ id: 'client-33', name: 'Österberg Ñandú' });
    const { id } = await createCase(nora, { clientId: 'client-33' });

    for (const q of ['öSTERBERG', 'ñANDÚ']) {
      expect(await idsOf(nora, { q }), `${q}`).toEqual([id]);
    }
  });

  it('a text longer than any name finds nothing', async () => {
    const longestName = '𝔸'.repeat(200);
    await importClients({ id: 'client-34', name: longestName });
    const { id } = await createCase(nora, { clientId: 'client-34' });
    expect(await idsOf(nora, { q: longestName })).toEqual([id]);
    expect((await nora.get(`${PATH}/export`).query({ q: longestName })).text).toContain(id);

    const q = `${longestName}𝔸`;
    await app.db.transaction(async (tx) => {
      // Whoever reads the cases now waits for this lock, and the request runs into its time limit
      await tx.execute(
        tx.raw.sql`LOCK TABLE "case" IN ACCESS EXCLUSIVE MODE`.affectedCount().build(),
      );
      const page = await nora.get(PATH).query({ q, page: '2' }).timeout(5000);
      expect([page.status, page.body]).toEqual([
        200,
        { items: [], total: 0, page: 2, pageSize: 20 },
      ]);
      const file = await nora.get(`${PATH}/export`).query({ q }).timeout(5000);
      expect([file.status, file.text]).toEqual([200, `${CSV_HEADER}\n`]);
    });
  });

  it('a query that is not valid is refused', async () => {
    const { id } = await createCase(nora);

    for (const query of [
      'status=OPEN',
      'status=pending',
      'page=0',
      'page=1.5',
      'page=abc',
      'page=9007199254740992',
      'pageSize=0',
      'pageSize=101',
      'status=PENDING&status=SETTLED',
      'q=%00',
      'deskId=%00',
    ]) {
      expectInvalid(await nora.get(`${PATH}?${query}`), query);
    }
    for (const query of ['status=&deskId=&q=&page=&pageSize=', 'sort=id&sort=name']) {
      const response = await nora.get(`${PATH}?${query}`);
      expect(response.status, `${query}`).toBe(200);
      expect(response.body).toMatchObject({ items: [{ id }], total: 1, page: 1, pageSize: 20 });
    }
  });

  it('nothing found is an empty list and a file with a header', async () => {
    await createCase(nora);

    for (const query of [{ status: 'SETTLED' }, { deskId: 'desk-nowhere' }, { q: 'nobody' }]) {
      expect(await list(nora, query)).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
      const file = await nora.get(`${PATH}/export`).query(query);
      expect([file.status, file.text]).toEqual([200, `${CSV_HEADER}\n`]);
    }
  });

  it('each team sees its own cases', async () => {
    const ofNorth = await createCase(nora);
    const sami = await app.as('user-sami');
    const ofSouth = await createCase(sami, OF_KESTREL);
    const adam = await app.as('user-adam');

    expect(await idsOf(nora)).toEqual([ofNorth.id]);
    expect(await idsOf(sami)).toEqual([ofSouth.id]);
    expect(await idsOf(adam)).toEqual([ofSouth.id, ofNorth.id]);

    for (const q of ['kestrel', ofSouth.id]) {
      expect(await idsOf(nora, { q }), `${q}`).toEqual([]);
      expect(await idsOf(adam, { q }), `${q}`).toEqual([ofSouth.id]);
    }
    expect(await idsOf(sami, { q: 'copperfield' })).toEqual([]);
  });

  it('a person without a team sees no cases', async () => {
    const { id } = await createCase(nora);
    await app.db.orm.public.User.where({ id: 'user-nora' }).updateFirst({ teamId: null });

    for (const path of [PATH, `${PATH}/export`]) {
      const response = await nora.get(path);
      expect(response.status, `${path}`).toBe(500);
      expect(response.text).not.toContain(id);
    }
  });

  it('the list needs a session', async () => {
    for (const path of [PATH, `${PATH}/export`]) {
      const response = await app.http().get(`${path}?status=OPEN`).set('X-As-Of', TEST_TIME);
      expect(response.status, `${path}`).toBe(401);
      expect(response.body).toMatchObject({ code: 'NOT_SIGNED_IN' });
    }
    expectInvalid(await nora.get(`${PATH}?status=OPEN`), 'signed in');
  });
});
