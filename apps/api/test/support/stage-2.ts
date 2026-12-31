import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withClient } from './test-database.js';

const FIXTURE = join(import.meta.dirname, '../fixtures/stage-2.sql');

/**
 * Loads what an installation of stage 2 holds into an empty database, without the current code: the
 * file says how it was made.
 */
export async function restoreStage2(url: string): Promise<void> {
  const dump = await readFile(FIXTURE, 'utf8');
  await withClient(url, (client) => client.query(dump));
}
