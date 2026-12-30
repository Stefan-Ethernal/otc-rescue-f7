import { test as base } from '@playwright/test';
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';

export { expect } from '@playwright/test';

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

/** Starts the built application (`pnpm build` first) on a free port and waits until it answers. */
export async function startServer(cwd: string = repositoryRoot): Promise<Server> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await startOnce(cwd);
    } catch (error) {
      // Another process can take the free port before the server does.
      const isPortTaken = error instanceof Error && error.message.includes('EADDRINUSE');
      if (!isPortTaken || attempt === START_ATTEMPTS) throw error;
    }
  }
}

async function startOnce(cwd: string): Promise<Server> {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const child = spawn(process.execPath, [join(repositoryRoot, 'apps/api/dist/main.js')], {
    cwd,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const collect = (chunk: Buffer): void => {
    output += chunk.toString();
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const stop = async (): Promise<void> => {
    if (!isRunning(child)) return;
    const closed = once(child, 'close');
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), STOP_LIMIT_MS);
    await closed;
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

interface TestFixtures {
  /** Prints what the server wrote during a failed test. */
  serverOutput: void;
}

interface WorkerFixtures {
  /** One server per worker, so that parallel tests never share one. */
  server: Server;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  server: [
    // Playwright reads the first parameter's names, so it has to be a pattern, even an empty one.
    // oxlint-disable-next-line no-empty-pattern -- see above
    async ({}, use) => {
      const server = await startServer();
      await use(server);
      await server.stop();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ server }, use) => {
    await use(server.url);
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
