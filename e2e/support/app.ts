import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test';
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { createDb, type Db } from '../../apps/api/src/db/db.js';
import { parseSeed, SEED_FILE } from '../../apps/api/src/db/seed-file.js';
import { seedDatabase } from '../../apps/api/src/db/seed.js';
import { restoreStage1 } from '../../apps/api/test/support/stage-1.js';
import { restoreStage2 } from '../../apps/api/test/support/stage-2.js';
import {
  createEmptyDatabase,
  createTestDatabase,
  runScript,
} from '../../apps/api/test/support/test-database.js';

export { expect };

/** A Wednesday on which every desk is open. */
export const TEST_TIME = '2027-03-10T09:00:00Z';

export const repositoryRoot = join(import.meta.dirname, '../..');

const START_ATTEMPTS = 3;
const START_LIMIT_MS = 30_000;
const STOP_LIMIT_MS = 5_000;

export interface Server {
  readonly url: string;
  /** Everything the server has written so far. */
  output(): string;
  stop(): Promise<void>;
}

async function freePort(): Promise<number> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  await once(probe, 'close');
  if (address === null || typeof address === 'string') throw new Error('no free port');
  return address.port;
}

function isRunning(child: ChildProcess): boolean {
  return child.exitCode === null && child.signalCode === null;
}

async function isHealthy(url: string): Promise<boolean> {
  try {
    const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1_000) });
    return response.ok;
  } catch {
    return false; // not listening yet
  }
}

export interface ServerOptions {
  readonly databaseUrl: string;
  readonly cwd?: string;
}

/**
 * Starts the built application (`pnpm build` first) with the test clock on a free port and waits
 * until it answers.
 */
export async function startServer(options: ServerOptions): Promise<Server> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await startOnce(options);
    } catch (error) {
      // Another process can take the free port before the server does.
      const isPortTaken = error instanceof Error && error.message.includes('EADDRINUSE');
      if (!isPortTaken || attempt === START_ATTEMPTS) throw error;
    }
  }
}

async function startOnce({ databaseUrl, cwd = repositoryRoot }: ServerOptions): Promise<Server> {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const child = spawn(process.execPath, [join(repositoryRoot, 'apps/api/dist/main.js')], {
    cwd,
    env: { ...process.env, DATABASE_URL: databaseUrl, TEST_CLOCK: '1', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let output = '';
  const collect = (chunk: Buffer): void => {
    output += chunk.toString();
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const stop = async (): Promise<void> => {
    if (isRunning(child)) child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), STOP_LIMIT_MS);
    await closed; // also after the end of the process: its last output may still be on the way
    clearTimeout(force);
  };

  const deadline = Date.now() + START_LIMIT_MS;
  // Its own output first: on a port that was taken meanwhile another server would answer.
  while (!output.includes(`Listening on port ${port}`) || !(await isHealthy(url))) {
    if (!isRunning(child) || Date.now() > deadline) {
      await stop();
      throw new Error(`The server did not start. Has "pnpm build" run?\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return { url, output: () => output, stop };
}

const people = parseSeed(readFileSync(SEED_FILE, 'utf8')).users;

function personOf(userId: string) {
  const person = people.find(({ id }) => id === userId);
  if (!person) throw new Error(`The seed has no ${userId}`);
  return person;
}

/** Signs in through the screen. Whoever is signed in on this browser has to sign out first. */
async function signIn(page: Page, userId: string): Promise<void> {
  const { name, email, password } = personOf(userId);
  const form = page.getByRole('button', { name: 'Sign in' });
  // A page that leads to signing in by itself is left alone: it knows where to go afterwards.
  if (!(await form.isVisible())) await page.goto('/sign-in');
  await page.getByLabel('E-mail address').fill(email);
  await page.getByLabel('Password').fill(password);
  await form.click();
  await expect(page.getByRole('banner').getByText(name)).toBeVisible();
}

interface WorkerDatabase {
  readonly url: string;
  readonly db: Db;
}

interface TestFixtures {
  signIn: typeof signIn;
  /** Requests of a person of the seed, at the time that `asOf` has set last. */
  apiAs: (userId: string) => Promise<APIRequestContext>;
  /** Restores the seed, which also ends every session. */
  resetData: () => Promise<void>;
  /**
   * Sets the time of the browser's requests, and of each `apiAs` that comes after it, for the rest
   * of the test. It starts as `TEST_TIME`.
   */
  asOf: (time: string) => Promise<void>;
  testTime: { value: string };
  /** Prints what the server wrote during a failed test. */
  serverOutput: void;
}

interface WorkerFixtures {
  /** A seeded database per worker, so that parallel tests never share one. */
  database: WorkerDatabase;
  /** One server per worker, on its database. */
  server: Server;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  database: [
    // Playwright reads the first parameter's names, so it has to be a pattern, even an empty one.
    // oxlint-disable-next-line no-empty-pattern -- see above
    async ({}, use, workerInfo) => {
      const database = await createTestDatabase('e2e', `worker_${workerInfo.workerIndex}`);
      const db = createDb(database.url, 2);
      await seedDatabase(db);
      await use({ url: database.url, db });
      await db.close();
      await database.drop();
    },
    { scope: 'worker' },
  ],
  server: [
    async ({ database }, use) => {
      const server = await startServer({ databaseUrl: database.url });
      await use(server);
      await server.stop();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ server }, use) => {
    await use(server.url);
  },
  extraHTTPHeaders: { 'X-As-Of': TEST_TIME },
  // oxlint-disable-next-line no-empty-pattern -- see `database`
  testTime: async ({}, use) => {
    await use({ value: TEST_TIME });
  },
  asOf: async ({ context, testTime }, use) => {
    await use(async (time) => {
      testTime.value = time;
      await context.setExtraHTTPHeaders({ 'X-As-Of': time });
    });
  },
  // oxlint-disable-next-line no-empty-pattern -- see `database`
  signIn: async ({}, use) => {
    await use(signIn);
  },
  apiAs: async ({ baseURL, playwright, testTime }, use) => {
    const contexts: APIRequestContext[] = [];
    await use(async (userId) => {
      const context = await playwright.request.newContext({
        baseURL: baseURL!,
        extraHTTPHeaders: { 'X-As-Of': testTime.value },
      });
      contexts.push(context);
      const { email, password } = personOf(userId);
      const answer = await context.post('/api/session', { data: { email, password } });
      expect(answer.status(), `signing ${userId} in`).toBe(200);
      return context;
    });
    await Promise.all(contexts.map((context) => context.dispose()));
  },
  resetData: async ({ database }, use) => {
    await use(() => seedDatabase(database.db));
  },
  serverOutput: [
    async ({ server }, use, testInfo) => {
      const before = server.output().length;
      await use();
      if (testInfo.status !== testInfo.expectedStatus) {
        console.log(`Server output during "${testInfo.title}":\n${server.output().slice(before)}`);
      }
    },
    { auto: true },
  ],
});

/**
 * `test` with a server on an installation of an earlier stage that `pnpm db:migrate` has brought up to
 * date. The tests of a worker share it, so each works on cases of its own; `resetData` would empty it.
 */
const testOnInstallation = (name: string, restore: (url: string) => Promise<void>) =>
  test.extend<object, WorkerFixtures>({
    database: [
      // oxlint-disable-next-line no-empty-pattern -- see `database` above
      async ({}, use, workerInfo) => {
        const database = await createEmptyDatabase('e2e', `${name}_${workerInfo.workerIndex}`);
        await restore(database.url);
        await runScript(database.url, 'db:migrate');
        const db = createDb(database.url, 2);
        await use({ url: database.url, db });
        await db.close();
        await database.drop();
      },
      { scope: 'worker' },
    ],
  });

export const testOnStage1 = testOnInstallation('stage_1', restoreStage1);
export const testOnStage2 = testOnInstallation('stage_2', restoreStage2);
