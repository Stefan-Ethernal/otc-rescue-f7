/** Money and percentages are whole hundredths: cents, and hundredths of a percent. */

const AMOUNT = /^\d{1,12}(?:\.\d{1,2})?$/;
const DECIMAL = /^(\d+)(?:\.(\d{1,2}))?$/;

/** Reads an amount as a request may write it; `null` when it is not one. */
export function parseAmount(text: string): bigint | null {
  if (!AMOUNT.test(text)) return null;
  const amount = toHundredths(text);
  return amount > 0n ? amount : null;
}

/** Reads a decimal from the database, which may be zero or a sum of any length. */
export function toHundredths(text: string): bigint {
  const [, whole, fraction = ''] = DECIMAL.exec(text) ?? [];
  if (whole === undefined) {
    throw new Error(`${JSON.stringify(text)} is not a decimal with up to two places`);
  }
  return BigInt(whole + fraction.padEnd(2, '0'));
}

export function formatHundredths(value: bigint): string {
  const digits = value.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** The fee on an amount, rounded half up to a cent. */
export function feeOf(amount: bigint, pct: bigint): bigint {
  return (amount * pct + 5_000n) / 10_000n;
}
