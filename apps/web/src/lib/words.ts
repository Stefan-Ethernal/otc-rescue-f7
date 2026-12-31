import type { CaseStatus, Desk, IneligibilityReason, Role } from '@otc/contract';
import { ApiFailure, NetworkFailure } from './api';
import { formatMoney } from './format';

export const statusWords: Record<CaseStatus, string> = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Approved',
  PARTIALLY_SETTLED: 'Partly settled',
  REJECTED: 'Rejected',
  SETTLED: 'Settled',
  CANCELLED: 'Cancelled',
};

export const roleWords: Record<Role, string> = {
  TRADER: 'Trader',
  APPROVER: 'Approver',
  ADMIN: 'Administrator',
};

const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const regions = new Intl.DisplayNames('en-GB', { type: 'region' });

/** The name of the country: `Germany` for `DE`. A code that no country has stays as it is. */
export function jurisdictionName(code: string): string {
  const name = regions.of(code);
  return name === undefined || name === 'Unknown Region' ? code : name;
}

/** `Europe/Berlin` as people say it: `Berlin time`. */
export function zoneWords(timezone: string): string {
  const city = timezone.split('/').at(-1) ?? timezone;
  return `${city.replaceAll('_', ' ')} time`;
}

/** Why the desk cannot take the trade, as a sentence. */
export function reasonWords(
  reason: IneligibilityReason,
  desk: Desk,
  trade: { currency: string; jurisdiction: string },
): string {
  switch (reason) {
    case 'AMOUNT_BELOW_MIN':
      return `The amount is below the desk's minimum of ${formatMoney(desk.min, trade.currency)}.`;
    case 'AMOUNT_ABOVE_MAX':
      return `The amount is above the desk's maximum of ${formatMoney(desk.max, trade.currency)}.`;
    case 'CURRENCY_NOT_SUPPORTED':
      return `The desk does not trade in ${trade.currency}, only in ${list.format(desk.currencies.toSorted())}.`;
    case 'JURISDICTION_OUTSIDE_PERIMETER':
      return `The desk does not take clients from this jurisdiction (${jurisdictionName(trade.jurisdiction)}).`;
    case 'NO_AGREEMENT':
      return `We have no agreement with ${desk.name}.`;
    case 'PAST_CUTOFF':
      return `The desk is closed now. It takes trades Monday to Friday before ${desk.cutoff}, ${zoneWords(desk.timezone)}.`;
    case 'OPEN_LIMIT_REACHED':
      // A rule, also true when the other team has nothing there: nobody may learn whether it has.
      return (
        `With this trade, the open cases in ${trade.currency} of both teams at the desk would exceed its limit of ${formatMoney(desk.openLimit, trade.currency)}. ` +
        'The desk counts both teams together. You see only the cases of your own team: cases of the other team would not be in your list.'
      );
  }
}

/** What went wrong and what to do, whatever was thrown. */
export function failureWords(error: unknown): string {
  // Both carry a message for the person at the screen; any other error is a mistake of ours.
  if (error instanceof ApiFailure || error instanceof NetworkFailure) return error.message;
  return 'Something went wrong on this page. Reload it and try again.';
}

const teamNames = new Map([
  ['team-north', 'North'],
  ['team-south', 'South'],
]);

/** The API gives only the id of a team. An unknown one is shown as it is. */
export function teamName(teamId: string): string {
  return teamNames.get(teamId) ?? teamId;
}
