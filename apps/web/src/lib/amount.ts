import { formatMoney } from './format';

export type AmountReading =
  /** With exactly two decimals, as the API answers it. */
  | { readonly ok: true; readonly amount: string }
  /** What is wrong and what to write, as a sentence. */
  | { readonly ok: false; readonly problem: string };

const MAX_DIGITS = 12;
/** Up to the first nobody has to agree, up to the second one approver. */
const APPROVAL_LIMITS = ['500000.00', '1500000.00'] as const;

/** The spaces that a spreadsheet or a web page puts between thousands. */
const WIDE_SPACES = /[\u00a0\u2009\u202f]/g;

/** Digits, or groups of three with one kind of mark between them; then perhaps the decimals. */
const AMOUNT = /^(\d+|\d{1,3}([, ])\d{3}(?:\2\d{3})*)(?:\.(\d+))?$/;

/** Reads what a person typed. What could mean two things is refused, never guessed. */
export function readAmount(typed: string): AmountReading {
  const text = typed.replace(WIDE_SPACES, ' ').trim();
  if (text === '') return problem('Enter the amount.');
  if (/[^\d., ]/.test(text)) {
    return problem('Write only digits, like 1,000,000.50, and no currency.');
  }
  const [, grouped, , decimals = ''] = AMOUNT.exec(text) ?? [];
  const whole = grouped?.replace(/[, ]/g, '');
  if (whole === undefined || /^0\d/.test(whole)) {
    return problem(
      'This amount is not clear. Commas or spaces go between thousands, and a point before the decimals: 1,000,000.50.',
    );
  }
  if (decimals.length > 2) {
    return problem(
      'An amount has at most two digits after the point. For thousands use a comma: 12,000.',
    );
  }
  if (whole.length > MAX_DIGITS) {
    return problem(`An amount has at most ${MAX_DIGITS} digits before the point.`);
  }
  const amount = `${whole}.${decimals.padEnd(2, '0')}`;
  if (hundredths(amount) === 0n) return problem('The amount must be more than zero.');
  return { ok: true, amount };
}

function problem(sentence: string): AmountReading {
  return { ok: false, problem: sentence };
}

/** An amount with two decimals, as the API writes it, as a whole number. */
export function hundredths(amount: string): bigint {
  return BigInt(amount.replace('.', ''));
}

/** How many approvers must agree. The API decides; this only says so beforehand. */
export function approvalsNeeded(amount: string): 0 | 1 | 2 {
  const [none, one] = APPROVAL_LIMITS;
  if (hundredths(amount) <= hundredths(none)) return 0;
  return hundredths(amount) <= hundredths(one) ? 1 : 2;
}

/**
 * `500,000.00 EUR`, up to which so many approvals are enough; `500,000.00 in any currency` before one
 * is chosen. A line never ends inside the amount.
 */
export function approvalLimit(approvals: 0 | 1, currency?: string): string {
  const limit = APPROVAL_LIMITS[approvals];
  if (currency === undefined) return `${formatMoney(limit)} in any currency`;
  return formatMoney(limit, currency).replace(' ', '\u00a0');
}
