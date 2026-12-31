import { describe, expect, it } from 'vitest';
import {
  caseFilter,
  casePageQuery,
  containing,
  isLongerThanAnyName,
  offsetOf,
} from './case-list-query.js';

describe('the query of the list', () => {
  it('gives the first 20 cases when it asks for nothing', () => {
    const everything = { page: 1, pageSize: 20 };
    expect(casePageQuery.parse({})).toEqual(everything);
    expect(
      casePageQuery.parse({ status: '', deskId: '', q: '', page: '', pageSize: '', sort: 'id' }),
    ).toEqual(everything);
  });

  it('takes pages as plain digits within their limits', () => {
    expect(casePageQuery.parse({ page: '9007199254740991', pageSize: '100' })).toEqual({
      page: Number.MAX_SAFE_INTEGER,
      pageSize: 100,
    });
    for (const page of ['0', '-1', '1.5', '+1', '1e1', '0x1', ' 1', 'abc', '9007199254740992']) {
      expect(casePageQuery.safeParse({ page }).success, `page ${page}`).toBe(false);
    }
    for (const pageSize of ['0', '101', '2.0', '9'.repeat(400)]) {
      expect(casePageQuery.safeParse({ pageSize }).success, `pageSize ${pageSize}`).toBe(false);
    }
  });

  it('takes one status that a case can have', () => {
    for (const status of ['SETTLED', 'PARTIALLY_SETTLED']) {
      expect(caseFilter.parse({ status })).toEqual({ status });
    }
    for (const status of ['OPEN', 'settled', ['PENDING', 'SETTLED']]) {
      expect(caseFilter.safeParse({ status }).success, `status ${String(status)}`).toBe(false);
    }
  });

  it('takes true or false for the own cases', () => {
    for (const mine of ['true', 'false']) expect(caseFilter.parse({ mine })).toEqual({ mine });
    expect(caseFilter.parse({ mine: '' })).toEqual({});
    for (const mine of ['yes', '1', 'TRUE', ' true', ['true', 'true']]) {
      expect(caseFilter.safeParse({ mine }).success, `mine ${String(mine)}`).toBe(false);
    }
  });

  it('leaves pages out of the filter', () => {
    expect(caseFilter.parse({ q: 'quay', page: 'abc', pageSize: '0' })).toEqual({ q: 'quay' });
  });
});

describe('containing', () => {
  it('makes every wildcard an ordinary character', () => {
    expect(containing('quay')).toBe('%quay%');
    expect(containing(String.raw`50%_Off\ Co`)).toBe(String.raw`%50\%\_Off\\ Co%`);
  });
});

describe('isLongerThanAnyName', () => {
  it('counts 200 characters in code points', () => {
    expect(isLongerThanAnyName(undefined)).toBe(false);
    for (const character of ['a', '𝔸']) {
      expect(isLongerThanAnyName(character.repeat(200)), `${character}`).toBe(false);
      expect(isLongerThanAnyName(character.repeat(201)), `${character}`).toBe(true);
    }
  });

  it('does not count the marks of letters that have a composed form', () => {
    const separate = 'é'.normalize('NFD');
    expect(isLongerThanAnyName(separate.repeat(200))).toBe(false);
    expect(isLongerThanAnyName(separate.repeat(201))).toBe(true);
  });

  it('takes a name as it was typed when its composed form is longer', () => {
    const letter = '\u0958';
    expect(Array.from(letter.normalize('NFC'))).toHaveLength(2);
    expect(isLongerThanAnyName(letter.repeat(200))).toBe(false);
    expect(isLongerThanAnyName(letter.repeat(201))).toBe(true);
  });
});

describe('offsetOf', () => {
  it('counts the cases before a page', () => {
    expect(offsetOf({ page: 1, pageSize: 20 }, 25)).toBe(0);
    expect(offsetOf({ page: 2, pageSize: 20 }, 25)).toBe(20);
    expect(offsetOf({ page: 2, pageSize: 20 }, 21)).toBe(20);
  });

  it('is null after the last page, however far', () => {
    expect(offsetOf({ page: 1, pageSize: 20 }, 0)).toBeNull();
    expect(offsetOf({ page: 2, pageSize: 20 }, 20)).toBeNull();
    expect(offsetOf({ page: Number.MAX_SAFE_INTEGER, pageSize: 100 }, 25)).toBeNull();
  });
});
