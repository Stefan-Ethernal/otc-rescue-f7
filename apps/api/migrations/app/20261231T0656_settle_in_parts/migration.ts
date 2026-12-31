#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/02b63bbe0398000f68b514c61941d65e3eff398f3e9c7dedbc4710407f22cdfd/contract';
import endContract from '../../snapshots/02b63bbe0398000f68b514c61941d65e3eff398f3e9c7dedbc4710407f22cdfd/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7d8e84c26a130621ea6594218c6c281260333c3103688466672d2c808df601b2/contract';
import startContract from '../../snapshots/7d8e84c26a130621ea6594218c6c281260333c3103688466672d2c808df601b2/contract.json' with { type: 'json' };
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
        table: 'case',
        constraint: 'case_status_check_85881694',
      }),
      this.addColumn({
        schema: 'public',
        table: 'case_event',
        column: col('amount', 'numeric(14,2)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'case',
        column: col('settledAmount', 'numeric(14,2)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
        }),
      }),
      this.dataTransform(this.endContract, 'backfill-case-settledAmount', {
        backfillsColumn: { schema: 'public', table: 'case', column: 'settledAmount' },
        // The rows that are still wrong.
        check: () =>
          raw.sql`SELECT seq FROM "public"."case" WHERE "settledAmount" IS NULL LIMIT 1`.returnsRow({
            seq: 'pg/int8number@1',
          }),
        // Until now a case was settled at once, by its one event `SETTLED`.
        run: [
          () =>
            raw.sql`UPDATE "public"."case" SET "settledAmount" = CASE WHEN status = 'SETTLED' THEN amount ELSE 0 END WHERE "settledAmount" IS NULL`.affectedCount(),
          () =>
            raw.sql`UPDATE "public"."case_event" AS event SET amount = settled.amount FROM "public"."case" AS settled WHERE settled.seq = event."caseSeq" AND event.type = 'SETTLED'`.affectedCount(),
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'case', column: 'settledAmount' }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'case',
        constraint: 'case_settled_by_status_8f579fb2',
        expression: sql`(status = 'SETTLED') = ("settledAmount" = amount) AND (status = 'PARTIALLY_SETTLED') = ("settledAmount" > 0 AND "settledAmount" < amount)`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'case',
        constraint: 'case_settled_within_amount_327a075b',
        expression: sql`"settledAmount" >= 0 AND "settledAmount" <= amount`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'case',
        constraint: 'case_status_check_7eca1e94',
        expression: sql`"status" IN ('PENDING', 'APPROVED', 'PARTIALLY_SETTLED', 'REJECTED', 'SETTLED', 'CANCELLED')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'case_event',
        constraint: 'case_event_amount_of_settlement_2461081f',
        expression: sql`(type = 'SETTLED') = (amount IS NOT NULL) AND (amount IS NULL OR amount > 0)`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
