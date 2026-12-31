import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { CONFIG, readConfig } from '../../src/config.js';
import { configureApp } from '../../src/configure-app.js';
import { createDb, type Db } from '../../src/db/db.js';
import { DbService } from '../../src/db/db.service.js';
import type { verifyPassword } from '../../src/db/passwords.js';
import { parseSeed, SEED_FILE } from '../../src/db/seed-file.js';
import { seedDatabase } from '../../src/db/seed.js';
import { VERIFY_PASSWORD } from '../../src/session/session.service.js';
import { ProbeController } from './probe.controller.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

/** A Wednesday on which every desk is open. */
export const TEST_TIME = '2027-03-10T09:00:00Z';

export interface TestAppOptions {
  /** On by default. */
  readonly testClock?: boolean;
  readonly cookieSecure?: boolean;
  readonly verifyPassword?: typeof verifyPassword;
  /** The directory of the web build. */
  readonly webRoot?: string;
  /** Used as it is, never seeded, and dropped by whoever made it. By default the seed on a new one. */
  readonly database?: TestDatabase;
}

export interface TestApp {
  readonly db: Db;
  /** Requests without a session. */
  http(): ReturnType<typeof request>;
  /** Signs a person of the seed in; the requests of the agent carry the cookie and `asOf`. */
  as(userId: string, asOf?: string): Promise<ReturnType<typeof request.agent>>;
  /** Restores the seed, which also ends every session. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

const people = parseSeed(readFileSync(SEED_FILE, 'utf8')).users;

export function credentialsOf(userId: string): { email: string; password: string } {
  const person = people.find(({ id }) => id === userId);
  if (!person) throw new Error(`The seed has no ${userId}`);
  return { email: person.email, password: person.password };
}

let started = 0;

/** The application over HTTP, on a seeded database of its own unless it is given one. */
export async function startTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  started += 1;
  const database =
    options.database ??
    (await createTestDatabase('api', `app_${process.env['VITEST_WORKER_ID']}_${started}`));
  const config = {
    ...readConfig(process.env),
    databaseUrl: database.url,
    testClock: options.testClock ?? true,
    cookieSecure: options.cookieSecure ?? false,
  };
  const db = createDb(database.url, config.dbPoolMax);
  if (!options.database) await seedDatabase(db);

  const builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  })
    .overrideProvider(CONFIG)
    .useValue(config)
    .overrideProvider(DbService)
    .useValue(new DbService(db));
  if (options.verifyPassword) {
    builder.overrideProvider(VERIFY_PASSWORD).useValue(options.verifyPassword);
  }
  const app = (await builder.compile()).createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
  });
  configureApp(app, options.webRoot);
  await app.listen(0);
  const server = app.getHttpServer();

  return {
    db,
    http: () => request(server),
    async as(userId, asOf = TEST_TIME) {
      const agent = request.agent(server);
      agent.set('X-As-Of', asOf);
      const { status } = await agent.post('/api/session').send(credentialsOf(userId));
      if (status !== 200) throw new Error(`Signing ${userId} in answered ${status}`);
      return agent;
    },
    reset: () => seedDatabase(db),
    async close() {
      await app.close();
      if (!options.database) await database.drop();
    },
  };
}
