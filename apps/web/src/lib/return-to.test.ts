import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './return-to';

describe('returnTo is judged as the browser reads it', () => {
  it.each([
    null,
    '',
    'cases',
    '//evil.example',
    'https://evil.example',
    String.raw`/\evil.example`,
    '/\t/evil.example',
    '/.//evil.example',
    '/cases/..//evil.example',
    'javascript:alert(1)',
    '/sign-in',
    '/Sign-In/',
    '/cases/../sign-in',
    '/sign-in?returnTo=%2Fcases',
    '/api/cases/export',
    '/API',
    '/assets/index.js',
  ])('%j leads to the cases', (raw) => {
    expect(safeReturnTo(raw)).toBe('/cases');
  });

  it.each(['/cases?q=a%26b#x', '/cases/case-0007?x=1', '/cases/new', '/clients', '/import'])(
    '%j is kept whole',
    (raw) => {
      expect(safeReturnTo(raw)).toBe(raw);
    },
  );
});
