import { Injectable, Logger } from '@nestjs/common';
import type { ImportLineError, ImportResult, User } from '@otc/contract';
import type { Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { type ClientLine, type KnownIds, readClientFile } from '../domain/client-file.js';
import { ApiError } from '../http/api-error.js';

/** A file of 5 MB can have millions of wrong lines. */
const MAX_LISTED_ERRORS = 10_000;

@Injectable()
export class ClientImportService {
  private readonly logger = new Logger(ClientImportService.name);

  constructor(private readonly database: DbService) {}

  /** Imports all clients of a CSV file, or none when any line is wrong. */
  async importFile(bytes: Uint8Array, user: User): Promise<ImportResult> {
    const result = await this.database.db.transaction((tx) => importInto(tx, bytes));
    const { created, updated } = result;
    this.logger.log(`${user.id} imported clients: ${created} created, ${updated} updated`);
    return result;
  }
}

async function importInto(tx: Tx, bytes: Uint8Array): Promise<ImportResult> {
  await waitForOtherImports(tx);
  const known = await readKnownIds(tx);
  const file = readClientFile(bytes, known);
  if (!file.ok) throw refusalOf(file.errors);

  await saveClients(tx, file.clients);
  const updated = file.clients.filter(({ id }) => known.teamOfClient.has(id)).length;
  return { created: file.clients.length - updated, updated };
}

/**
 * Lets one import run at a time, until its transaction ends: else two could add the same new client
 * to different teams. The two-part key cannot meet the one-part keys of signing in.
 */
async function waitForOtherImports(tx: Tx): Promise<void> {
  await tx.execute(
    tx.raw.sql`SELECT pg_advisory_xact_lock(hashtext('client'), hashtext('import'))`
      .affectedCount()
      .build(),
  );
}

async function readKnownIds(tx: Tx): Promise<KnownIds> {
  const teams = await tx.orm.public.Team.select('id').all();
  const clients = await tx.orm.public.Client.select('id', 'teamId').all();
  return {
    teamIds: new Set(teams.map(({ id }) => id)),
    teamOfClient: new Map(clients.map(({ id, teamId }) => [id, teamId])),
  };
}

/** One statement for all clients, which locks their rows in the order of the ids (decision D13). */
async function saveClients(tx: Tx, clients: readonly ClientLine[]): Promise<void> {
  await tx.execute(
    tx.raw.sql`
      INSERT INTO client (id, name, jurisdiction, "consentExpiresOn", "teamId")
      SELECT id, name, jurisdiction, "consentExpiresOn", "teamId"
      FROM jsonb_to_recordset(${JSON.stringify(clients)}::jsonb)
        AS line (id text, name text, jurisdiction text, "consentExpiresOn" date, "teamId" text)
      ORDER BY id
      ON CONFLICT (id) DO UPDATE SET
        name = excluded.name,
        jurisdiction = excluded.jurisdiction,
        "consentExpiresOn" = excluded."consentExpiresOn"
    `
      .affectedCount()
      .build(),
  );
}

function refusalOf(errors: readonly ImportLineError[]): ApiError {
  const listed = errors.slice(0, MAX_LISTED_ERRORS);
  return new ApiError('IMPORT_INVALID', messageFor(errors.length), { errors: listed });
}

function messageFor(count: number): string {
  if (count === 1) {
    return '1 line is wrong, so nothing was imported. Please correct it and import the file again.';
  }
  const message =
    `${count.toLocaleString('en')} lines are wrong, so nothing was imported. ` +
    'Please correct them and import the file again.';
  if (count <= MAX_LISTED_ERRORS) return message;
  return `${message} The list has only the first ${MAX_LISTED_ERRORS.toLocaleString('en')}.`;
}
