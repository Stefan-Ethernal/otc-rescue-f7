import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Client, DatabaseError, escapeIdentifier } from 'pg';
import { readConfig } from '../../src/config.js';

const run = promisify(execFile);

const API_ROOT = join(import.meta.dirname, '../..');
const REPOSITORY_ROOT = join(API_ROOT, '../..');

/** PostgreSQL cuts longer names off without an error. */
const LONGEST_NAME = 63;

/** What the server itself has, without anything added to it. */
const EMPTY_TEMPLATE = 'template0';

export type Suite = 'api' | 'e2e';

export interface TestDatabase {
  readonly url: string;
  drop(): Promise<void>;
}

export interface TestDatabases {
  /** Drops what earlier runs of the suite left and migrates its template; returns the clean-up. */
  readonly prepare: (suite: Suite) => Promise<() => Promise<void>>;
  /** A migrated database without rows. Two databases of a suite cannot share a name. */
  readonly create: (suite: Suite, name: string) => Promise<TestDatabase>;
  /** `create` without any migration. */
  readonly createEmpty: (suite: Suite, name: string) => Promise<TestDatabase>;
}

/** The address of another database on the server of `DATABASE_URL`. */
export function urlOf(database: string): string {
  const url = new URL(readConfig(process.env).databaseUrl);
  url.pathname = `/${database}`;
  return url.href;
}

/** Runs statements on the database at `url`, over a connection of its own. */
export async function withClient<T>(url: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Runs a script of the API's package on the database at `url`; rejects with its output. */
export function runScript(url: string, name: string, ...args: string[]) {
  return run('pnpm', ['run', name, ...args], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: url },
  });
}

/** Databases are created and dropped from the one of `DATABASE_URL`, which itself stays as it is. */
function onServer<T>(work: (client: Client) => Promise<T>): Promise<T> {
  return withClient(readConfig(process.env).databaseUrl, work);
}

const DROP_ATTEMPTS = 10;
const INSUFFICIENT_PRIVILEGE = '42501';

/** FORCE may not end a process of the server itself, such as an autovacuum worker: it ends soon. */
async function drop(client: Client, database: string, attempt = 1): Promise<void> {
  try {
    await client.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(database)} WITH (FORCE)`);
  } catch (error) {
    const isServerBusy = error instanceof DatabaseError && error.code === INSUFFICIENT_PRIVILEGE;
    if (!isServerBusy || attempt === DROP_ATTEMPTS) throw error;
    await pause(300);
    await drop(client, database, attempt + 1);
  }
}

async function dropAll(prefix: string): Promise<void> {
  await onServer(async (client) => {
    const { rows } = await client.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE starts_with(datname, $1)',
      [prefix],
    );
    for (const { datname } of rows) await drop(client, datname);
  });
}

/** The test databases of one checkout: the names of two checkouts never meet. */
export function testDatabasesOf(checkout: string): TestDatabases {
  const hash = createHash('sha256').update(checkout).digest('hex').slice(0, 8);
  const prefixOf = (suite: Suite) => `otc_t_${hash}_${suite}_`;
  const templateOf = (suite: Suite) => `${prefixOf(suite)}template`;

  async function createFrom(template: string, suite: Suite, name: string): Promise<TestDatabase> {
    const database = prefixOf(suite) + name;
    if (Buffer.byteLength(database) > LONGEST_NAME) throw new Error(`${name} is too long`);
    await onServer((client) =>
      client.query(
        `CREATE DATABASE ${escapeIdentifier(database)} TEMPLATE ${escapeIdentifier(template)}`,
      ),
    );
    return {
      url: urlOf(database),
      drop: () => onServer((client) => drop(client, database)),
    };
  }

  return {
    async prepare(suite) {
      const template = templateOf(suite);
      await dropAll(prefixOf(suite));
      await onServer((client) => client.query(`CREATE DATABASE ${escapeIdentifier(template)}`));
      await runScript(urlOf(template), 'db:migrate');
      return () => dropAll(prefixOf(suite));
    },

    create: (suite, name) => createFrom(templateOf(suite), suite, name),
    createEmpty: (suite, name) => createFrom(EMPTY_TEMPLATE, suite, name),
  };
}

export const {
  prepare: prepareTestDatabases,
  create: createTestDatabase,
  createEmpty: createEmptyDatabase,
} = testDatabasesOf(REPOSITORY_ROOT);
