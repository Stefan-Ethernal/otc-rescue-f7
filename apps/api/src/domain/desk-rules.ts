import type { IneligibilityReason } from '@otc/contract';
import { DateTime } from 'luxon';
import { feeOf } from './money.js';

/** The rules of a desk; every amount and percentage in hundredths. */
export interface DeskRules {
  readonly min: bigint;
  readonly max: bigint;
  readonly openLimit: bigint;
  readonly currencies: readonly string[];
  readonly perimeter: readonly string[];
  readonly feeTiers: readonly { readonly upTo: bigint; readonly feePct: bigint }[];
  readonly hasAgreement: boolean;
  /** An IANA name such as `Europe/Berlin`. */
  readonly timezone: string;
  /** `HH:mm` in the timezone of the desk. */
  readonly cutoff: string;
}

export interface TradeFacts {
  readonly amount: bigint;
  readonly currency: string;
  /** That of the client. */
  readonly jurisdiction: string;
  /** The sum of the desk's other open cases in this currency, of both teams. */
  readonly openWithoutThis: bigint;
  readonly now: Date;
}

export type Assessment =
  | { readonly eligible: true; readonly feePct: bigint; readonly feeAmount: bigint }
  | { readonly eligible: false; readonly reasons: readonly IneligibilityReason[] };

/** Above the first, a case needs an approval; above the second, those of two people. */
const ONE_APPROVAL_ABOVE = 500_000_00n;
const TWO_APPROVALS_ABOVE = 1_500_000_00n;
const SATURDAY = 6;

/** Whether the desk can take the trade: at what fee, or every reason why not. */
export function assessDesk(desk: DeskRules, trade: TradeFacts): Assessment {
  const reasons = reasonsAgainst(desk, trade);
  if (reasons.length > 0) return { eligible: false, reasons };

  const feePct = feePctFor(desk, trade.amount);
  return { eligible: true, feePct, feeAmount: feeOf(trade.amount, feePct) };
}

/** By the amount alone, so an older case needs as many as a new one (decision D22). */
export function approvalsNeeded(amount: bigint): 0 | 1 | 2 {
  if (amount > TWO_APPROVALS_ABOVE) return 2;
  return amount > ONE_APPROVAL_ABOVE ? 1 : 0;
}

/** In the order in which the product lists them. */
function reasonsAgainst(desk: DeskRules, trade: TradeFacts): IneligibilityReason[] {
  const reasons: IneligibilityReason[] = [];
  if (trade.amount < desk.min) reasons.push('AMOUNT_BELOW_MIN');
  if (trade.amount > desk.max) reasons.push('AMOUNT_ABOVE_MAX');
  if (!desk.currencies.includes(trade.currency)) reasons.push('CURRENCY_NOT_SUPPORTED');
  if (!desk.perimeter.includes(trade.jurisdiction)) reasons.push('JURISDICTION_OUTSIDE_PERIMETER');
  if (!desk.hasAgreement) reasons.push('NO_AGREEMENT');
  if (isClosed(desk, trade.now)) reasons.push('PAST_CUTOFF');
  if (trade.openWithoutThis + trade.amount > desk.openLimit) reasons.push('OPEN_LIMIT_REACHED');
  return reasons;
}

function isClosed(desk: DeskRules, now: Date): boolean {
  const local = DateTime.fromJSDate(now, { zone: desk.timezone });
  if (!local.isValid) throw new Error(`No local time in the timezone ${desk.timezone}`);
  return local.weekday >= SATURDAY || local.toFormat('HH:mm') >= desk.cutoff;
}

/** The first tier that reaches the amount applies to the whole of it. */
function feePctFor(desk: DeskRules, amount: bigint): bigint {
  const tier = desk.feeTiers.find(({ upTo }) => amount <= upTo);
  if (!tier) throw new Error(`The desk has no fee tier for an amount of ${amount} hundredths`);
  return tier.feePct;
}
