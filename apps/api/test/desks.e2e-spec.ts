import type { Desk } from '@otc/contract';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEED_FILE } from '../src/db/seed-file.js';
import { startTestApp, type TestApp } from './support/test-app.js';

const BY_NAME = [
  'Ironwood Settlement',
  'Larkspur Trading House',
  'Quarry Lane Markets',
  'Saltmarsh Brokerage',
  'Tidewater Exchange',
];

describe('desks (e2e)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(() => app?.close());

  it('the desks are those of the seed', async () => {
    const { desks } = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as { desks: Desk[] };
    const expected = BY_NAME.map((name) => desks.find((desk) => desk.name === name));

    for (const person of ['user-nora', 'user-sofia', 'user-adam']) {
      const response = await (await app.as(person)).get('/api/desks');
      expect(response.status, `${person}`).toBe(200);
      expect(response.body, `${person}`).toEqual(expected);
    }
  });
});
