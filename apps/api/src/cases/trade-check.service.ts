import { Injectable, Logger } from '@nestjs/common';
import type { Eligibility, IneligibilityReason, User } from '@otc/contract';
import { z } from 'zod';
import type { Db, Tx } from '../db/db.js';
import { DbService } from '../db/db.service.js';
import { isConsentValid } from '../domain/consent.js';
import { type Assessment, assessDesk, type DeskRules } from '../domain/desk-rules.js';
import { formatHundredths, toHundredths } from '../domain/money.js';
import { byName } from '../domain/names.js';
import { ApiError } from '../http/api-error.js';
import { teamSeenBy } from './case-store.js';

interface TradeSize {
  readonly currency: string;
  /** In hundredths. */
  readonly amount: bigint;
}

export interface CheckedTrade extends TradeSize {
  readonly clientId: string;
  readonly deskId: string;
}

export interface TradingClient {
  readonly id: string;
  readonly name: string;
  readonly jurisdiction: string;
  readonly consentExpiresOn: string;
  readonly teamId: string;
}

export interface TradingDesk {
  readonly id: string;
  readonly name: string;
  readonly rules: DeskRules;
}

/** A trade whose desk and client nobody else can change until the transaction ends. */
export interface LockedTrade extends CheckedTrade {
  readonly desk: TradingDesk;
  readonly client: TradingClient;
}

type DeskRow = NonNullable<Awaited<ReturnType<Db['orm']['public']['Desk']['first']>>>;

/** Worded to follow the name of the desk and "cannot take this trade: ". */
const REASON_WORDS: Readonly<Record<IneligibilityReason, string>> = {
  AMOUNT_BELOW_MIN: 'the amount is below its minimum',
  AMOUNT_ABOVE_MAX: 'the amount is above its maximum',
  CURRENCY_NOT_SUPPORTED: 'it does not trade in this currency',
  JURISDICTION_OUTSIDE_PERIMETER: 'it does not take clients from this jurisdiction',
  NO_AGREEMENT: 'we have no agreement with it',
  PAST_CUTOFF: 'it is closed at this time',
  // A rule, also true when the other team has nothing there: nobody may learn whether it has (D33).
  OPEN_LIMIT_REACHED:
    'the open cases of both teams in this currency would exceed its limit, and you see only those of your own team',
};

const hundredths = z.string().transform(toHundredths);
const feeTiers = z.array(z.object({ upTo: hundredths, feePct: hundredths }));

/** Judges whether a client may trade and which desk can take the trade. */
@Injectable()
export class TradeCheckService {
  private readonly logger = new Logger(TradeCheckService.name);

  constructor(private readonly database: DbService) {}

  /** A client that the person may see. Only the log tells when it is one of another team. */
  async requireClient(clientId: string, user: User): Promise<TradingClient> {
    const teamId = teamSeenBy(user);
    const client = await this.database.db.orm.public.Client.first({ id: clientId });
    if (!client) throw noSuchClient();
    if (teamId !== null && client.teamId !== teamId) {
      const requested = JSON.stringify(clientId);
      this.logger.warn(`${user.id} was refused ${requested}, a client of another team`);
      throw noSuchClient();
    }
    return client;
  }

  /** What every desk says to the trade. It locks nothing: creating a case checks again. */
  async assessAll(client: TradingClient, trade: TradeSize, now: Date): Promise<Eligibility> {
    requireConsent(client, now);
    const { db } = this.database;
    const [rows, open] = await Promise.all([
      db.orm.public.Desk.all(),
      openAmounts(db, trade.currency),
    ]);

    const assessed = rows
      .map(toTradingDesk)
      .toSorted(byName)
      .map((desk) => ({ desk, assessment: assess(desk, client, trade, open, now) }));
    // Sorting keeps the order by name where the fee is the same.
    const eligible = assessed
      .flatMap(({ desk, assessment }) => (assessment.eligible ? [{ desk, ...assessment }] : []))
      .toSorted((a, b) => Number(a.feePct - b.feePct))
      .map(({ desk, feePct, feeAmount }) => ({
        deskId: desk.id,
        deskName: desk.name,
        feePct: formatHundredths(feePct),
        feeAmount: formatHundredths(feeAmount),
      }));
    const ineligible = assessed.flatMap(({ desk, assessment }) =>
      assessment.eligible
        ? []
        : [{ deskId: desk.id, deskName: desk.name, reasons: [...assessment.reasons] }],
    );
    return { asOf: now.toISOString(), eligible, ineligible };
  }

  /**
   * Locks the desk and then the client, in the order of decision D13. The caller has already made
   * sure that the client is one of their team.
   */
  async lockForTrade(tx: Tx, trade: CheckedTrade): Promise<LockedTrade> {
    const { Desk, Client } = tx.orm.public;
    const desk = await Desk.where({ id: trade.deskId }).forUpdate().first();
    if (!desk) {
      throw new ApiError('NOT_FOUND', 'This desk does not exist. Please choose another one.');
    }
    const client = await Client.where({ id: trade.clientId }).forShare().first();
    if (!client) throw noSuchClient();
    return { ...trade, desk: toTradingDesk(desk), client };
  }

  /**
   * The fee of the trade, or an `ApiError` that says why it cannot be done now. `exceptCaseId` is a
   * case that stands for this very trade, so that it does not count twice.
   */
  async requirePossible(
    tx: Tx,
    trade: LockedTrade,
    now: Date,
    exceptCaseId?: string,
  ): Promise<{ feePct: bigint; feeAmount: bigint }> {
    const { desk, client } = trade;
    requireConsent(client, now);
    const open = await openAmounts(tx, trade.currency, exceptCaseId);
    const assessment = assess(desk, client, trade, open, now);
    if (assessment.eligible) {
      return { feePct: assessment.feePct, feeAmount: assessment.feeAmount };
    }
    const { reasons } = assessment;
    const why = reasons.map((reason) => REASON_WORDS[reason]).join('; ');
    throw new ApiError('DESK_INELIGIBLE', `${desk.name} cannot take this trade: ${why}.`, {
      reasons,
    });
  }
}

function noSuchClient(): ApiError {
  return new ApiError('NOT_FOUND', 'This client does not exist. Please choose another one.');
}

function requireConsent({ name, consentExpiresOn }: TradingClient, now: Date): void {
  if (isConsentValid(consentExpiresOn, now)) return;
  throw new ApiError(
    'CONSENT_EXPIRED',
    `The consent of ${name} was valid until ${consentExpiresOn}. ` +
      'Nothing can be requested for this client until it is renewed.',
  );
}

function toTradingDesk(row: DeskRow): TradingDesk {
  const { id, name, currencies, perimeter, hasAgreement, timezone, cutoff } = row;
  const rules = {
    min: toHundredths(row.min),
    max: toHundredths(row.max),
    openLimit: toHundredths(row.openLimit),
    feeTiers: feeTiers.parse(row.feeTiers),
    currencies,
    perimeter,
    hasAgreement,
    timezone,
    cutoff,
  };
  return { id, name, rules };
}

function assess(
  desk: TradingDesk,
  client: TradingClient,
  { amount, currency }: TradeSize,
  open: ReadonlyMap<string, bigint>,
  now: Date,
): Assessment {
  return assessDesk(desk.rules, {
    amount,
    currency,
    jurisdiction: client.jurisdiction,
    openWithoutThis: open.get(desk.id) ?? 0n,
    now,
  });
}

/**
 * What is left to settle of the open cases in the currency, of both teams, by the id of the desk
 * (decision D27).
 */
async function openAmounts(
  on: Db | Tx,
  currency: string,
  exceptCaseId = '',
): Promise<ReadonlyMap<string, bigint>> {
  const rows = await on.query(
    on.raw.sql`
      SELECT "deskId", sum(amount - "settledAmount")::numeric(30, 2) AS total FROM "case"
      WHERE currency = ${currency} AND status IN ('PENDING', 'APPROVED', 'PARTIALLY_SETTLED')
        AND id <> ${exceptCaseId}
      GROUP BY "deskId"
    `
      .returnsRow({ deskId: 'pg/text@1', total: 'pg/numeric@1' })
      .build(),
  );
  return new Map(rows.map(({ deskId, total }) => [deskId, toHundredths(total)]));
}
