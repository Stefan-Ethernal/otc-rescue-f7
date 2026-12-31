/** The JSON of the API, as `spec/api.md` describes it. Types only: there is no runtime code here. */

export type Role = 'TRADER' | 'APPROVER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** `null` for an administrator. */
  teamId: string | null;
}

export interface Client {
  id: string;
  name: string;
  jurisdiction: string;
  /** A day, `YYYY-MM-DD`; consent is valid through the whole of it, in UTC. */
  consentExpiresOn: string;
  teamId: string;
  consentValid: boolean;
}

export interface FeeTier {
  upTo: string;
  feePct: string;
}

/** Money and percentages are strings with two decimals. */
export interface Desk {
  id: string;
  name: string;
  min: string;
  max: string;
  currencies: string[];
  /** The jurisdictions whose clients the desk takes. */
  perimeter: string[];
  /** The first tier whose `upTo` is at least the amount gives the fee. */
  feeTiers: FeeTier[];
  hasAgreement: boolean;
  /** An IANA name such as `Europe/Berlin`. */
  timezone: string;
  /** `HH:mm` in the timezone of the desk. */
  cutoff: string;
  openLimit: string;
}

export type Side = 'BUY' | 'SELL';
export type Asset = 'BTC' | 'ETH' | 'USDC';

export interface TradeRequest {
  clientId: string;
  side: Side;
  asset: Asset;
  /** Three capital letters. */
  currency: string;
  /** Money in major units: up to 12 digits and up to two decimals. */
  amount: string;
}

export interface CreateCaseRequest extends TradeRequest {
  deskId: string;
  /** A UUID that the caller makes once per confirmation. */
  requestId: string;
}

export type IneligibilityReason =
  | 'AMOUNT_BELOW_MIN'
  | 'AMOUNT_ABOVE_MAX'
  | 'CURRENCY_NOT_SUPPORTED'
  | 'JURISDICTION_OUTSIDE_PERIMETER'
  | 'NO_AGREEMENT'
  | 'PAST_CUTOFF'
  | 'OPEN_LIMIT_REACHED';

export interface EligibleDesk {
  deskId: string;
  deskName: string;
  feePct: string;
  feeAmount: string;
}

export interface IneligibleDesk {
  deskId: string;
  deskName: string;
  reasons: IneligibilityReason[];
}

export interface Eligibility {
  /** ISO 8601 in UTC. */
  asOf: string;
  eligible: EligibleDesk[];
  ineligible: IneligibleDesk[];
}

export type CaseStatus =
  'PENDING' | 'APPROVED' | 'PARTIALLY_SETTLED' | 'REJECTED' | 'SETTLED' | 'CANCELLED';
export type CaseEventType =
  'CREATED' | 'APPROVED' | 'REJECTED' | 'SETTLED' | 'CANCELLED' | 'HANDED_OVER';

export interface Person {
  id: string;
  name: string;
}

/** Somebody of the own team. */
export interface TeamMember {
  id: string;
  name: string;
  role: Role;
}

export interface HandoverRequest {
  /** Who receives the case. */
  userId: string;
  note?: string | null;
}

export interface CaseEvent {
  type: CaseEventType;
  /** ISO 8601 in UTC. */
  at: string;
  by: Person;
  /** The reason, the reference, or what was written with a handover. */
  note: string | null;
}

/** The event `APPROVED` of the history, as the list shows it too. */
export interface Approval {
  by: Person;
  /** ISO 8601 in UTC. */
  at: string;
}

/** The event `SETTLED` of the history, as the list shows it too, with what it settled. */
export interface Settlement {
  amount: string;
  reference: string;
  /** ISO 8601 in UTC. */
  at: string;
  by: Person;
}

export interface Case {
  id: string;
  status: CaseStatus;
  teamId: string;
  clientId: string;
  clientName: string;
  side: Side;
  asset: Asset;
  currency: string;
  /** Money and percentages have exactly two decimals. */
  amount: string;
  /** By the amount alone, whatever the case went through. */
  approvalsNeeded: 0 | 1 | 2;
  /** In the order in which they were given. */
  approvals: Approval[];
  /** The sum of the settlements. */
  settledAmount: string;
  /** In the order in which they were made. */
  settlements: Settlement[];
  deskId: string;
  deskName: string;
  feePct: string;
  feeAmount: string;
  /** ISO 8601 in UTC. */
  createdAt: string;
  createdBy: Person;
  /** The creator, or who received the case last. */
  owner: Person;
  /**
   * Everybody who owned it before, in order, the creator first; empty without a handover. The nth event
   * `HANDED_OVER` leads from the nth to the next of `[...previousOwners, owner]`.
   */
  previousOwners: Person[];
  /** Oldest first. */
  events: CaseEvent[];
}

export type CaseSummary = Omit<Case, 'events'>;

export interface CasePage {
  items: CaseSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ImportResult {
  created: number;
  updated: number;
}

export interface ImportLineError {
  /** The header is line 1. */
  line: number;
  message: string;
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_SIGNED_IN'
  | 'WRONG_CREDENTIALS'
  | 'FORBIDDEN'
  | 'OWN_CASE'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'ALREADY_APPROVED'
  | 'ALREADY_OWNER'
  | 'CONSENT_EXPIRED'
  | 'DESK_INELIGIBLE'
  | 'SETTLEMENT_TOO_LARGE'
  | 'HAS_APPROVED'
  | 'IMPORT_INVALID'
  | 'TOO_MANY_ATTEMPTS';

export interface ErrorBody {
  code: ErrorCode;
  /** For a person. */
  message: string;
  /** `{ reasons }` for `DESK_INELIGIBLE`, `{ errors }` for `IMPORT_INVALID`. */
  details?: unknown;
}
