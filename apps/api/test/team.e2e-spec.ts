import type { ErrorCode, TeamMember } from '@otc/contract';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApp, TEST_TIME, type TestApp } from './support/test-app.js';

const PATH = '/api/team';
const NORTH: TeamMember[] = [
  { id: 'user-nadia', name: 'Nadia Berg', role: 'APPROVER' },
  { id: 'user-niels', name: 'Niels Aro', role: 'TRADER' },
  { id: 'user-noah', name: 'Noah Vance', role: 'APPROVER' },
  { id: 'user-nora', name: 'Nora Lind', role: 'TRADER' },
];
const SOUTH: TeamMember[] = [
  { id: 'user-sami', name: 'Sami Okoye', role: 'TRADER' },
  { id: 'user-selma', name: 'Selma Ruiz', role: 'TRADER' },
  { id: 'user-silas', name: 'Silas Thorn', role: 'APPROVER' },
  { id: 'user-sofia', name: 'Sofia Marsh', role: 'APPROVER' },
];

function expectError(response: Response, status: number, code: ErrorCode | 'INTERNAL_ERROR'): void {
  expect([response.status, response.body]).toEqual([
    status,
    { code, message: expect.stringMatching(/\w.*\.$/) as unknown },
  ]);
}

describe('the people of a team (e2e)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  beforeEach(() => app.reset());
  afterAll(() => app?.close());

  it('the team is listed by name', async () => {
    for (const userId of ['user-nora', 'user-nadia']) {
      const response = await (await app.as(userId)).get(PATH);
      expect([response.status, response.body], `${userId}`).toEqual([200, NORTH]);
    }
    await app.db.orm.public.User.where({ id: 'user-nora' }).updateFirst({ name: 'Åsa Lind' });
    const renamed = (await (await app.as('user-niels')).get(PATH)).body as TeamMember[];
    expect(renamed.map(({ name }) => name)).toEqual([
      'Åsa Lind',
      'Nadia Berg',
      'Niels Aro',
      'Noah Vance',
    ]);

    expectError(await (await app.as('user-adam')).get(PATH), 403, 'FORBIDDEN');
    expectError(await app.http().get(PATH).set('X-As-Of', TEST_TIME), 401, 'NOT_SIGNED_IN');
  });

  it('each team sees only its own people', async () => {
    for (const userId of ['user-sofia', 'user-sami']) {
      const response = await (await app.as(userId)).get(PATH);
      expect([response.status, response.body], `${userId}`).toEqual([200, SOUTH]);
    }
  });

  it('an administrator is in no team, even with one by mistake', async () => {
    await app.db.orm.public.User.where({ id: 'user-adam' }).updateFirst({ teamId: 'team-north' });
    expect((await (await app.as('user-nora')).get(PATH)).body).toEqual(NORTH);
  });

  it('a person without a team sees no team', async () => {
    const nora = await app.as('user-nora');
    await app.db.orm.public.User.where({ id: 'user-nora' }).updateFirst({ teamId: null });

    const response = await nora.get(PATH);
    expectError(response, 500, 'INTERNAL_ERROR');
    expect(response.text).not.toContain('Niels');
  });
});
