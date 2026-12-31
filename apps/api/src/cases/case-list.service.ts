import { Injectable, Logger } from '@nestjs/common';
import type { CasePage, User } from '@otc/contract';
import type { Db, Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { asSpreadsheetText, toCsv } from '../domain/csv.js';
import { formatHundredths, toHundredths } from '../domain/money.js';
import {
  type CaseFilter,
  type CasePageQuery,
  isLongerThanAnyName,
  matchingCases,
  offsetOf,
} from './case-list-query.js';
import {
  type StoredCase,
  type StoredCaseEvent,
  type StoredSummary,
  toCaseSummary,
} from './case-store.js';

const COLUMNS = [
  'id',
  'createdAt',
  'status',
  'client',
  'side',
  'asset',
  'currency',
  'amount',
  'desk',
  'feePct',
  'feeAmount',
  'createdBy',
  'note',
  'settledAmount',
] as const;

@Injectable()
export class CaseListService {
  private readonly logger = new Logger(CaseListService.name);

  constructor(private readonly database: DbService) {}

  /** One page of the cases that the person may see. */
  async list(query: CasePageQuery, user: User): Promise<CasePage> {
    const { page, pageSize } = query;
    if (isLongerThanAnyName(query.q)) return { items: [], total: 0, page, pageSize };

    // One snapshot, so that a case created meanwhile cannot set the total and the page at odds.
    return this.database.db.transaction(
      async (tx) => {
        const { total } = await matchingCases(tx, user, query).aggregate((cases) => ({
          total: cases.count(),
        }));
        const offset = offsetOf(query, total);
        if (offset === null) return { items: [], total, page, pageSize };

        // Names, approvals, settlements and owners only for the rows of the page: else they are looked up for
        // all rows before it too.
        const onPage = await matchingCases(tx, user, query)
          .with(newestFirst(tx))
          .select('seq')
          .limit(pageSize)
          .offset(offset)
          .all();
        const rows = await tx.orm.public.Case.where((row) =>
          row.seq.in(onPage.map(({ seq }) => seq)),
        )
          .with(newestFirst(tx))
          .with(withNames(tx))
          .include('events', (events) =>
            events
              .where((event) => event.type.in(['APPROVED', 'SETTLED', 'HANDED_OVER']))
              .select('type', 'at', 'note', 'amount')
              .orderBy((event) => event.seq.asc())
              .include('by', (person) => person.select('id', 'name'))
              .include('to', (person) => person.select('id', 'name')),
          )
          .all();
        const items = rows.map((row) =>
          toCaseSummary({ ...toStored(row), events: row.events.map(toStoredEvent) }),
        );
        return { items, total, page, pageSize };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /** Every case of the narrowed list, in its order, as a CSV file. */
  async export(filter: CaseFilter, user: User): Promise<string> {
    const lines = isLongerThanAnyName(filter.q) ? [] : await this.readLines(filter, user);
    this.logger.log(`${user.id} exported cases: ${lines.length}`);
    return toCsv([COLUMNS, ...lines]);
  }

  private async readLines(filter: CaseFilter, user: User): Promise<string[][]> {
    const { db } = this.database;
    const rows = await matchingCases(db, user, filter)
      .with(newestFirst(db))
      .with(withNames(db))
      .include('events', (events) =>
        events
          .select('note')
          .orderBy((event) => event.seq.desc())
          .limit(1),
      )
      .all();
    return rows.map((row) => toLine(toStored(row), row.events[0]?.note ?? ''));
  }
}

function newestFirst(on: Db | Tx) {
  return on.orm.public.Case.fragment((cases) =>
    cases.orderBy([(row) => row.createdAt.desc(), (row) => row.seq.desc()]),
  );
}

function withNames(on: Db | Tx) {
  return on.orm.public.Case.fragment((cases) =>
    cases
      .include('client', (client) => client.select('name'))
      .include('desk', (desk) => desk.select('name'))
      .include('createdBy', (person) => person.select('id', 'name'))
      .include('owner', (person) => person.select('id', 'name')),
  );
}

type Named = { readonly name: string };

/** A row of `withNames`. */
interface CaseRow extends Omit<
  StoredSummary,
  | 'clientName'
  | 'deskName'
  | 'createdBy'
  | 'owner'
  | 'amount'
  | 'settledAmount'
  | 'feePct'
  | 'feeAmount'
> {
  readonly client: Named | null;
  readonly desk: Named | null;
  readonly createdBy: StoredCase['createdBy'] | null;
  readonly owner: StoredCase['owner'] | null;
  readonly amount: string;
  readonly settledAmount: string;
  readonly feePct: string;
  readonly feeAmount: string;
}

function toStored(row: CaseRow): StoredSummary {
  return {
    ...row,
    clientName: related(row.client).name,
    deskName: related(row.desk).name,
    createdBy: related(row.createdBy),
    owner: related(row.owner),
    amount: toHundredths(row.amount),
    settledAmount: toHundredths(row.settledAmount),
    feePct: toHundredths(row.feePct),
    feeAmount: toHundredths(row.feeAmount),
  };
}

/** An event with its person as the ORM reads it. */
interface EventRow extends Omit<StoredCaseEvent, 'by' | 'amount'> {
  readonly by: StoredCaseEvent['by'] | null;
  readonly amount: string | null;
}

function toStoredEvent({ type, at, by, note, amount, to }: EventRow): StoredCaseEvent {
  return {
    type,
    at,
    by: related(by),
    note,
    amount: amount === null ? null : toHundredths(amount),
    to,
  };
}

/** A foreign key makes sure of the row; the ORM's type of a narrowed relation does not know that. */
function related<T>(row: T | null): T {
  if (row === null) throw new Error('A case refers to a row that does not exist');
  return row;
}

/** The fields in the order of `COLUMNS`. Names and notes are what people typed. */
function toLine(stored: StoredSummary, note: string): string[] {
  return [
    stored.id,
    stored.createdAt.toISOString(),
    stored.status,
    asSpreadsheetText(stored.clientName),
    stored.side,
    stored.asset,
    stored.currency,
    formatHundredths(stored.amount),
    asSpreadsheetText(stored.deskName),
    formatHundredths(stored.feePct),
    formatHundredths(stored.feeAmount),
    asSpreadsheetText(stored.createdBy.name),
    asSpreadsheetText(note),
    formatHundredths(stored.settledAmount),
  ];
}
