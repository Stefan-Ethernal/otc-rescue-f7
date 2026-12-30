import { describe, expect, it } from 'vitest';
import { readConfig } from './config.js';

const DATABASE_URL = 'postgres://otc@localhost:5432/otc';

describe('readConfig', () => {
  it('reads every setting', () => {
    expect(
      readConfig({
        DATABASE_URL,
        PORT: '3101',
        TEST_CLOCK: '1',
        COOKIE_SECURE: '1',
        DB_POOL_MAX: '5',
      }),
    ).toEqual({
      port: 3101,
      databaseUrl: DATABASE_URL,
      testClock: true,
      cookieSecure: true,
      dbPoolMax: 5,
    });
  });

  it('a missing or wrong variable is named', () => {
    expect(() => readConfig({})).toThrow(/DATABASE_URL/);
    expect(() => readConfig({ DATABASE_URL, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => readConfig({ PORT: 'abc' })).toThrow(/DATABASE_URL[^]*PORT/);
  });

  it.each([
    ['PORT', '65536'],
    ['PORT', '0'],
    ['PORT', '-1'],
    ['PORT', '1.5'],
    ['PORT', '3000abc'],
    ['DB_POOL_MAX', '0'],
    ['DB_POOL_MAX', '-1'],
    ['DB_POOL_MAX', 'abc'],
    ['DB_POOL_MAX', '99999999999999999999'],
  ])('a number outside its range is named: %s=%s', (name, value) => {
    expect(() => readConfig({ DATABASE_URL, [name]: value })).toThrow(name);
  });

  it('an empty variable counts as missing', () => {
    expect(readConfig({ DATABASE_URL, PORT: '', DB_POOL_MAX: '' })).toMatchObject({
      port: 3000,
      dbPoolMax: 10,
    });
    expect(() => readConfig({ DATABASE_URL: '' })).toThrow(/DATABASE_URL is missing/);
  });

  it('only 1 turns the test clock on', () => {
    expect(readConfig({ DATABASE_URL, TEST_CLOCK: '1' }).testClock).toBe(true);
    for (const value of ['0', 'true', '', undefined]) {
      expect(readConfig({ DATABASE_URL, TEST_CLOCK: value }).testClock).toBe(false);
    }
  });

  it('only 1 turns the secure cookie on', () => {
    expect(readConfig({ DATABASE_URL, COOKIE_SECURE: '1' }).cookieSecure).toBe(true);
    for (const value of ['0', 'true', '', undefined]) {
      expect(readConfig({ DATABASE_URL, COOKIE_SECURE: value }).cookieSecure).toBe(false);
    }
  });

  it.each(['postgres//otc:hunter2@localhost/otc', 'mysql://otc:hunter2@localhost/otc'])(
    'a wrong variable is named without its value: %s',
    (value) => {
      let message = '';
      try {
        readConfig({ DATABASE_URL: value });
      } catch (error) {
        message = String(error);
      }
      expect(message).toContain('DATABASE_URL');
      expect(message).not.toContain('hunter2');
      expect(message).not.toContain('localhost');
    },
  );
});
