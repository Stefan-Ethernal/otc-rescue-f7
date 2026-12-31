import { Test } from '@nestjs/testing';
import type { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { CaseStore } from '../src/cases/case-store.js';
import { createDb, type Db } from '../src/db/db.js';
import { DbService } from '../src/db/db.service.js';
import { verifyPassword } from '../src/db/passwords.js';
import { seedDatabase, seedFrom } from '../src/db/seed.js';
import { createCase } from './support/cases.js';
import { startTestApp, type TestApp } from './support/test-app.js';
import {
  createTestDatabase,
  runScript,
  type TestDatabase,
  testDatabasesOf,
  withClient,
} from './support/test-database.js';

const NOW = new Date('2027-03-10T09:00:00.000Z');
const API_ROOT = join(import.meta.dirname, '..');
const SEED_FILE = join(API_ROOT, '../../spec/seed.json');

interface SeedJson {
  teams: { id: string }[];
  users: { id: string; password: string; role: string }[];
  desks: { id: string; min?: string }[];
  clients: { id: string; name: string }[];
}

async function seedJson(): Promise<SeedJson> {
  return JSON.parse(await readFile(SEED_FILE, 'utf8')) as SeedJson;
}

const caseRow = {
  id: 'case-0001',
  requestId: '6f1c1a52-8a6d-4c0e-9a51-0d3f0b0a1c01',
  status: 'PENDING',
  teamId: 'team-north',
  clientId: 'client-03',
  deskId: 'desk-quarry',
  side: 'BUY',
  asset: 'BTC',
  currency: 'EUR',
  amount: '600000',
  settledAmount: '0',
  feePct: '0.4',
  feeAmount: '2400',
  createdAt: NOW,
  createdById: 'user-nora',
  ownerId: 'user-nora',
} as const;

const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';
const NOT_NULL_VIOLATION = '23502';

function insertCase(client: Client, change: object) {
  const row = Object.entries({ ...caseRow, ...change });
  const columns = row.map(([name]) => `"${name}"`).join();
  const places = row.map((_, index) => `$${index + 1}`).join();
  return client.query(
    `INSERT INTO "case" (${columns}) VALUES (${places})`,
    row.map(([, value]) => value),
  );
}

const TABLES = [
  'case',
  'case_event',
  'client',
  'desk',
  'session',
  'sign_in_attempt',
  'team',
  'user',
];

/** Every row of every table, as text. */
function contentsOf(url: string): Promise<Record<string, string[]>> {
  return withClient(url, async (client) => {
    const contents: Record<string, string[]> = {};
    for (const table of TABLES) {
      const { rows } = await client.query<{ row: string }>(
        `SELECT t::text AS row FROM "${table}" t ORDER BY 1`,
      );
      contents[table] = rows.map(({ row }) => row);
    }
    return contents;
  });
}

async function countsOf(url: string): Promise<Record<string, number>> {
  const contents = await contentsOf(url);
  return Object.fromEntries(Object.entries(contents).map(([table, rows]) => [table, rows.length]));
}

const SEED_COUNTS = {
  case: 0,
  case_event: 0,
  client: 12,
  desk: 5,
  session: 0,
  sign_in_attempt: 0,
  team: 2,
  user: 9,
};

/** The file behind every table; PostgreSQL gives a table a new one when it is truncated. */
async function tableFiles(client: Client): Promise<Map<string, string>> {
  const { rows } = await client.query<{ name: string; file: string }>(
    `SELECT relname AS name, pg_relation_filenode(oid)::text AS file
     FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace`,
  );
  return new Map(rows.map(({ name, file }) => [name, file]));
}

describe('database (e2e)', () => {
  const cleanUps: (() => Promise<void>)[] = [];

  afterEach(async () => {
    for (const cleanUp of cleanUps.splice(0).toReversed()) await cleanUp();
  });

  async function database(name: string): Promise<TestDatabase> {
    const created = await createTestDatabase('api', `db_${name}`);
    cleanUps.push(() => created.drop());
    return created;
  }

  function connect(url: string): Db {
    const db = createDb(url, 5);
    cleanUps.push(() => db.close());
    return db;
  }

  async function seeded(name: string): Promise<{ url: string; db: Db }> {
    const { url } = await database(name);
    const db = connect(url);
    await seedDatabase(db);
    return { url, db };
  }

  async function application(): Promise<TestApp> {
    const app = await startTestApp();
    cleanUps.push(() => app.close());
    return app;
  }

  /** What people leave behind: a row in every table that the seed does not fill, and a client. */
  async function use(db: Db): Promise<void> {
    const { seq } = await db.orm.public.Case.create(caseRow);
    await db.orm.public.CaseEvent.create({
      caseSeq: seq,
      type: 'CREATED',
      at: NOW,
      byId: 'user-nora',
    });
    await db.orm.public.Session.create({
      tokenHash: 'a hash',
      userId: 'user-nora',
      signedInAt: NOW,
    });
    await db.orm.public.SignInAttempt.create({ address: 'nobody', at: NOW, succeeded: false });
    await db.orm.public.Client.create({
      id: 'client-99',
      name: 'Zephyr Holdings',
      jurisdiction: 'DE',
      consentExpiresOn: '2028-12-31',
      teamId: 'team-north',
    });
  }

  it('the seed is loaded exactly', async () => {
    const { url, db } = await seeded('seed');
    const seed = await seedJson();

    expect(await db.orm.public.Team.orderBy((team) => team.id.asc()).all()).toEqual(
      seed.teams.toSorted((a, b) => (a.id < b.id ? -1 : 1)),
    );
    expect(await db.orm.public.Desk.orderBy((desk) => desk.id.asc()).all()).toEqual(
      seed.desks.toSorted((a, b) => (a.id < b.id ? -1 : 1)),
    );
    expect(await db.orm.public.Client.orderBy((client) => client.id.asc()).all()).toEqual(
      seed.clients.toSorted((a, b) => (a.id < b.id ? -1 : 1)),
    );

    const users = await db.orm.public.User.all();
    expect(users).toHaveLength(seed.users.length);
    for (const { password, ...person } of seed.users) {
      const { passwordHash, ...stored } = users.find(({ id }) => id === person.id)!;
      expect(stored).toEqual(person);
      expect(await verifyPassword(passwordHash, password)).toBe(true);
    }
    const everything = JSON.stringify(await contentsOf(url));
    for (const { password } of seed.users) expect(everything).not.toContain(password);
  });

  it('a reset empties every table and restarts the counters', async () => {
    const { url, db } = await seeded('reset');
    const pristine = await contentsOf(url);
    await use(db);
    await db.orm.public.Desk.where({ id: 'desk-quarry' }).updateFirst({ hasAgreement: false });

    await seedDatabase(db);

    expect(await contentsOf(url)).toEqual(pristine);
    expect(await countsOf(url)).toEqual(SEED_COUNTS);
    expect((await db.orm.public.Case.create(caseRow)).seq).toBe(1);
    const event = { caseSeq: 1, type: 'CREATED', at: NOW, byId: 'user-nora' } as const;
    expect((await db.orm.public.CaseEvent.create(event)).seq).toBe(1);
    const attempt = { address: 'nobody', at: NOW, succeeded: false };
    expect((await db.orm.public.SignInAttempt.create(attempt)).seq).toBe(1);
  });

  it('the reset knows every table', async () => {
    const { url, db } = await seeded('tables');

    async function keptByReset(): Promise<string[]> {
      return withClient(url, async (client) => {
        const before = await tableFiles(client);
        await seedDatabase(db);
        const after = await tableFiles(client);
        return [...after.keys()].filter((table) => after.get(table) === before.get(table));
      });
    }

    expect(await keptByReset()).toEqual([]);
    await withClient(url, (client) => client.query('CREATE TABLE added_later (id int)'));
    expect(await keptByReset()).toEqual(['added_later']);
  });

  it('two resets at once leave one seed', async () => {
    const { url, db } = await seeded('two_resets');
    const pristine = await contentsOf(url);
    await use(db);

    await Promise.all([seedDatabase(db), seedDatabase(connect(url))]);

    expect(await contentsOf(url)).toEqual(pristine);
  });

  it('a failed seed changes nothing', async () => {
    const { url, db } = await seeded('failed_seed');
    await use(db);
    const before = await contentsOf(url);
    await withClient(url, (client) =>
      client.query(
        `ALTER TABLE client ADD CONSTRAINT no_glenrowan CHECK (id <> 'client-07') NOT VALID`,
      ),
    );

    await expect(seedDatabase(db)).rejects.toMatchObject({ constraint: 'no_glenrowan' });

    expect(await contentsOf(url)).toEqual(before);
  });

  it('a surprising seed file is refused', async () => {
    const { url, db } = await seeded('surprise');
    await use(db);
    const before = await contentsOf(url);

    const surprises: [place: RegExp, change: (seed: SeedJson) => void][] = [
      [/desks\[1\]\.min/, (seed) => delete seed.desks[1]!.min],
      [
        /clients\[2\][^]*colour|colour[^]*clients\[2\]/,
        (seed) => Object.assign(seed.clients[2]!, { colour: 'red' }),
      ],
      [/users\[3\]\.role/, (seed) => (seed.users[3]!.role = 'OWNER')],
      [/holidays/, (seed) => Object.assign(seed, { holidays: [] })],
    ];
    for (const [place, change] of surprises) {
      const seed = await seedJson();
      change(seed);
      await expect(seedFrom(db, JSON.stringify(seed))).rejects.toThrow(place);
    }

    expect(await contentsOf(url)).toEqual(before);
  });

  it('the database refuses values outside the lists', async () => {
    const { url } = await seeded('lists');

    await withClient(url, async (client) => {
      for (const change of [{ status: 'OPEN' }, { side: 'HOLD' }, { asset: 'DOGE' }]) {
        await expect(insertCase(client, change)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      }
      for (const change of [
        { teamId: 'team-east' },
        { clientId: 'client-00' },
        { deskId: 'desk-none' },
        { createdById: 'user-none' },
      ]) {
        await expect(insertCase(client, change)).rejects.toMatchObject({
          code: FOREIGN_KEY_VIOLATION,
        });
      }
      await expect(
        client.query(`UPDATE "user" SET role = 'OWNER' WHERE id = 'user-nora'`),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        client.query(`UPDATE "user" SET email = 'Nora.Lind@otc.example' WHERE id = 'user-nora'`),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await insertCase(client, {});
      const insertEvent = (type: string, caseSeq: number) =>
        client.query(
          `INSERT INTO case_event ("caseSeq", type, at, "byId") VALUES ($1, $2, $3, $4)`,
          [caseSeq, type, NOW, 'user-nora'],
        );
      const { rows } = await client.query<{ seq: string }>('SELECT seq FROM "case"');
      const seq = Number(rows[0]!.seq);
      await expect(insertEvent('OPENED', seq)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insertEvent('CREATED', seq + 1)).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
      });
      await insertEvent('CREATED', seq);
    });
  });

  it('the database refuses sums that cannot be', async () => {
    const { url } = await seeded('sums');
    const refusedBy = (constraint: string) => ({
      code: CHECK_VIOLATION,
      constraint: expect.stringContaining(constraint) as unknown,
    });
    const amount = '600000';

    await withClient(url, async (client) => {
      for (const [status, settledAmount] of [
        ['SETTLED', '0'],
        ['SETTLED', '599999.99'],
        ['PARTIALLY_SETTLED', '0'],
        ['PARTIALLY_SETTLED', amount],
        ['APPROVED', '0.01'],
        ['APPROVED', amount],
      ] as const) {
        await expect(
          insertCase(client, { status, amount, settledAmount }),
          `${status} ${settledAmount}`,
        ).rejects.toMatchObject(refusedBy('case_settled_by_status'));
      }
      for (const settledAmount of ['600000.01', '-0.01']) {
        // Only this constraint refuses them: the status fits such a sum.
        await expect(
          insertCase(client, { status: 'APPROVED', amount, settledAmount }),
          `${settledAmount}`,
        ).rejects.toMatchObject(refusedBy('case_settled_within_amount'));
      }
      for (const [index, [status, settledAmount]] of (
        [
          ['PENDING', '0'],
          ['PARTIALLY_SETTLED', '599999.99'],
          ['SETTLED', amount],
        ] as const
      ).entries()) {
        const id = `case-000${index + 1}`;
        await insertCase(client, { id, requestId: randomUUID(), status, amount, settledAmount });
      }

      const { rows } = await client.query<{ seq: string }>('SELECT min(seq) AS seq FROM "case"');
      const insertEvent = (type: string, sum: string | null) =>
        client.query(
          `INSERT INTO case_event ("caseSeq", type, at, "byId", amount) VALUES ($1, $2, $3, $4, $5)`,
          [rows[0]!.seq, type, NOW, 'user-nora', sum],
        );
      for (const [type, sum] of [
        ['SETTLED', null],
        ['SETTLED', '0'],
        ['SETTLED', '-1'],
        ['APPROVED', '1'],
      ] as const) {
        await expect(insertEvent(type, sum), `${type} ${sum}`).rejects.toMatchObject(
          refusedBy('case_event_amount_of_settlement'),
        );
      }
      await insertEvent('SETTLED', '0.01');
      await insertEvent('APPROVED', null);
    });
  });

  it('the database refuses owners that cannot be', async () => {
    const { url } = await seeded('owners');

    await withClient(url, async (client) => {
      await expect(insertCase(client, { ownerId: null })).rejects.toMatchObject({
        code: NOT_NULL_VIOLATION,
        column: 'ownerId',
      });
      await expect(insertCase(client, { ownerId: 'user-none' })).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'case_ownerId_fkey',
      });
      await insertCase(client, { ownerId: 'user-niels' });

      const { rows } = await client.query<{ seq: string }>('SELECT seq FROM "case"');
      const insertEvent = (type: string, receiver: string | null) =>
        client.query(
          `INSERT INTO case_event ("caseSeq", type, at, "byId", "toId") VALUES ($1, $2, $3, $4, $5)`,
          [rows[0]!.seq, type, NOW, 'user-nora', receiver],
        );
      for (const [type, receiver] of [
        ['HANDED_OVER', null],
        ['CREATED', 'user-niels'],
        ['APPROVED', 'user-niels'],
      ] as const) {
        await expect(insertEvent(type, receiver), `${type} ${receiver}`).rejects.toMatchObject({
          code: CHECK_VIOLATION,
          constraint: expect.stringContaining('case_event_receiver_of_handover') as unknown,
        });
      }
      await expect(insertEvent('HANDED_OVER', 'user-none')).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'case_event_toId_fkey',
      });
      await insertEvent('HANDED_OVER', 'user-niels');
      await insertEvent('APPROVED', null);
    });
  });

  it('a new case belongs to its creator', async () => {
    const app = await application();
    const nora = await app.as('user-nora');
    const nadia = await app.as('user-nadia');
    const niels = await app.as('user-niels');
    const ownersOf = async (id: string) =>
      app.db.orm.public.Case.first({ id }).then((row) => [row?.createdById, row?.ownerId]);

    const { id } = await createCase(nora);
    expect(await ownersOf(id)).toEqual(['user-nora', 'user-nora']);
    for (const [agent, action, body] of [
      [nadia, 'approve', {}],
      [niels, 'settle', { amount: '100000', reference: 'SET-1' }],
      [nadia, 'settle', { reference: 'SET-2' }],
    ] as const) {
      expect((await agent.post(`/api/cases/${id}/${action}`).send(body)).status, `${action}`).toBe(
        200,
      );
      expect(await ownersOf(id), `${action}`).toEqual(['user-nora', 'user-nora']);
    }

    const other = await createCase(niels);
    expect((await nadia.post(`/api/cases/${other.id}/cancel`).send({})).status).toBe(200);
    expect(await ownersOf(other.id)).toEqual(['user-niels', 'user-niels']);
  });

  it('a stored handover changes the owner', async () => {
    const app = await application();
    const { id } = await createCase(await app.as('user-nora'));
    const store = new CaseStore();
    const nora = { id: 'user-nora', name: 'Nora Lind' };
    const niels = { id: 'user-niels', name: 'Niels Aro' };

    const before = await store.find(app.db, id, null);
    expect(before).toMatchObject({ owner: nora, events: [{ type: 'CREATED', to: null }] });
    const change = { type: 'HANDED_OVER', at: NOW, by: nora, note: 'On holiday' } as const;
    const handedOver = await app.db.transaction(async (tx) => {
      const stored = await store.lock(tx, id, null);
      return store.append(tx, stored!, {
        ...change,
        status: stored!.status,
        amount: null,
        to: niels,
      });
    });

    expect(handedOver).toEqual({
      ...before,
      owner: niels,
      events: [...before!.events, { ...change, amount: null, to: niels }],
    });
    expect(await store.find(app.db, id, null)).toEqual(handedOver);
  });

  it('a request id is unique per person', async () => {
    const { db } = await seeded('request_id');
    const { Case } = db.orm.public;
    await Case.create(caseRow);

    await expect(Case.create({ ...caseRow, id: 'case-0002' })).rejects.toMatchObject({
      sqlState: '23505',
    });

    await Case.create({ ...caseRow, id: 'case-0003', createdById: 'user-niels' });
    expect((await Case.all()).map(({ createdById }) => createdById).toSorted()).toEqual([
      'user-niels',
      'user-nora',
    ]);
  });

  it('money is stored to the cent', async () => {
    const { db } = await seeded('money');
    const { Case } = db.orm.public;
    await Case.create({ ...caseRow, amount: '999999999999.99' });
    await Case.create({ ...caseRow, id: 'case-0002', createdById: 'user-niels' });

    const cases = await Case.orderBy((row) => row.seq.asc()).all();
    expect(cases.map(({ amount }) => amount)).toEqual(['999999999999.99', '600000.00']);
    expect(cases[1]).toMatchObject({ feePct: '0.40', feeAmount: '2400.00', createdAt: NOW });
  });

  it('migrating a used database keeps its data', async () => {
    const { url, db } = await seeded('migrate');
    await use(db);
    const before = await contentsOf(url);

    await runScript(url, 'db:migrate');

    expect(await contentsOf(url)).toEqual(before);
    expect(before['case']).toHaveLength(1);
  });

  it('a failed migration does not print the password', async () => {
    const failure = await runScript(
      'postgres://otc:hunter2-secret@127.0.0.1:1/otc',
      'db:migrate',
    ).then(
      () => undefined,
      (error: { code: number; stdout: string; stderr: string }) => error,
    );

    expect(failure).toBeDefined();
    expect(failure!.code).toBeGreaterThan(0);
    const output = failure!.stdout + failure!.stderr;
    expect(output).toContain('DRIVER.CONNECTION_FAILED');
    expect(output).not.toContain('hunter2');
  });

  it('source, emitted contract and migrations agree', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'otc-contract-'));
    cleanUps.push(() => rm(directory, { recursive: true }));
    const { url } = await database('contract');

    await runScript(url, 'prisma', 'contract', 'emit', '--output-path', directory);

    for (const file of ['contract.json', 'contract.d.ts']) {
      const committed = await readFile(join(API_ROOT, 'src/prisma', file), 'utf8');
      // Compared as a whole; a difference of long texts would fill the screen.
      const isCurrent = (await readFile(join(directory, file), 'utf8')) === committed;
      expect(isCurrent, `${file} is stale: run "pnpm db:plan --name <change>"`).toBe(true);
    }
    await runScript(url, 'prisma', 'db', 'verify', '--strict');
  });

  it('the application connects with its first query and lets go at the end', async () => {
    const { url } = await database('connection');
    const connections = () =>
      withClient(process.env['DATABASE_URL']!, async (client) => {
        const { rows } = await client.query<{ pid: number }>(
          `SELECT pid FROM pg_stat_activity
           WHERE datname = $1 AND backend_type = 'client backend'`,
          [new URL(url).pathname.slice(1)],
        );
        return rows.length;
      });

    vi.stubEnv('DATABASE_URL', url);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .compile()
      .finally(() => vi.unstubAllEnvs());
    const app = module.createNestApplication({ logger: false });
    cleanUps.push(() => app.close());
    await app.listen(0);
    expect(await connections()).toBe(0);

    await app.get(DbService).db.orm.public.Team.all();
    expect(await connections()).toBeGreaterThan(0);

    await app.close();
    // The server forgets a closed connection a moment later.
    await expect.poll(connections, { timeout: 5_000 }).toBe(0);
  });

  it('a suite drops only its own databases', async () => {
    // The same names in every run, so that a run drops what a killed one left.
    const own = testDatabasesOf(`${API_ROOT}#own`);
    const other = testDatabasesOf(`${API_ROOT}#other`);
    const existing = () =>
      withClient(process.env['DATABASE_URL']!, async (client) => {
        const { rows } = await client.query<{ oid: string }>('SELECT oid::text FROM pg_database');
        return rows.map(({ oid }) => oid);
      });
    const oidOf = (url: string) =>
      withClient(url, async (client) => {
        const { rows } = await client.query<{ oid: string }>(
          'SELECT oid::text FROM pg_database WHERE datname = current_database()',
        );
        return rows[0]!.oid;
      });

    cleanUps.push(
      ...(await Promise.all([own.prepare('api'), own.prepare('e2e'), other.prepare('api')])),
    );
    const leftover = await oidOf((await own.create('api', 'one')).url);
    const kept = [
      await oidOf((await own.create('e2e', 'one')).url),
      await oidOf((await other.create('api', 'one')).url),
      await oidOf(process.env['DATABASE_URL']!),
    ];

    await own.prepare('api');

    const after = await existing();
    expect(after).not.toContain(leftover);
    expect(after).toEqual(expect.arrayContaining(kept));
  }, 120_000); // four migrations, each in a process of its own
});
