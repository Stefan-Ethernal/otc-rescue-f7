import type { ErrorCode } from '@otc/contract';

const STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  NOT_SIGNED_IN: 401,
  WRONG_CREDENTIALS: 401,
  FORBIDDEN: 403,
  OWN_CASE: 403,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  ALREADY_APPROVED: 409,
  ALREADY_OWNER: 409,
  CONSENT_EXPIRED: 422,
  DESK_INELIGIBLE: 422,
  SETTLEMENT_TOO_LARGE: 422,
  HAS_APPROVED: 422,
  IMPORT_INVALID: 422,
  TOO_MANY_ATTEMPTS: 429,
};

/** A request that is refused for a reason of the contract. The message is for a person. */
export class ApiError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = STATUS[code];
  }
}
