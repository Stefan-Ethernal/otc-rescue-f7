import { Injectable, Logger } from '@nestjs/common';
import type { CaseEventType, CaseStatus, User } from '@otc/contract';
import type { Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { type CaseAction, nextStatus } from '../domain/case-life.js';
import { approvalsNeeded } from '../domain/desk-rules.js';
import { ApiError } from '../http/api-error.js';
import {
  approvalsOf,
  CaseStore,
  type StoredCase,
  type StoredCaseEvent,
  teamSeenBy,
} from './case-store.js';
import { TradeCheckService } from './trade-check.service.js';

const TIMEOUT_MS = 10_000;

const STATUS_WORDS: Readonly<Record<CaseStatus, string>> = {
  PENDING: 'still pending',
  APPROVED: 'already approved',
  PARTIALLY_SETTLED: 'already partly settled',
  REJECTED: 'already rejected',
  SETTLED: 'already settled',
  CANCELLED: 'already cancelled',
};

const ACTION_WORDS: Readonly<Record<CaseAction, string>> = {
  approve: 'approved',
  reject: 'rejected',
  settle: 'settled',
  cancel: 'cancelled',
};

const EVENT_OF: Readonly<Record<CaseAction, CaseEventType>> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  settle: 'SETTLED',
  cancel: 'CANCELLED',
};

/** What a person does to a case. */
export interface Act {
  readonly action: CaseAction;
  readonly user: User;
  readonly now: Date;
  /** The reason or the reference. */
  readonly note: string | null;
}

@Injectable()
export class CaseActionsService {
  private readonly logger = new Logger(CaseActionsService.name);

  constructor(
    private readonly database: DbService,
    private readonly cases: CaseStore,
    private readonly trades: TradeCheckService,
  ) {}

  /** Moves a case on, or throws the `ApiError` of the first check that fails. */
  async act(id: string, act: Act): Promise<StoredCase> {
    const { db } = this.database;
    // What the sender could know. Whatever is added until the case is locked, they have not seen.
    const seen = await this.cases.find(db, id, teamSeenBy(act.user));
    if (!seen) throw await this.cases.notFound(db, id, act.user);

    const stored = await db.transaction((tx) => this.actLocked(tx, seen, act), {
      timeout: TIMEOUT_MS,
    });
    this.logger.log(`${act.user.id} ${ACTION_WORDS[act.action]} ${stored.id}`);
    return stored;
  }

  private async actLocked(
    tx: Tx,
    seen: StoredCase,
    { action, user, now, note }: Act,
  ): Promise<StoredCase> {
    const stored = await this.cases.lock(tx, seen.id, teamSeenBy(user));
    if (!stored) throw await this.cases.notFound(tx, seen.id, user);

    const refusal = refusalOf(stored, action, user);
    if (refusal) {
      this.logger.warn(`${user.id} may not ${action} ${stored.id}`);
      throw refusal;
    }
    const missed = stored.events.slice(seen.events.length);
    if (missed[0] && !mayFollow(stored, action, missed)) throw overtaken(missed[0], user);
    const approvals = approvalsOf(stored);
    const missing = approvalsNeeded(stored.amount) - approvals.length;
    const status = nextStatus(stored.status, action, missing);
    if (!status) throw invalidState(stored.status, action);
    if (action === 'approve' && approvals.some(({ by }) => by.id === user.id)) {
      throw alreadyApproved();
    }
    if (action === 'approve') {
      const trade = await this.trades.lockForTrade(tx, stored);
      await this.trades.requirePossible(tx, trade, now, stored.id);
    }
    const amount = action === 'settle' ? stored.amount : null;
    return this.cases.append(tx, stored, {
      status,
      type: EVENT_OF[action],
      at: now,
      by: user,
      note,
      amount,
    });
  }
}

/** Why the person may not do this, going by whose case it is; the route has checked the role. */
function refusalOf({ createdBy }: StoredCase, action: CaseAction, user: User): ApiError | null {
  const isOwn = createdBy.id === user.id;
  if (isOwn && (action === 'approve' || action === 'reject')) {
    return new ApiError(
      'OWN_CASE',
      `You created this case, so it has to be ${ACTION_WORDS[action]} by another approver.`,
    );
  }
  if (!isOwn && action === 'cancel' && user.role !== 'APPROVER') {
    return new ApiError(
      'FORBIDDEN',
      `Only ${createdBy.name} or an approver can cancel this case. Please ask one of them.`,
    );
  }
  return null;
}

function invalidState(status: CaseStatus, action: CaseAction): ApiError {
  return new ApiError(
    'INVALID_STATE',
    `This case is ${STATUS_WORDS[status]}, so it cannot be ${ACTION_WORDS[action]}. ` +
      'Its history shows what happened.',
  );
}

/**
 * Whether the action counts although the sender has not seen the latest events: only an approval, and
 * only after other approvals, while the case still waits for one (decision D23).
 */
function mayFollow(
  { status }: StoredCase,
  action: CaseAction,
  missed: readonly StoredCaseEvent[],
): boolean {
  return (
    action === 'approve' && status === 'PENDING' && missed.every(({ type }) => type === 'APPROVED')
  );
}

function alreadyApproved(): ApiError {
  return new ApiError(
    'ALREADY_APPROVED',
    'You have already approved this case. What is missing is the approval of another approver.',
  );
}

/** Any other two acts that meet cannot both succeed, even where one could follow the other. */
function overtaken({ by }: StoredCaseEvent, user: User): ApiError {
  const who = by.id === user.id ? 'You have' : 'Somebody else has';
  return new ApiError(
    'INVALID_STATE',
    `${who} just acted on this case. Please look at it again before you go on.`,
  );
}
