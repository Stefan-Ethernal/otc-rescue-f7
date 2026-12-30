import { readFile } from 'node:fs/promises';
import type { Db, Tx } from './db.js';
import { hashPassword } from './passwords.js';
import { parseSeed, SEED_FILE } from './seed-file.js';

const hashes = new Map<string, Promise<string>>();

/** Hashing is slow on purpose, and tests load the seed many times in one process. */
function hashOnce(password: string): Promise<string> {
  const known = hashes.get(password);
  if (known) return known;
  const hash = hashPassword(password);
  hashes.set(password, hash);
  return hash;
}

/** Lists every table: a new one goes in here, and `database.e2e-spec.ts` fails without it. */
async function emptyTables(tx: Tx): Promise<void> {
  await tx.execute(
    tx.raw.sql`
      TRUNCATE case_event, "case", session, sign_in_attempt, client, desk, "user", team
      RESTART IDENTITY
    `
      .affectedCount()
      .build(),
  );
}

/** Replaces everything in the database by `spec/seed.json`, or changes nothing when that fails. */
export async function seedDatabase(db: Db): Promise<void> {
  await seedFrom(db, await readFile(SEED_FILE, 'utf8'));
}

/** `seedDatabase` with the content of another seed file. */
export async function seedFrom(db: Db, content: string): Promise<void> {
  const { teams, users, desks, clients } = parseSeed(content);
  const usersWithHash = await Promise.all(
    users.map(async ({ password, ...user }) => ({
      ...user,
      passwordHash: await hashOnce(password),
    })),
  );
  await db.transaction(async (tx) => {
    await emptyTables(tx);
    await tx.orm.public.Team.createAll(teams);
    await tx.orm.public.User.createAll(usersWithHash);
    await tx.orm.public.Desk.createAll(desks);
    await tx.orm.public.Client.createAll(clients);
  });
}
