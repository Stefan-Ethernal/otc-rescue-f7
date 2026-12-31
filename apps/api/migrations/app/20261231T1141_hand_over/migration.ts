#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/02b63bbe0398000f68b514c61941d65e3eff398f3e9c7dedbc4710407f22cdfd/contract';
import startContract from '../../snapshots/02b63bbe0398000f68b514c61941d65e3eff398f3e9c7dedbc4710407f22cdfd/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b90a542b3947dc3d5962991871c4964d82abfb0aecd6c9414ec80573eceb8761/contract';
import endContract from '../../snapshots/b90a542b3947dc3d5962991871c4964d82abfb0aecd6c9414ec80573eceb8761/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';
import postgresStatic, { contractFromJson } from '@prisma/orm-postgres/static';

const { raw } = postgresStatic({ contract: contractFromJson<End>(endContract) });

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'case_event',
        constraint: 'case_event_type_check_03d0dc8d',
      }),
      this.addColumn({
        schema: 'public',
        table: 'case_event',
        column: col('toId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'case',
        column: col('ownerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dataTransform(this.endContract, 'backfill-case-ownerId', {
        backfillsColumn: { schema: 'public', table: 'case', column: 'ownerId' },
        // The rows that are still wrong.
        check: () =>
          raw.sql`SELECT seq FROM "public"."case" WHERE "ownerId" IS NULL LIMIT 1`.returnsRow({
            seq: 'pg/int8number@1',
          }),
        // Until now a case belonged to nobody but the person who created it.
        run: () =>
          raw.sql`UPDATE "public"."case" SET "ownerId" = "createdById" WHERE "ownerId" IS NULL`.affectedCount(),
      }),
      this.setNotNull({ schema: 'public', table: 'case', column: 'ownerId' }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'case_event',
        constraint: 'case_event_receiver_of_handover_8b23c933',
        expression: sql`(type = 'HANDED_OVER') = ("toId" IS NOT NULL)`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'case_event',
        constraint: 'case_event_type_check_bb30b674',
        expression: sql`"type" IN ('CREATED', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED', 'HANDED_OVER')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'case',
        index: 'case_ownerId_idx_e2d0c1ef',
        columns: ['ownerId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case',
        foreignKey: {
          name: 'case_ownerId_fkey',
          columns: ['ownerId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case_event',
        foreignKey: {
          name: 'case_event_toId_fkey',
          columns: ['toId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
