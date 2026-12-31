import { Injectable, Logger } from '@nestjs/common';
import type {
  Approval,
  Asset,
  Case,
  CaseEvent,
  CaseEventType,
  CaseStatus,
  CaseSummary,
  Person,
  Settlement,
  Side,
  User,
} from '@otc/contract';
import type { Db, Tx } from '../db/db.js';
import { approvalsNeeded } from '../domain/desk-rules.js';
import { formatHundredths, toHundredths } from '../domain/money.js';
import { ApiError } from '../http/api-error.js';

const CASE_ID = /^case-\d{4,}$/;

export interface StoredCaseEvent {
  readonly type: CaseEventType;
  readonly at: Date;
  readonly by: Readonly<Person>;
  readonly note: string | null;
  /** What a settlement settles; `null` for every other event. */
  readonly amount: bigint | null;
  /** Who receives the case with a handover; `null` for every other event. */
  readonly to: Readonly<Person> | null;
}

/** A case with the names of today; money and percentages in hundredths. */
export interface StoredCase {
  readonly seq: number;
  readonly id: string;
  readonly status: CaseStatus;
  readonly teamId: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly side: Side;
  readonly asset: Asset;
  readonly currency: string;
  readonly amount: bigint;
  /** The sum of its settlements. */
  readonly settledAmount: bigint;
  readonly deskId: string;
  readonly deskName: string;
  readonly feePct: bigint;
  readonly feeAmount: bigint;
  readonly createdAt: Date;
  readonly createdBy: Readonly<Person>;
  /** The creator, or who received the case last. */
  readonly owner: Readonly<Person>;
  /** Oldest first. */
  readonly events: readonly StoredCaseEvent[];
}

/** A case without its history. */
export type StoredSummary = Omit<StoredCase, 'events'>;

/** What happens to a case: its new status and the event that tells of it. */
export interface CaseChange {
  readonly status: CaseStatus;
  readonly type: CaseEventType;
  readonly at: Date;
  readonly by: Readonly<Person>;
  readonly note: string | null;
  /** What it settles; `null` when it is no settlement. */
  readonly amount: bigint | null;
  /** Who becomes the owner; `null` when it is no handover. */
  readonly to: Readonly<Person> | null;
}

/** The team whose cases the person may see: `null`, every team, only for an administrator. */
export function teamSeenBy({ id, role, teamId }: User): string | null {
  if (role === 'ADMIN') return null;
  if (teamId === null) throw new Error(`${id} has no team`);
  return teamId;
}

/** Reads and changes stored cases. A `teamId` of `null` means every team. */
@Injectable()
export class CaseStore {
  private readonly logger = new Logger(CaseStore.name);

  async find(on: Db | Tx, id: string, teamId: string | null): Promise<StoredCase | null> {
    if (!CASE_ID.test(id)) return null; // also what PostgreSQL could not even compare
    const row = await on.orm.public.Case.where(ofTeam(id, teamId))
      .include('client', (client) => client.select('name'))
      .include('desk', (desk) => desk.select('name'))
      .include('createdBy', (person) => person.select('id', 'name'))
      .include('owner', (person) => person.select('id', 'name'))
      .include('events', (events) =>
        events
          .orderBy((event) => event.seq.asc())
          .include('by', (person) => person.select('id', 'name'))
          .include('to', (person) => person.select('id', 'name')),
      )
      .first();
    if (!row) return null;

    return {
      seq: row.seq,
      id: row.id,
      status: row.status,
      teamId: row.teamId,
      clientId: row.clientId,
      clientName: related(row.client).name,
      side: row.side,
      asset: row.asset,
      currency: row.currency,
      amount: toHundredths(row.amount),
      settledAmount: toHundredths(row.settledAmount),
      deskId: row.deskId,
      deskName: related(row.desk).name,
      feePct: toHundredths(row.feePct),
      feeAmount: toHundredths(row.feeAmount),
      createdAt: row.createdAt,
      createdBy: related(row.createdBy),
      owner: related(row.owner),
      events: row.events.map((event) => ({
        type: event.type,
        at: event.at,
        by: related(event.by),
        note: event.note,
        amount: event.amount === null ? null : toHundredths(event.amount),
        to: event.to,
      })),
    };
  }

  /** `find`, after which nobody else can change the case until the transaction ends. */
  async lock(tx: Tx, id: string, teamId: string | null): Promise<StoredCase | null> {
    if (!CASE_ID.test(id)) return null;
    const locked = await tx.orm.public.Case.where(ofTeam(id, teamId)).forUpdate().first();
    // Read again, because a row cannot be locked together with its names and events.
    return locked && this.find(tx, id, teamId);
  }

  /**
   * The answer when `find` or `lock` gave this person nothing. A case of another team is answered
   * as if it did not exist, so only the log tells that somebody asked for one.
   */
  async notFound(on: Db | Tx, id: string, user: User): Promise<ApiError> {
    if (CASE_ID.test(id)) {
      const existing = await on.orm.public.Case.select('teamId').first({ id });
      if (existing && existing.teamId !== user.teamId) {
        this.logger.warn(`${user.id} was refused ${id}, a case of another team`);
      }
    }
    return new ApiError('NOT_FOUND', 'This case does not exist. Please check its number.');
  }

  /** Changes a case that the transaction has locked. */
  async append(tx: Tx, stored: StoredCase, change: CaseChange): Promise<StoredCase> {
    const { status, type, at, by, note, amount, to } = change;
    const settledAmount = stored.settledAmount + (amount ?? 0n);
    await tx.orm.public.Case.where({ seq: stored.seq }).updateFirst({
      status,
      settledAmount: formatHundredths(settledAmount),
      ...(to && { ownerId: to.id }),
    });
    await tx.orm.public.CaseEvent.create({
      caseSeq: stored.seq,
      type,
      at,
      byId: by.id,
      note,
      amount: amount === null ? null : formatHundredths(amount),
      toId: to?.id ?? null,
    });
    return {
      ...stored,
      status,
      settledAmount,
      owner: to ?? stored.owner,
      events: [...stored.events, { type, at, by, note, amount, to }],
    };
  }
}

/** A foreign key makes sure of the row; the ORM's type of a narrowed relation does not know that. */
function related<T>(row: T | null): T {
  if (row === null) throw new Error('A case refers to a row that does not exist');
  return row;
}

function ofTeam(id: string, teamId: string | null): { id: string; teamId?: string } {
  return teamId === null ? { id } : { id, teamId };
}

/** The approvals of a case are its events `APPROVED`, in the order in which they were given. */
export function approvalsOf({ events }: Pick<StoredCase, 'events'>): StoredCaseEvent[] {
  return events.filter(({ type }) => type === 'APPROVED');
}

/** Everybody who has ever owned the case, in order: its creator, then who received it. */
export function ownersOf({
  createdBy,
  events,
}: Pick<StoredCase, 'createdBy' | 'events'>): Readonly<Person>[] {
  return [createdBy, ...events.flatMap(({ to }) => to ?? [])];
}

export function toCase(stored: StoredCase): Case {
  return {
    ...toCaseSummary(stored),
    events: stored.events.map(toEvent),
  };
}

/** Of the events, at least the approvals, the settlements and the handovers have to be there. */
export function toCaseSummary(stored: StoredCase): CaseSummary {
  return {
    id: stored.id,
    status: stored.status,
    teamId: stored.teamId,
    clientId: stored.clientId,
    clientName: stored.clientName,
    side: stored.side,
    asset: stored.asset,
    currency: stored.currency,
    amount: formatHundredths(stored.amount),
    approvalsNeeded: approvalsNeeded(stored.amount),
    approvals: approvalsOf(stored).map(toApproval),
    settledAmount: formatHundredths(stored.settledAmount),
    settlements: stored.events.flatMap(toSettlements),
    deskId: stored.deskId,
    deskName: stored.deskName,
    feePct: formatHundredths(stored.feePct),
    feeAmount: formatHundredths(stored.feeAmount),
    createdAt: stored.createdAt.toISOString(),
    createdBy: toPerson(stored.createdBy),
    owner: toPerson(stored.owner),
    previousOwners: ownersOf(stored).slice(0, -1).map(toPerson),
  };
}

function toPerson({ id, name }: Readonly<Person>): Person {
  return { id, name };
}

function toApproval({ at, by }: StoredCaseEvent): Approval {
  return { by: toPerson(by), at: at.toISOString() };
}

/** The settlement that the event is, if it is one: the database allows an amount only there. */
function toSettlements({ at, by, note, amount }: StoredCaseEvent): Settlement[] {
  if (amount === null) return [];
  return [
    {
      amount: formatHundredths(amount),
      reference: note ?? '',
      at: at.toISOString(),
      by: toPerson(by),
    },
  ];
}

function toEvent({ type, at, by, note }: StoredCaseEvent): CaseEvent {
  return { type, at: at.toISOString(), by: toPerson(by), note };
}
