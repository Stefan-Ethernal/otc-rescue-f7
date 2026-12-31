import { Injectable, Logger } from '@nestjs/common';
import type { CaseEventType, CaseStatus, Person, User } from '@otc/contract';
import type { Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { type CaseAction, nextStatus, settlementOf } from '../domain/case-life.js';
import { approvalsNeeded } from '../domain/desk-rules.js';
import { formatHundredths } from '../domain/money.js';
import { ApiError } from '../http/api-error.js';
import {
  approvalsOf,
  CaseStore,
  ownersOf,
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
  handover: 'handed over',
};

/** As in `may not …`. */
const INFINITIVES: Readonly<Record<CaseAction, string>> = {
  approve: 'approve',
  reject: 'reject',
  settle: 'settle',
  cancel: 'cancel',
  handover: 'hand over',
};

const EVENT_OF: Readonly<Record<CaseAction, CaseEventType>> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  settle: 'SETTLED',
  cancel: 'CANCELLED',
  handover: 'HANDED_OVER',
};

interface ActBase {
  readonly user: User;
  readonly now: Date;
  /** The reason, the reference, or what is written with a handover. */
  readonly note: string | null;
}

interface Settling extends ActBase {
  readonly action: 'settle';
  /** What it settles, in hundredths; `null` for all that is left. */
  readonly amount: bigint | null;
}

interface HandingOver extends ActBase {
  readonly action: 'handover';
  readonly receiverId: string;
}

interface OtherAct extends ActBase {
  readonly action: Exclude<CaseAction, 'settle' | 'handover'>;
}

/** What a person does to a case. */
export type Act = Settling | HandingOver | OtherAct;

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
    const to = act.action === 'handover' ? ` to ${stored.owner.id}` : '';
    this.logger.log(`${act.user.id} ${ACTION_WORDS[act.action]} ${stored.id}${to}`);
    return stored;
  }

  private async actLocked(tx: Tx, seen: StoredCase, act: Act): Promise<StoredCase> {
    const { action, user, now, note } = act;
    const stored = await this.cases.lock(tx, seen.id, teamSeenBy(user));
    if (!stored) throw await this.cases.notFound(tx, seen.id, user);

    const to =
      act.action === 'handover' ? await this.findReceiver(tx, stored, act.receiverId, user) : null;
    // By the case as the sender could know it: who meets a handover is told so, and not that the case
    // is somebody else's. Whatever they have missed, except approvals, is refused next (D36).
    const refusal = refusalOf(seen, action, user);
    if (refusal) {
      this.logger.warn(`${user.id} may not ${INFINITIVES[action]} ${stored.id}`);
      throw refusal;
    }
    const missed = stored.events.slice(seen.events.length);
    if (missed[0] && !mayFollow(stored, action, missed)) throw overtaken(missed[0], user);
    const approvals = approvalsOf(stored);
    const missing = approvalsNeeded(stored.amount) - approvals.length;
    const status = nextStatus(stored.status, action, missing);
    if (!status) throw invalidState(stored.status, action);
    if (action === 'approve' && approvals.some(({ by }) => by.id === user.id)) {
      this.logger.warn(`${user.id} may not approve ${stored.id} again`);
      throw alreadyApproved();
    }
    if (to) this.requireNewOwner(stored, to, user);
    if (action === 'approve') {
      const trade = await this.trades.lockForTrade(tx, stored);
      await this.trades.requirePossible(tx, trade, now, stored.id);
    }
    const change = { type: EVENT_OF[action], at: now, by: user, note, to };
    if (act.action !== 'settle') {
      return this.cases.append(tx, stored, { ...change, status, amount: null });
    }
    // From the locked case, because what is left may have changed since it was first read.
    const settled = settlementOf(stored.amount, stored.settledAmount, act.amount);
    if (!settled) throw tooLarge(stored);
    return this.cases.append(tx, stored, { ...change, ...settled });
  }

  /** The person who is to receive the case. Whoever could not work on it is answered as nobody. */
  private async findReceiver(
    tx: Tx,
    { id: caseId, teamId }: StoredCase,
    receiverId: string,
    user: User,
  ): Promise<Person> {
    const receiver = await tx.orm.public.User.where({ id: receiverId, teamId })
      .where((person) => person.role.in(['TRADER', 'APPROVER']))
      .select('id', 'name')
      .first();
    if (receiver) return receiver;
    // Without what was sent, which could forge a line of the log
    this.logger.warn(`${user.id} may not hand over ${caseId} to somebody outside the team`);
    throw new ApiError(
      'NOT_FOUND',
      'This person is not a trader or an approver of your team. Please choose somebody else.',
    );
  }

  /** Refuses a receiver who has the case already, or who has decided on it (decision D36). */
  private requireNewOwner(c: StoredCase, to: Person, user: User): void {
    const isSelf = to.id === user.id;
    if (c.owner.id === to.id) {
      throw new ApiError(
        'ALREADY_OWNER',
        `${isSelf ? 'You own' : `${to.name} owns`} this case already. Please choose somebody else.`,
      );
    }
    if (approvalsOf(c).some(({ by }) => by.id === to.id)) {
      this.logger.warn(`${user.id} may not hand over ${c.id} to ${to.id}, who has approved it`);
      throw new ApiError(
        'HAS_APPROVED',
        `${isSelf ? 'You have' : `${to.name} has`} approved this case and so cannot become its owner. ` +
          'Please choose somebody else.',
      );
    }
  }
}

/** Why the person may not do this, going by whose case it is; the route has checked the role. */
function refusalOf(c: StoredCase, action: CaseAction, user: User): ApiError | null {
  switch (action) {
    case 'approve':
    case 'reject':
      if (!ownersOf(c).some(({ id }) => id === user.id)) return null;
      return new ApiError(
        'OWN_CASE',
        'You own this case or have owned it before. ' +
          `It can only be ${ACTION_WORDS[action]} by an approver who has never owned it.`,
      );
    case 'cancel':
    case 'handover':
      if (c.owner.id === user.id || user.role === 'APPROVER') return null;
      return new ApiError(
        'FORBIDDEN',
        `Only ${c.owner.name}, who owns this case, or an approver can ` +
          `${action === 'cancel' ? 'cancel it' : 'hand it over'}. Please ask one of them.`,
      );
    case 'settle':
      return null;
  }
}

function invalidState(status: CaseStatus, action: CaseAction): ApiError {
  return new ApiError(
    'INVALID_STATE',
    `This case is ${STATUS_WORDS[status]}, so it cannot be ${ACTION_WORDS[action]}. ` +
      'Its history shows what happened.',
  );
}

function tooLarge({ amount, settledAmount, currency }: StoredCase): ApiError {
  const left = formatHundredths(amount - settledAmount).replaceAll(/\B(?=(?:\d{3})+\.)/g, ',');
  return new ApiError(
    'SETTLEMENT_TOO_LARGE',
    `Only ${left} ${currency} of this case is left to settle. Please enter that amount or less.`,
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
