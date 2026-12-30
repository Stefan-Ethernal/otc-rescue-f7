import type { Client } from '@otc/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApp, TEST_TIME, type TestApp } from './support/test-app.js';

const NORTH = [
  'Alder Quay Group',
  'Bramble & Finch',
  'Copperfield Assets',
  'Dunmore Reserve',
  'Glenrowan AG',
  'Jessamine Energy',
  'Larch & Lowe',
];
const SOUTH = [
  'Eastmoor Foundation',
  'Foxglove Industries',
  'Hollis Park Group',
  'Isolde Shipping',
  'Kestrel Maritime',
];

describe('clients (e2e)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(() => app.reset());
  afterAll(() => app?.close());

  async function clientsOf(userId: string): Promise<Client[]> {
    const response = await (await app.as(userId)).get('/api/clients');
    expect(response.status, `${userId}`).toBe(200);
    return response.body as Client[];
  }

  async function namesFor(userId: string): Promise<string[]> {
    return (await clientsOf(userId)).map(({ name }) => name);
  }

  it('everybody sees the clients they may see', async () => {
    expect(await namesFor('user-nora')).toEqual(NORTH);
    expect(await namesFor('user-sami')).toEqual(SOUTH);
    expect(await namesFor('user-adam')).toEqual([...NORTH, ...SOUTH].toSorted());

    const [alder] = await clientsOf('user-nora');
    expect(alder).toEqual({
      id: 'client-01',
      name: 'Alder Quay Group',
      jurisdiction: 'DE',
      consentExpiresOn: '2028-12-31',
      teamId: 'team-north',
      consentValid: true,
    });
  });

  it('consentValid follows the time of the request', async () => {
    const nora = await app.as('user-nora', '2027-03-11T00:00:00Z');
    for (const [asOf, valid] of [
      ['2027-03-10T23:59:59.999Z', true],
      ['2027-03-11T00:00:00.000Z', false],
      ['2027-03-11T01:59:59.999+02:00', true],
      ['2027-03-10T19:00:00.000-05:00', false],
    ] as const) {
      const response = await nora.get('/api/clients').set('X-As-Of', asOf);
      expect(response.status, `${asOf}`).toBe(200);
      const bramble = (response.body as Client[]).find(({ id }) => id === 'client-02');
      expect(bramble, `${asOf}`).toMatchObject({
        name: 'Bramble & Finch',
        consentExpiresOn: '2027-03-10',
        consentValid: valid,
      });
    }
  });

  it('reading needs a session and keeps to the team', async () => {
    for (const path of ['/api/desks', '/api/clients']) {
      const nobody = await app.http().get(path).set('X-As-Of', TEST_TIME);
      expect(nobody.status, `${path}`).toBe(401);
      expect(nobody.body).toMatchObject({ code: 'NOT_SIGNED_IN' });
    }

    expect(await namesFor('user-nadia')).toEqual(NORTH);
    expect(await namesFor('user-sofia')).toEqual(SOUTH);
  });

  it('a person without a team sees no clients', async () => {
    const nora = await app.as('user-nora');
    await app.db.orm.public.User.where({ id: 'user-nora' }).updateFirst({ teamId: null });

    const response = await nora.get('/api/clients');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      code: 'INTERNAL_ERROR',
      message: expect.any(String) as unknown,
    });
    expect(response.text).not.toContain('client-');
  });
});
