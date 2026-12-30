import type { APIRequestContext, Page } from '@playwright/test';
import type { Case, CasePage, Client } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, repositoryRoot, test } from '../support/app.js';

interface Seed {
  readonly users: { id: string; role: string; teamId: string | null }[];
  readonly clients: { id: string; teamId: string }[];
}
const seed = JSON.parse(readFileSync(join(repositoryRoot, 'spec/seed.json'), 'utf8')) as Seed;

const NORTH = 'team-north';
const PENDING_AMOUNT = '600000';
const APPROVED_AMOUNT = '100000';

const main = (page: Page) => page.getByRole('main');

async function createCase(person: APIRequestContext, clientId: string, amount: string) {
  const response = await person.post('/api/cases', {
    data: {
      clientId,
      side: 'BUY',
      asset: 'BTC',
      currency: 'EUR',
      amount,
      deskId: 'desk-quarry',
      requestId: randomUUID(),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as Case).id;
}

async function read<T>(person: APIRequestContext, path: string): Promise<T> {
  const response = await person.get(path);
  expect(response.status(), path).toBe(200);
  return (await response.json()) as T;
}

test.beforeEach(({ resetData }) => resetData());

test.describe('everybody sees what the product gives them', () => {
  test('all nine people get exactly their clients and cases', async ({ apiAs }) => {
    const north = await createCase(await apiAs('user-nora'), 'client-03', PENDING_AMOUNT);
    const south = await createCase(await apiAs('user-sami'), 'client-11', PENDING_AMOUNT);
    expect(seed.users).toHaveLength(9);
    for (const { id: userId, teamId } of seed.users) {
      const person = await apiAs(userId);
      const clients = await read<Client[]>(person, '/api/clients');
      const mine = seed.clients.filter((client) => teamId === null || client.teamId === teamId);
      expect(clients.map(({ id }) => id).toSorted(), userId).toEqual(mine.map(({ id }) => id));

      const visible = teamId === null ? [south, north] : [teamId === NORTH ? north : south];
      const { items, total } = await read<CasePage>(person, '/api/cases');
      expect([total, ...items.map(({ id }) => id)], userId).toEqual([visible.length, ...visible]);
      const lines = (await (await person.get('/api/cases/export')).text()).trimEnd().split('\n');
      expect(
        lines.slice(1).map((line) => line.split(',')[0]),
        userId,
      ).toEqual(visible);
      for (const id of [north, south]) {
        const status = (await person.get(`/api/cases/${id}`)).status();
        expect(status, `${userId} opens ${id}`).toBe(visible.includes(id) ? 200 : 404);
      }
    }
  });

  for (const userId of ['user-nora', 'user-nadia', 'user-sami', 'user-sofia', 'user-adam']) {
    test(`every page as ${userId}`, async ({ apiAs, page, signIn }) => {
      const north = await createCase(await apiAs('user-nora'), 'client-03', PENDING_AMOUNT);
      const south = await createCase(await apiAs('user-sami'), 'client-11', PENDING_AMOUNT);
      const { role, teamId } = seed.users.find(({ id }) => id === userId)!;
      const sees = (team: string) => teamId === null || teamId === team;
      const pageFor = (roles: string[], title: string) =>
        roles.includes(role) ? title : 'This page is not for your role';
      const titles: Record<string, string> = {
        '/cases': 'Cases',
        '/cases/new': pageFor(['TRADER', 'APPROVER'], 'New request'),
        '/clients': 'Clients',
        '/approvals': pageFor(['APPROVER'], 'Approvals'),
        '/import': pageFor(['ADMIN'], 'Import clients'),
        [`/cases/${north}`]: sees(NORTH) ? north : 'Case not found',
        [`/cases/${south}`]: sees('team-south') ? south : 'Case not found',
      };
      await signIn(page, userId);
      for (const [address, title] of Object.entries(titles)) {
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 }), address).toHaveText(title);
      }

      await page.goto('/cases');
      const cases = main(page).getByRole('link', { name: /^case-/ });
      await expect(cases).toHaveText([
        ...(sees('team-south') ? [south] : []),
        ...(sees(NORTH) ? [north] : []),
      ]);
      await page.goto('/clients');
      const mine = seed.clients.filter((client) => sees(client.teamId));
      await expect(page.getByRole('rowheader')).toHaveCount(mine.length);
    });
  }

  /** The buttons of a case and the requests behind them. */
  const ACTIONS = [
    { button: 'Approve', path: 'approve', data: {} },
    { button: 'Reject', path: 'reject', data: { reason: 'Too large.' } },
    { button: 'Settle', path: 'settle', data: { reference: 'S-1' } },
    { button: 'Cancel the case', path: 'cancel', data: {} },
  ];

  const CANCEL = 'Cancel the case';
  /** For each person and creator, what `spec/product.md` allows on a pending and on an approved case. */
  for (const [userId, creators] of [
    [
      'user-nora',
      [
        ['user-nora', [CANCEL], ['Settle', CANCEL]],
        ['user-niels', [], ['Settle']],
      ],
    ],
    [
      'user-nadia',
      [
        ['user-nadia', [CANCEL], ['Settle', CANCEL]],
        ['user-nora', ['Approve', 'Reject', CANCEL], ['Settle', CANCEL]],
      ],
    ],
    ['user-adam', [['user-nora', [], []]]], // an administrator creates no case
  ] as const) {
    test(`the actions offered are those the API accepts, as ${userId}`, async ({
      apiAs,
      page,
      signIn,
    }) => {
      const person = await apiAs(userId);
      await signIn(page, userId);
      for (const [creatorId, onPending, onApproved] of creators) {
        const creator = await apiAs(creatorId);
        for (const [state, allowed] of [
          ['PENDING', onPending],
          ['APPROVED', onApproved],
          ['SETTLED', []],
        ] as const) {
          const newCase = async (): Promise<string> => {
            const amount = state === 'PENDING' ? PENDING_AMOUNT : APPROVED_AMOUNT;
            const id = await createCase(creator, 'client-03', amount);
            if (state === 'SETTLED')
              await creator.post(`/api/cases/${id}/settle`, { data: { reference: 'S-0' } });
            expect((await read<Case>(creator, `/api/cases/${id}`)).status).toBe(state);
            return id;
          };
          const accepted: string[] = [];
          for (const { button, path, data } of ACTIONS) {
            const response = await person.post(`/api/cases/${await newCase()}/${path}`, { data });
            if (response.status() === 200) accepted.push(button);
          }
          const where = `${state}, created by ${creatorId}`;
          await page.goto(`/cases/${await newCase()}`);
          await expect(page.getByRole('list', { name: 'History' }), where).toBeVisible();
          const offered = await main(page).getByRole('button').allInnerTexts();
          expect(new Set(accepted), `accepted: ${where}`).toEqual(new Set(allowed));
          expect(new Set(offered), `offered: ${where}`).toEqual(new Set(allowed));
        }
      }
    });
  }
});
