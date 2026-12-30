import { readConfig } from '../config.js';
import { createDb } from './db.js';
import { seedDatabase } from './seed.js';

/** The last part of `pnpm db:reset`, after the migrations. */
const { databaseUrl, dbPoolMax } = readConfig(process.env);
const db = createDb(databaseUrl, dbPoolMax);
try {
  await seedDatabase(db);
  const { Team, User, Desk, Client } = db.orm.public;
  const [teams, users, desks, clients] = await Promise.all(
    [Team, User, Desk, Client].map(async (rows) => (await rows.all()).length),
  );
  console.log(
    `The database holds the seed: ${teams} teams, ${users} people, ${desks} desks, ${clients} clients.`,
  );
} finally {
  await db.close();
}
