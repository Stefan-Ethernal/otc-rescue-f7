import type { Case, CasePage, CaseSummary } from '@otc/contract';
import { escapeIdentifier } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCsv } from '../src/domain/csv.js';
import { createCase } from './support/cases.js';
import { restoreStage1 } from './support/stage-1.js';
import { restoreStage2 } from './support/stage-2.js';
import { startTestApp, type TestApp } from './support/test-app.js';
import {
  createEmptyDatabase,
  runScript,
  type TestDatabase,
  withClient,
} from './support/test-database.js';

/** The columns of every table, as `schema.table`. */
type Columns = ReadonlyMap<string, readonly string[]>;

interface Failure {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function rowsOf<T extends object>(url: string, query: string): Promise<T[]> {
  return withClient(url, async (client) => (await client.query<T>(query)).rows);
}

async function columnsOf(url: string, schemas: readonly string[]): Promise<Columns> {
  const columns = new Map<string, string[]>();
  for (const { table, column } of await rowsOf<{ table: string; column: string }>(
    url,
    `SELECT table_schema || '.' || table_name AS table, column_name AS column
     FROM information_schema.columns
     WHERE table_schema IN (${schemas.map((schema) => `'${schema}'`).join()})
     ORDER BY 1, ordinal_position`,
  )) {
    columns.set(table, [...(columns.get(table) ?? []), column]);
  }
  return columns;
}

/** Every row as text, with these columns only. */
async function contentsOf(url: string, columns: Columns): Promise<Record<string, string[]>> {
  const contents: Record<string, string[]> = {};
  for (const [table, names] of columns) {
    const from = table.split('.').map(escapeIdentifier).join('.');
    const rows = await rowsOf<{ row: string }>(
      url,
      `SELECT ROW(${names.map(escapeIdentifier).join()})::text AS row FROM ${from} ORDER BY 1`,
    );
    contents[table] = rows.map(({ row }) => row);
  }
  return contents;
}

/** Where every counter stands. */
function countersOf(url: string): Promise<object[]> {
  return rowsOf(
    url,
    `SELECT schemaname, sequencename, last_value FROM pg_sequences ORDER BY schemaname, sequencename`,
  );
}

/** All that a migration can change: rows, counters, columns, constraints and indexes. */
async function everythingIn(url: string): Promise<object> {
  const schemas = "('public', 'prisma')";
  return {
    contents: await contentsOf(url, await columnsOf(url, ['public', 'prisma'])),
    counters: await countersOf(url),
    columns: await rowsOf(
      url,
      `SELECT table_schema, table_name, column_name, data_type, numeric_precision, numeric_scale,
              is_nullable, column_default
       FROM information_schema.columns WHERE table_schema IN ${schemas} ORDER BY 1, 2, 3`,
    ),
    constraints: await rowsOf(
      url,
      `SELECT conrelid::regclass::text AS table, conname, convalidated,
              pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
       WHERE connamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN ${schemas})
       ORDER BY 1, 2`,
    ),
    indexes: await rowsOf(
      url,
      `SELECT indexdef FROM pg_indexes WHERE schemaname IN ${schemas} ORDER BY 1`,
    ),
  };
}

interface EventRow {
  readonly caseId: string;
  readonly type: string;
  readonly at: Date;
  readonly byId: string;
  readonly by: string;
  readonly note: string | null;
}

/** Every event with its case and person, in the columns that stage 1 has too. */
function eventsOf(url: string): Promise<EventRow[]> {
  return rowsOf<EventRow>(
    url,
    `SELECT c.id AS "caseId", e.type, e.at, e."byId", u.name AS by, e.note
     FROM case_event e JOIN "case" c ON c.seq = e."caseSeq" JOIN "user" u ON u.id = e."byId"
     ORDER BY e.seq`,
  );
}

interface SettlementRow extends EventRow {
  readonly settled: string;
}

/** The settlements of every case, with the amount of the case. */
async function settledCasesOf(url: string): Promise<SettlementRow[]> {
  const amounts = new Map(
    (await rowsOf<{ id: string; amount: string }>(url, `SELECT id, amount FROM "case"`)).map(
      ({ id, amount }) => [id, amount],
    ),
  );
  return (await eventsOf(url))
    .filter(({ type }) => type === 'SETTLED')
    .map((event) => ({ ...event, settled: amounts.get(event.caseId)! }));
}

/**
 * What stage 1 answered for its cases, newest first, made from its rows alone, with the approvals and
 * the settlements that every case shows since, and with its creator as the owner.
 */
function answersOfStage1(url: string): Promise<Case[]> {
  return answersOf(
    url,
    `CASE WHEN c.status = 'SETTLED' THEN c.amount ELSE 0.00 END`,
    `CASE WHEN e.type = 'SETTLED' THEN c.amount END`,
  );
}

/** What stage 2 answered for its cases, newest first, made from its rows alone. */
function answersOfStage2(url: string): Promise<Case[]> {
  return answersOf(url, 'c."settledAmount"', 'e.amount');
}

/** The answers, where these expressions give what is settled of a case `c` and by an event `e`. */
async function answersOf(
  url: string,
  settledAmount: string,
  settledByEvent: string,
): Promise<Case[]> {
  const cases = await rowsOf<
    Omit<
      CaseSummary,
      'createdAt' | 'createdBy' | 'owner' | 'previousOwners' | 'approvals' | 'settlements'
    > & {
      createdAt: Date;
      createdById: string;
      createdByName: string;
    }
  >(
    url,
    `SELECT c.id, c.status, c."teamId", c."clientId", l.name AS "clientName", c.side, c.asset,
            c.currency, c.amount, c."deskId", d.name AS "deskName", c."feePct", c."feeAmount",
            c."createdAt", c."createdById", u.name AS "createdByName",
            CASE WHEN c.amount > 1500000 THEN 2 WHEN c.amount > 500000 THEN 1 ELSE 0 END
              AS "approvalsNeeded",
            ${settledAmount} AS "settledAmount"
     FROM "case" c JOIN client l ON l.id = c."clientId" JOIN desk d ON d.id = c."deskId"
          JOIN "user" u ON u.id = c."createdById"
     ORDER BY c."createdAt" DESC, c.seq DESC`,
  );
  const amounts = await rowsOf<{ amount: string | null }>(
    url,
    `SELECT ${settledByEvent} AS amount
     FROM case_event e JOIN "case" c ON c.seq = e."caseSeq" ORDER BY e.seq`,
  );
  const events = (await eventsOf(url)).map((event, index) => ({ ...event, ...amounts[index]! }));
  return cases.map(({ createdAt, createdById, createdByName, ...summary }) => ({
    ...summary,
    createdAt: createdAt.toISOString(),
    createdBy: { id: createdById, name: createdByName },
    owner: { id: createdById, name: createdByName },
    previousOwners: [],
    approvals: events
      .filter(({ caseId, type }) => caseId === summary.id && type === 'APPROVED')
      .map(({ at, byId, by }) => ({ by: { id: byId, name: by }, at: at.toISOString() })),
    settlements: events
      .filter(({ caseId, type }) => caseId === summary.id && type === 'SETTLED')
      .map(({ at, byId, by, note, amount }) => ({
        amount: amount!,
        reference: note!,
        at: at.toISOString(),
        by: { id: byId, name: by },
      })),
    events: events
      .filter(({ caseId }) => caseId === summary.id)
      .map(({ type, at, byId, by, note }) => ({
        type: type as Case['events'][number]['type'],
        at: at.toISOString(),
        by: { id: byId, name: by },
        note,
      })),
  }));
}

function withoutEvents(c: Case): CaseSummary {
  const { events, ...summary } = c;
  expect(events.length, `${c.id} has no history`).toBeGreaterThan(0);
  return summary;
}

/** The migration to parts has run. Without this, "nothing has changed" would hold without it too. */
async function expectNewColumns(url: string): Promise<void> {
  const columns = await columnsOf(url, ['public']);
  expect(columns.get('public.case')).toContain('settledAmount');
  expect(columns.get('public.case_event')).toContain('amount');
}

/** The migration to owners has run. */
async function expectOwnerColumns(url: string): Promise<void> {
  const columns = await columnsOf(url, ['public']);
  expect(columns.get('public.case')).toContain('ownerId');
  expect(columns.get('public.case_event')).toContain('toId');
}

/** Every case belongs to its creator, and nobody has received one. */
async function expectCreatorsToOwn(url: string, count: number): Promise<void> {
  await expectOwnerColumns(url);
  const cases = await rowsOf<{ id: string; createdById: string; ownerId: string }>(
    url,
    'SELECT id, "createdById", "ownerId" FROM "case" ORDER BY seq',
  );
  expect(cases).toHaveLength(count);
  expect(cases).toEqual(cases.map((row) => ({ ...row, ownerId: row.createdById })));
  expect(await rowsOf(url, 'SELECT seq FROM case_event WHERE "toId" IS NOT NULL')).toEqual([]);
}

/** Each settled case of stage 1 has its one settlement, and no other case has any. */
async function expectSettlements(url: string, settled: readonly SettlementRow[]): Promise<void> {
  expect(
    await rowsOf(
      url,
      `SELECT c.id AS "caseId", e.type, e.at, e."byId", u.name AS by, e.note, e.amount AS settled
       FROM case_event e JOIN "case" c ON c.seq = e."caseSeq" JOIN "user" u ON u.id = e."byId"
       WHERE e.amount IS NOT NULL ORDER BY e.seq`,
    ),
  ).toEqual(settled);
  const sums = new Map(settled.map(({ caseId, settled: sum }) => [caseId, sum]));
  const cases = await rowsOf<{ id: string; status: string; settledAmount: string }>(
    url,
    `SELECT id, status, "settledAmount" FROM "case" ORDER BY seq`,
  );
  expect(cases).toEqual(
    cases.map(({ id, status }) => ({ id, status, settledAmount: sums.get(id) ?? '0.00' })),
  );
  expect(cases.filter(({ status }) => status === 'SETTLED').map(({ id }) => id)).toEqual(
    [...sums.keys()].toSorted(),
  );
}

describe('an installation of an earlier stage (e2e)', () => {
  const cleanUps: (() => Promise<void>)[] = [];

  afterEach(async () => {
    for (const cleanUp of cleanUps.splice(0).toReversed()) await cleanUp();
  });

  async function stage1(name: string): Promise<TestDatabase> {
    const database = await createEmptyDatabase('api', `stage1_${name}`);
    cleanUps.push(() => database.drop());
    await restoreStage1(database.url);
    return database;
  }

  async function stage2(name: string): Promise<TestDatabase> {
    const database = await createEmptyDatabase('api', `stage2_${name}`);
    cleanUps.push(() => database.drop());
    await restoreStage2(database.url);
    return database;
  }

  async function appOn(database: TestDatabase): Promise<TestApp> {
    const app = await startTestApp({ database });
    cleanUps.push(() => app.close());
    return app;
  }

  /** Makes every migration fail that touches a settlement, after it has changed the cases. */
  async function refuseSettlements(url: string): Promise<void> {
    await rowsOf(
      url,
      `ALTER TABLE case_event ADD CONSTRAINT no_settlements CHECK (type <> 'SETTLED') NOT VALID`,
    );
  }

  async function failureOfMigrating(url: string): Promise<Failure> {
    const failure = await runScript(url, 'db:migrate').then(
      () => undefined,
      (error: Failure) => error,
    );
    expect(failure, 'the migration did not fail').toBeDefined();
    return failure!;
  }

  it('a settled case of stage 1 has one settlement', async () => {
    const { url } = await stage1('settled');
    const settled = await settledCasesOf(url);
    expect(settled.map(({ settled: amount }) => amount)).toEqual([
      '100000.01',
      '600000.00',
      '2000000.00',
      '100000.01',
      '600000.00',
      '2000000.00',
    ]);

    await runScript(url, 'db:migrate');

    await expectNewColumns(url);
    await expectSettlements(url, settled);
  });

  it('the migration loses nothing', async () => {
    const { url } = await stage1('nothing_lost');
    const columns = await columnsOf(url, ['public']);
    const before = await contentsOf(url, columns);
    const counters = await countersOf(url);
    for (const [table, rows] of Object.entries(before)) expect(rows, `${table}`).not.toEqual([]);

    await runScript(url, 'db:migrate');

    await expectNewColumns(url);
    expect(await contentsOf(url, columns)).toEqual(before);
    expect((await countersOf(url)).filter((counter) => !isOfPrisma(counter))).toEqual(
      counters.filter((counter) => !isOfPrisma(counter)),
    );
    expect([...(await columnsOf(url, ['public'])).keys()]).toEqual([...columns.keys()]);
  });

  it('migrating again changes nothing', async () => {
    const { url } = await stage1('again');
    await runScript(url, 'db:migrate');
    await expectNewColumns(url);
    await expectOwnerColumns(url);
    const once = await everythingIn(url);

    const { stdout, stderr } = await runScript(url, 'db:migrate');

    expect(stdout + stderr).toContain('Already up to date');
    expect(await everythingIn(url)).toEqual(once);
  });

  it('a failed migration changes nothing', async () => {
    const { url } = await stage1('failed');
    await refuseSettlements(url);
    const before = await everythingIn(url);

    const failure = await failureOfMigrating(url);

    expect(failure.code).toBeGreaterThan(0);
    expect(failure.stdout + failure.stderr).toContain('no_settlements');
    expect(await everythingIn(url)).toEqual(before);
  });

  it('a failed migration can be repeated', async () => {
    const { url } = await stage1('repeated');
    const settled = await settledCasesOf(url);
    await refuseSettlements(url);
    await failureOfMigrating(url);
    await rowsOf(url, 'ALTER TABLE case_event DROP CONSTRAINT no_settlements');

    const { stdout, stderr } = await runScript(url, 'db:migrate');
    expect(stdout + stderr).toContain('Applied 2 migration(s)');

    await expectNewColumns(url);
    await expectSettlements(url, settled);
  });

  it('settling keeps the sum in the case', async () => {
    const database = await stage1('settling');
    await runScript(database.url, 'db:migrate');
    const app = await appOn(database);
    const nora = await app.as('user-nora');
    const nadia = await app.as('user-nadia');
    const niels = await app.as('user-niels');

    const created = await createCase(nora, { amount: '600000.5' });
    const approved = await nadia.post(`/api/cases/${created.id}/approve`);
    const settled = await niels
      .post(`/api/cases/${created.id}/settle`)
      .send({ reference: 'SET-2027-001' });

    const at = '2027-03-10T09:00:00.000Z';
    const approval = {
      type: 'APPROVED',
      at,
      by: { id: 'user-nadia', name: 'Nadia Berg' },
      note: null,
    };
    const settlement = {
      type: 'SETTLED',
      at,
      by: { id: 'user-niels', name: 'Niels Aro' },
      note: 'SET-2027-001',
    };
    expect(created).toMatchObject({ id: 'case-0025', status: 'PENDING' });
    const approvals = [{ by: approval.by, at }];
    expect([approved.status, approved.body]).toEqual([
      200,
      { ...created, status: 'APPROVED', approvals, events: [...created.events, approval] },
    ]);
    expect([settled.status, settled.body]).toEqual([
      200,
      {
        ...created,
        status: 'SETTLED',
        approvals,
        settledAmount: '600000.50',
        settlements: [{ amount: '600000.50', reference: settlement.note, at, by: settlement.by }],
        events: [...created.events, approval, settlement],
      },
    ]);
    expect(
      await rowsOf(
        database.url,
        `SELECT c.status, c."settledAmount", e.type, e.amount
         FROM "case" c JOIN case_event e ON e."caseSeq" = c.seq
         WHERE c.id = 'case-0025' ORDER BY e.seq`,
      ),
    ).toEqual(
      [
        ['CREATED', null],
        ['APPROVED', null],
        ['SETTLED', '600000.50'],
      ].map(([type, amount]) => ({ status: 'SETTLED', settledAmount: '600000.50', type, amount })),
    );
  });

  it('cases of stage 1 follow the new rule only while they wait', async () => {
    const database = await stage1('approvals');
    await runScript(database.url, 'db:migrate');
    const app = await appOn(database);
    const nora = await app.as('user-nora');
    const noah = await app.as('user-noah');
    const nadia = await app.as('user-nadia');
    const read = async (id: string) => (await nora.get(`/api/cases/${id}`)).body as Case;
    const approve = (agent: typeof noah, id: string) => agent.post(`/api/cases/${id}/approve`);
    const byNoah = { by: { id: 'user-noah', name: 'Noah Vance' } };
    const byNadia = { by: { id: 'user-nadia', name: 'Nadia Berg' } };

    // Approved by Noah alone, which was enough then.
    const approved = await read('case-0006');
    expect(approved).toMatchObject({
      amount: '2000000.00',
      status: 'APPROVED',
      approvalsNeeded: 2,
      approvals: [byNoah],
    });
    for (const agent of [noah, nadia]) {
      const again = await approve(agent, approved.id);
      expect([again.status, again.body]).toMatchObject([409, { code: 'INVALID_STATE' }]);
    }
    expect(await read(approved.id)).toEqual(approved);
    for (const [amount, status, settledAmount] of [
      ['500000', 'PARTIALLY_SETTLED', '500000.00'],
      [undefined, 'SETTLED', '2000000.00'],
    ] as const) {
      const settled = await nora
        .post(`/api/cases/${approved.id}/settle`)
        .send({ amount, reference: 'SET-2027-002' });
      expect([settled.status, settled.body]).toMatchObject([
        200,
        { status, settledAmount, approvalsNeeded: 2, approvals: [byNoah] },
      ]);
    }

    expect(await read('case-0009')).toMatchObject({
      amount: '2000000.00',
      status: 'SETTLED',
      approvalsNeeded: 2,
      approvals: [byNadia],
    });

    const waiting = await read('case-0002');
    expect(waiting).toMatchObject({
      amount: '2000000.00',
      status: 'PENDING',
      approvalsNeeded: 2,
      approvals: [],
    });
    expect((await approve(nadia, waiting.id)).body).toMatchObject({
      status: 'PENDING',
      approvals: [byNadia],
    });
    expect((await approve(noah, waiting.id)).body).toMatchObject({
      status: 'APPROVED',
      approvals: [byNadia, byNoah],
    });
  });

  it('a case settled in stage 1 shows its one settlement', async () => {
    const database = await stage1('settlement');
    const then = await settledCasesOf(database.url);
    expect(then).toHaveLength(6);
    await runScript(database.url, 'db:migrate');
    const adam = await (await appOn(database)).as('user-adam');

    for (const { caseId, settled, note, at, byId, by } of then) {
      expect((await adam.get(`/api/cases/${caseId}`)).body).toMatchObject({
        status: 'SETTLED',
        amount: settled,
        settledAmount: settled,
        settlements: [
          { amount: settled, reference: note, at: at.toISOString(), by: { id: byId, name: by } },
        ],
      });
    }
  });

  /** Adam reads these cases, newest first, in the list, each on its own and in the export. */
  async function expectToRead(database: TestDatabase, cases: readonly Case[]): Promise<void> {
    const adam = await (await appOn(database)).as('user-adam');

    const list = (await adam.get('/api/cases?pageSize=100')).body as CasePage;
    expect(list).toEqual({
      items: cases.map(withoutEvents),
      total: cases.length,
      page: 1,
      pageSize: 100,
    });

    for (const expected of cases) {
      expect((await adam.get(`/api/cases/${expected.id}`)).body).toEqual(expected);
    }

    const [, ...lines] = parseCsv((await adam.get('/api/cases/export')).text);
    expect(lines.map((line) => ('fields' in line ? line.fields : line))).toEqual(
      cases.map((c) => [
        c.id,
        c.createdAt,
        c.status,
        c.clientName,
        c.side,
        c.asset,
        c.currency,
        c.amount,
        c.deskName,
        c.feePct,
        c.feeAmount,
        c.createdBy.name,
        // A spreadsheet must not take it for a formula.
        (c.events.at(-1)?.note ?? '').replace(/^(?=[=+\-@])/, "'"),
        c.settledAmount,
      ]),
    );
  }

  it('cases of stage 1 are read as before', async () => {
    const database = await stage1('read');
    const before = await answersOfStage1(database.url);
    expect(before).toHaveLength(24);
    expect(new Set(before.map(({ status }) => status)).size).toBe(5);
    await runScript(database.url, 'db:migrate');
    await expectNewColumns(database.url);

    await expectToRead(database, before);
  });

  it('cases of stage 2 are read as before', async () => {
    const database = await stage2('read');
    const before = await answersOfStage2(database.url);
    expect(before).toHaveLength(32);
    expect(new Set(before.map(({ status }) => status)).size).toBe(6);
    expect(Math.max(...before.map(({ settlements }) => settlements.length))).toBe(3);
    await runScript(database.url, 'db:migrate');
    await expectOwnerColumns(database.url);

    await expectToRead(database, before);
  });

  it.each([
    ['stage 1', stage1, 24],
    ['stage 2', stage2, 32],
  ] as const)('an older case is handed over: %s', async (_name, restore, count) => {
    const database = await restore('handover');
    await runScript(database.url, 'db:migrate');
    const app = await appOn(database);
    const adam = await app.as('user-adam');
    const cases = ((await adam.get('/api/cases?pageSize=100')).body as CasePage).items;
    expect(cases).toHaveLength(count);
    const teams = {
      'team-north': [await app.as('user-nadia'), ['user-nora', 'user-niels']],
      'team-south': [await app.as('user-sofia'), ['user-sami', 'user-selma']],
    } as const;
    const read = async (id: string) => (await adam.get(`/api/cases/${id}`)).body as Case;
    /** An approver of its team hands it to the trader who did not create it. */
    async function handOver({ id, teamId, createdBy }: CaseSummary) {
      const [approver, traders] = teams[teamId as keyof typeof teams];
      const userId = traders.find((trader) => trader !== createdBy.id)!;
      return {
        userId,
        response: await approver.post(`/api/cases/${id}/handover`).send({ userId }),
      };
    }
    const isOpen = ({ status }: CaseSummary) =>
      ['PENDING', 'APPROVED', 'PARTIALLY_SETTLED'].includes(status);
    const open = cases.filter(isOpen);
    const finished = cases.filter((c) => !isOpen(c));
    expect(open.length).toBeGreaterThan(5);
    expect(finished.length).toBeGreaterThan(5);

    for (const c of open) {
      const before = await read(c.id);
      const { userId, response } = await handOver(c);
      const after = await read(c.id);
      expect([response.status, response.body], `${response.text}`).toEqual([200, after]);
      expect(after).toEqual({
        ...before,
        owner: { id: userId, name: expect.any(String) as unknown },
        previousOwners: [before.createdBy],
        events: [
          ...before.events,
          expect.objectContaining({ type: 'HANDED_OVER', note: null }) as unknown,
        ],
      });
    }
    for (const c of finished) {
      const before = await read(c.id);
      const { response } = await handOver(c);
      expect([response.status, response.body]).toMatchObject([409, { code: 'INVALID_STATE' }]);
      expect(await read(c.id)).toEqual(before);
    }
  });

  it('nobody decides on an older case they have owned', async () => {
    const database = await stage2('own_case');
    await runScript(database.url, 'db:migrate');
    const app = await appOn(database);
    const nadia = await app.as('user-nadia');
    const path = '/api/cases/case-0002'; // created by Nadia

    const given = await nadia.post(`${path}/handover`).send({ userId: 'user-nora' });
    expect([given.status, given.body]).toMatchObject([200, { status: 'PENDING' }]);
    for (const [action, body] of [
      ['approve', {}],
      ['reject', { reason: 'Too large.' }],
    ] as const) {
      const refused = await nadia.post(`${path}/${action}`).send(body);
      expect([refused.status, refused.body], `${action}`).toMatchObject([
        403,
        { code: 'OWN_CASE' },
      ]);
    }
    expect((await nadia.get(path)).body).toEqual(given.body);

    const approved = await (await app.as('user-noah')).post(`${path}/approve`);
    expect([approved.status, approved.body]).toMatchObject([200, { status: 'APPROVED' }]);
  });

  it('an approval from before the update still bars its approver', async () => {
    const database = await stage2('has_approved');
    await runScript(database.url, 'db:migrate');
    const nora = await (await appOn(database)).as('user-nora');
    const path = '/api/cases/case-0005'; // created by Nora, approved by Nadia
    const before = (await nora.get(path)).body as Case;
    expect(before.approvals).toMatchObject([{ by: { id: 'user-nadia' } }]);

    const refused = await nora.post(`${path}/handover`).send({ userId: 'user-nadia' });
    expect([refused.status, refused.body]).toMatchObject([422, { code: 'HAS_APPROVED' }]);
    expect((await nora.get(path)).body).toEqual(before);

    const given = await nora.post(`${path}/handover`).send({ userId: 'user-niels' });
    expect([given.status, given.body]).toMatchObject([
      200,
      { owner: { id: 'user-niels' }, approvals: before.approvals },
    ]);
  });

  it.each([
    ['stage 1', stage1, 24, 2],
    ['stage 2', stage2, 32, 1],
  ] as const)(
    'every older case belongs to its creator, %s',
    async (_name, restore, count, pending) => {
      const { url } = await restore('owners');

      const { stdout, stderr } = await runScript(url, 'db:migrate');

      await expectCreatorsToOwn(url, count);
      expect(stdout + stderr).toContain(`Applied ${pending} migration(s)`);
    },
  );

  it('the migration to owners loses nothing', async () => {
    const { url } = await stage2('nothing_lost');
    const columns = await columnsOf(url, ['public']);
    const before = await contentsOf(url, columns);
    const counters = await countersOf(url);
    for (const [table, rows] of Object.entries(before)) expect(rows, `${table}`).not.toEqual([]);

    await runScript(url, 'db:migrate');

    await expectOwnerColumns(url);
    expect(await contentsOf(url, columns)).toEqual(before);
    expect((await countersOf(url)).filter((counter) => !isOfPrisma(counter))).toEqual(
      counters.filter((counter) => !isOfPrisma(counter)),
    );
    expect([...(await columnsOf(url, ['public'])).keys()]).toEqual([...columns.keys()]);
  });

  it('a failed migration to owners changes nothing', async () => {
    const { url } = await stage2('failed');
    await rowsOf(
      url,
      `ALTER TABLE "case" ADD CONSTRAINT no_pending CHECK (status <> 'PENDING') NOT VALID`,
    );
    const before = await everythingIn(url);

    const failure = await failureOfMigrating(url);

    expect(failure.code).toBeGreaterThan(0);
    expect(failure.stdout + failure.stderr).toContain('no_pending');
    expect(await everythingIn(url)).toEqual(before);

    await rowsOf(url, 'ALTER TABLE "case" DROP CONSTRAINT no_pending');
    await runScript(url, 'db:migrate');
    await expectCreatorsToOwn(url, 32);
  });

  it('a failure in the second migration undoes the first', async () => {
    const { url } = await stage1('second_failed');
    await rowsOf(
      url,
      `CREATE FUNCTION refuse_owners() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN
         IF to_jsonb(NEW) ? 'ownerId' THEN RAISE EXCEPTION 'no_owners'; END IF;
         RETURN NEW;
       END $$;
       CREATE TRIGGER refuse_owners BEFORE UPDATE ON "case"
         FOR EACH ROW EXECUTE FUNCTION refuse_owners()`,
    );
    const before = await everythingIn(url);

    const failure = await failureOfMigrating(url);

    expect(failure.code).toBeGreaterThan(0);
    expect(failure.stdout + failure.stderr).toContain('no_owners');
    const columns = (await columnsOf(url, ['public'])).get('public.case');
    expect(columns).not.toContain('settledAmount');
    expect(columns).not.toContain('ownerId');
    expect(await everythingIn(url)).toEqual(before);

    await rowsOf(url, 'DROP TRIGGER refuse_owners ON "case"');
    const { stdout, stderr } = await runScript(url, 'db:migrate');
    expect(stdout + stderr).toContain('Applied 2 migration(s)');
    await expectNewColumns(url);
    await expectCreatorsToOwn(url, 24);
  });
});

function isOfPrisma(counter: object): boolean {
  return 'schemaname' in counter && counter.schemaname === 'prisma';
}
