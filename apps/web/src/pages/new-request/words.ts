import type {
  Asset,
  Client,
  Desk,
  IneligibilityReason,
  IneligibleDesk,
  Role,
  Side,
  TradeRequest,
} from '@otc/contract';
import { formatDay, formatMoney } from '../../lib/format';
import { jurisdictionName, zoneWords } from '../../lib/words';
import { approvalLimit, approvalsNeeded } from '../../lib/amount';
import { TWO_BESIDES_YOU } from '../../lib/approval-words';

export const sideWords: Record<Side, string> = { BUY: 'Buy', SELL: 'Sell' };

export const assetWords: Record<Asset, string> = {
  BTC: 'Bitcoin (BTC)',
  ETH: 'Ether (ETH)',
  USDC: 'USD Coin (USDC)',
};

const WAITING =
  'waiting until enough of the open cases at the desk is settled, cancelled or rejected';

const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** `Buy Bitcoin (BTC) for 600,000.00 EUR` */
export function tradeWords({ side, asset, amount, currency }: TradeRequest): string {
  return `${sideWords[side]} ${assetWords[asset]} for ${formatMoney(amount, currency)}`;
}

/** The name and the country, and the number only where another client has the same name. */
export function clientLabel(client: Client, clients: readonly Client[]): string {
  const label = `${client.name}, ${jurisdictionName(client.jurisdiction)}`;
  const hasTwin = clients.some(({ id, name }) => name === client.name && id !== client.id);
  return hasTwin ? `${label}, number ${client.id}` : label;
}

export function consentWords({ consentExpiresOn }: Client): string {
  return (
    `The consent of this client ended on ${formatDay(consentExpiresOn)}, so nothing can be ` +
    'requested for it. Choose another client, or ask an administrator to import the renewed consent.'
  );
}

/** Who has to agree before the trade can go on. */
export function approvalWords(amount: string, currency: string, role: Role): string {
  const needed = approvalsNeeded(amount);
  const limit = approvalLimit(needed === 2 ? 1 : 0, currency === '' ? undefined : currency);
  if (needed === 0) {
    return `No approval is needed up to ${limit}: the case is approved as soon as you confirm it.`;
  }
  if (needed === 2) {
    return role === 'APPROVER'
      ? `The amount is above ${limit}, and you cannot approve your own request. ${TWO_BESIDES_YOU}`
      : `Two different approvers of your team must approve before the trade can go on, because the amount is above ${limit}. If the team has too few approvers, the case waits until it has enough.`;
  }
  return role === 'APPROVER'
    ? `Another approver of your team must agree before the trade can go on, because the amount is above ${limit} and you cannot approve your own request.`
    : `An approver of your team must agree before the trade can go on, because the amount is above ${limit}.`;
}

/** `17:00, Berlin time`: when the desk stops taking trades for the day. */
export function cutoffWords({ cutoff, timezone }: Desk): string {
  return `${cutoff}, ${zoneWords(timezone)}`;
}

/** What the trader could do about a reason; `null` when nothing in this request would help. */
const remedies: Record<IneligibilityReason, string | null> = {
  AMOUNT_BELOW_MIN: 'a larger amount',
  AMOUNT_ABOVE_MAX: 'a smaller amount',
  CURRENCY_NOT_SUPPORTED: 'another currency',
  JURISDICTION_OUTSIDE_PERIMETER: null,
  NO_AGREEMENT: null,
  PAST_CUTOFF: 'searching again while the desk is open',
  OPEN_LIMIT_REACHED: `a smaller amount, or ${WAITING}`,
};

/** Beside a limit of the amount, only what fits both: a full desk alone leaves two ways out. */
function remedyFor(reason: IneligibilityReason, all: readonly IneligibilityReason[]) {
  if (reason !== 'OPEN_LIMIT_REACHED') return remedies[reason];
  if (all.includes('AMOUNT_ABOVE_MAX')) return remedies.AMOUNT_ABOVE_MAX;
  return all.includes('AMOUNT_BELOW_MIN') ? WAITING : remedies.OPEN_LIMIT_REACHED;
}

/** `a larger amount and another currency`, or `null` when the desk is out of reach. */
export function remedyWords({ reasons }: IneligibleDesk): string | null {
  const helps = reasons.map((reason) => remedyFor(reason, reasons)).filter((each) => each !== null);
  return helps.length === reasons.length ? list.format(new Set(helps)) : null;
}
