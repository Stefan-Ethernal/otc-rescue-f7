import { DateTime } from 'luxon';

/** Gives the current time of a request. */
export type Clock = () => Date;

const FORM =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** The value of `X-As-Of` to the millisecond, or `null` when it is not a time (decision D1). */
export function parseAsOf(text: string): Date | null {
  if (!FORM.test(text)) return null;
  const toTheMillisecond = text.replace(/(\.\d{3})\d+/, '$1');
  const time = DateTime.fromISO(toTheMillisecond, { zone: 'utc' });
  return time.isValid && time.year >= 1 && time.year <= 9999 ? time.toJSDate() : null;
}
