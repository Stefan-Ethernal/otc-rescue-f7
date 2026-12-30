import { describe, expect, it } from 'vitest';
import { isLocked, type SignInAttempt } from './sign-in-lock.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.parse('2027-03-10T09:00:00Z');

/** A time, in milliseconds after the start. */
const at = (offset: number) => new Date(START + offset);
const failure = (offset: number): SignInAttempt => ({ at: at(offset), succeeded: false });
const success = (offset: number): SignInAttempt => ({ at: at(offset), succeeded: true });
const minutes = (...values: number[]) => values.map((value) => value * MINUTE);

describe('isLocked', () => {
  it('five failures in a row lock for fifteen minutes', () => {
    const four = minutes(0, 1, 2, 3).map(failure);
    const five = [...four, failure(4 * MINUTE)];
    const end = 19 * MINUTE;

    expect(isLocked([], at(0))).toBe(false);
    expect(isLocked(four, at(4 * MINUTE))).toBe(false);
    expect(isLocked(five, at(4 * MINUTE))).toBe(true);
    expect(isLocked(five, at(end - 1))).toBe(true);
    expect(isLocked(five, at(end))).toBe(false);

    const fourMore = [0, 1, 2, 3].map((offset) => failure(end + offset));
    expect(isLocked([...five, ...fourMore], at(end + 4))).toBe(false);
    expect(isLocked([...five, ...fourMore, failure(end + 4)], at(end + 4))).toBe(true);
  });

  it('the lock follows the time of the request', () => {
    const attempts = minutes(4, 0, 3, 1, 2).map(failure);

    expect(isLocked(attempts, at(4 * MINUTE - 1))).toBe(false);
    expect(isLocked(attempts, at(4 * MINUTE))).toBe(true);
    expect(isLocked(attempts, at(19 * MINUTE - 1))).toBe(true);
    expect(isLocked(attempts, at(19 * MINUTE))).toBe(false);
  });

  it('attempts of the same moment count in the order in which they were stored', () => {
    const four = [0, 0, 0, 0].map(failure);

    expect(isLocked([...four, success(0), failure(0)], at(0))).toBe(false);
    expect(isLocked([...four, failure(0), success(0)], at(0))).toBe(true);
  });

  it('only a success outside a lock resets the count', () => {
    const interrupted = [...[0, 1, 2, 3].map(failure), success(4), ...[5, 6, 7, 8].map(failure)];
    expect(isLocked(interrupted, at(8))).toBe(false);

    const daysApart = [0, 1, 2, 3, 4].map((day) => failure(day * DAY));
    expect(isLocked(daysApart, at(4 * DAY))).toBe(true);

    const successInside = [...minutes(0, 1, 2, 3, 4).map(failure), success(5 * MINUTE)];
    expect(isLocked(successInside, at(6 * MINUTE))).toBe(true);
  });
});
