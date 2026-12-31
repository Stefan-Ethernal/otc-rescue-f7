import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withClient } from './test-database.js';

const FIXTURE = join(import.meta.dirname, '../fixtures/stage-1.sql');

/**
 * Loads what an installation of stage 1 holds into an empty database, without the current code: the
 * file says how it was made.
 */
export async function restoreStage1(url: string): Promise<void> {
  const dump = await readFile(FIXTURE, 'utf8');
  await withClient(url, (client) => client.query(dump));
}
