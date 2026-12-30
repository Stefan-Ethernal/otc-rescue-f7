import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { queryValue, text } from './schemas.js';

describe('text', () => {
  it('a text is measured in code points', () => {
    const three = text(3);
    for (const value of ['a', 'abc', '😀😀😀', ' a ']) {
      expect(three.safeParse(value)).toEqual({ success: true, data: value });
    }
    for (const value of ['', 'abcd', '😀😀😀😀', '   ', '\t\n', '\u00a0', 'a\u0000', 1, null]) {
      expect(three.safeParse(value).success, `${JSON.stringify(value)}`).toBe(false);
    }
  });
});

describe('queryValue', () => {
  it('one query parameter follows D5', () => {
    const query = z.object({ side: queryValue(z.enum(['BUY', 'SELL'])) });

    expect(query.parse({}).side).toBeUndefined();
    expect(query.parse({ side: '' }).side).toBeUndefined();
    expect(query.parse({ side: 'BUY' }).side).toBe('BUY');
    expect(query.parse({ side: 'BUY', other: ['1', '2'] })).toEqual({ side: 'BUY' });
    for (const side of [['BUY', 'BUY'], ['', ''], 'buy']) {
      expect(query.safeParse({ side }).success, `${JSON.stringify(side)}`).toBe(false);
    }
  });
});
