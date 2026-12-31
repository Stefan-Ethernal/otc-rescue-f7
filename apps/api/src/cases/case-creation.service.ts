import { Injectable, Logger } from '@nestjs/common';
import type { User } from '@otc/contract';
import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import type { Db, Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { approvalsNeeded } from '../domain/desk-rules.js';
import { formatHundredths } from '../domain/money.js';
import type { ValidCreateCaseRequest } from './case-schemas.js';
import { CaseStore, type StoredCase, teamSeenBy } from './case-store.js';
import { TradeCheckService } from './trade-check.service.js';

const ONE_CASE_PER_REQUEST = 'case_createdById_requestId_key';
const TIMEOUT_MS = 10_000;

export interface Creation {
  readonly stored: StoredCase;
  /** `false` when the same person has sent the request before. */
  readonly isNew: boolean;
}

@Injectable()
export class CaseCreationService {
  private readonly logger = new Logger(CaseCreationService.name);

  constructor(
    private readonly database: DbService,
    private readonly cases: CaseStore,
    private readonly trades: TradeCheckService,
  ) {}

  /** Creates the case of a request once, however often and to whichever desk it is sent. */
  async create(request: ValidCreateCaseRequest, user: User, now: Date): Promise<Creation> {
    const { db } = this.database;
    const earlier = await this.findCreated(db, request.requestId, user);
    if (earlier) return { stored: earlier, isNew: false };

    await this.trades.requireClient(request.clientId, user);
    try {
      const creation = await db.transaction((tx) => this.createLocked(tx, request, user, now), {
        timeout: TIMEOUT_MS,
      });
      if (creation.isNew) this.logger.log(`${user.id} created ${creation.stored.id}`);
      return creation;
    } catch (error) {
      // Two desks have two locks, so only the database sees that one request goes to both.
      if (!SqlQueryError.is(error) || error.constraint !== ONE_CASE_PER_REQUEST) throw error;
      const stored = await this.findCreated(db, request.requestId, user);
      if (!stored) throw error;
      return { stored, isNew: false };
    }
  }

  private async createLocked(
    tx: Tx,
    request: ValidCreateCaseRequest,
    user: User,
    now: Date,
  ): Promise<Creation> {
    const trade = await this.trades.lockForTrade(tx, request);
    // Again, because the same request may have held the lock and filled the limit of the desk.
    const earlier = await this.findCreated(tx, request.requestId, user);
    if (earlier) return { stored: earlier, isNew: false };

    const fee = await this.trades.requirePossible(tx, trade, now);
    const seq = await nextCaseSeq(tx);
    const id = `case-${String(seq).padStart(4, '0')}`;
    await tx.orm.public.Case.create({
      seq,
      id,
      requestId: request.requestId,
      status: approvalsNeeded(request.amount) === 0 ? 'APPROVED' : 'PENDING',
      teamId: trade.client.teamId,
      clientId: request.clientId,
      deskId: request.deskId,
      side: request.side,
      asset: request.asset,
      currency: request.currency,
      amount: formatHundredths(request.amount),
      settledAmount: formatHundredths(0n),
      feePct: formatHundredths(fee.feePct),
      feeAmount: formatHundredths(fee.feeAmount),
      createdAt: now,
      createdById: user.id,
      ownerId: user.id,
    });
    await tx.orm.public.CaseEvent.create({ caseSeq: seq, type: 'CREATED', at: now, byId: user.id });
    const stored = await this.cases.find(tx, id, trade.client.teamId);
    if (!stored) throw new Error(`${id} cannot be read after it was created`);
    return { stored, isNew: true };
  }

  /** The case that this person has created with the request id. */
  private async findCreated(
    on: Db | Tx,
    requestId: string,
    user: User,
  ): Promise<StoredCase | null> {
    const teamId = teamSeenBy(user);
    const created = await on.orm.public.Case.select('id').first({
      createdById: user.id,
      requestId,
    });
    return created && this.cases.find(on, created.id, teamId);
  }
}

/** Taken before the row is written, because the number of a case contains it. */
async function nextCaseSeq(tx: Tx): Promise<number> {
  const [row] = await tx.query(
    tx.raw.sql`SELECT nextval('case_seq_seq') AS seq`
      .returnsRow({ seq: 'pg/int8number@1' })
      .build(),
  );
  if (!row) throw new Error('The counter of the cases gave no number');
  return row.seq;
}
