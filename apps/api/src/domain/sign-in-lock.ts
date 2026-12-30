export interface SignInAttempt {
  readonly at: Date;
  readonly succeeded: boolean;
}

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

/**
 * Whether signing in with an address is refused at `now`. The attempts of the address, in the order
 * in which they were stored, are replayed by their time, because requests may carry times in any
 * order.
 */
export function isLocked(attempts: readonly SignInAttempt[], now: Date): boolean {
  const past = attempts
    .filter((attempt) => attempt.at <= now)
    .toSorted((a, b) => a.at.getTime() - b.at.getTime());

  let failures = 0;
  let lockedUntil = -Infinity;
  for (const attempt of past) {
    const at = attempt.at.getTime();
    if (at < lockedUntil) continue;
    failures = attempt.succeeded ? 0 : failures + 1;
    if (failures === MAX_FAILURES) {
      lockedUntil = at + LOCK_MS;
      failures = 0;
    }
  }
  return now.getTime() < lockedUntil;
}
