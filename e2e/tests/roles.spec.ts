import type { APIRequestContext, Page } from '@playwright/test';
import type { Case, CasePage, CaseStatus, Client } from '@otc/contract';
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
/** Needs two approvals. */
const LARGE_AMOUNT = '2000000';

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

  /** The buttons of a case and the requests behind them; a case goes to a trader who does not own it. */
  const actionsOn = (ownerId: string) => [
    { button: 'Approve', path: 'approve', data: {} },
    { button: 'Reject', path: 'reject', data: { reason: 'Too large.' } },
    { button: 'Settle', path: 'settle', data: { reference: 'S-1' } },
    { button: 'Cancel the case', path: 'cancel', data: {} },
    { button: 'Hand over', path: 'handover', data: { userId: traderBeside(ownerId) } },
  ];
  const traderBeside = (ownerId: string) => (ownerId === 'user-niels' ? 'user-nora' : 'user-niels');

  interface State {
    readonly amount: string;
    /** What happens to a new case until it is in this state. */
    readonly steps: readonly { by: string; path: string; data?: object }[];
    readonly status: CaseStatus;
  }
  const PENDING = 'waiting for one approval';
  const PENDING_FOR_TWO = 'waiting for two approvals';
  const APPROVED_BY_NADIA = 'approved by Nadia, one more is missing';
  const APPROVED_BY_NOAH = 'approved by Noah, one more is missing';
  const APPROVED = 'approved';
  const PARTLY_SETTLED = 'partly settled';
  /** Noah owns none of the cases here, so he can decide on all of them. */
  const STATES = {
    [PENDING]: { amount: PENDING_AMOUNT, steps: [], status: 'PENDING' },
    [PENDING_FOR_TWO]: { amount: LARGE_AMOUNT, steps: [], status: 'PENDING' },
    [APPROVED_BY_NADIA]: {
      amount: LARGE_AMOUNT,
      steps: [{ by: 'user-nadia', path: 'approve' }],
      status: 'PENDING',
    },
    [APPROVED_BY_NOAH]: {
      amount: LARGE_AMOUNT,
      steps: [{ by: 'user-noah', path: 'approve' }],
      status: 'PENDING',
    },
    [APPROVED]: { amount: APPROVED_AMOUNT, steps: [], status: 'APPROVED' },
    [PARTLY_SETTLED]: {
      amount: APPROVED_AMOUNT,
      steps: [{ by: 'user-noah', path: 'settle', data: { amount: '40000.01', reference: 'S-0' } }],
      status: 'PARTIALLY_SETTLED',
    },
    settled: {
      amount: APPROVED_AMOUNT,
      steps: [{ by: 'user-noah', path: 'settle', data: { reference: 'S-0' } }],
      status: 'SETTLED',
    },
    rejected: {
      amount: PENDING_AMOUNT,
      steps: [{ by: 'user-noah', path: 'reject', data: { reason: 'Too large.' } }],
      status: 'REJECTED',
    },
    cancelled: {
      amount: PENDING_AMOUNT,
      steps: [{ by: 'user-noah', path: 'cancel' }],
      status: 'CANCELLED',
    },
  } as const satisfies Record<string, State>;
  type StateName = keyof typeof STATES;

  const CANCEL = 'Cancel the case';
  const HAND_OVER = 'Hand over';
  /** The same action for an approver who may also take the case. */
  const OR_TAKE_OVER = 'Hand over or take over';
  const FINISHED = { settled: [], rejected: [], cancelled: [] } as const;
  /** An approver who has owned the case and does not now. */
  const FORMER_APPROVER = {
    [PENDING]: [CANCEL, OR_TAKE_OVER],
    [PENDING_FOR_TWO]: [CANCEL, OR_TAKE_OVER],
    [APPROVED_BY_NOAH]: [CANCEL, OR_TAKE_OVER],
    [APPROVED]: ['Settle', CANCEL, OR_TAKE_OVER],
    [PARTLY_SETTLED]: ['Settle', OR_TAKE_OVER],
  } as const;
  /** Who has owned a case, in order, the creator first. */
  const chain = (...owners: string[]) => owners.join(' > ');
  /** For each person and the owners of a case, what `spec/product.md` allows in each state that can occur. */
  const ALLOWED: Record<string, Record<string, Partial<Record<StateName, readonly string[]>>>> = {
    'user-nora': {
      'user-nora': {
        [PENDING]: [CANCEL, HAND_OVER],
        [PENDING_FOR_TWO]: [CANCEL, HAND_OVER],
        [APPROVED_BY_NOAH]: [CANCEL, HAND_OVER],
        [APPROVED]: ['Settle', CANCEL, HAND_OVER],
        [PARTLY_SETTLED]: ['Settle', HAND_OVER],
        ...FINISHED,
      },
      'user-niels': {
        [PENDING]: [],
        [PENDING_FOR_TWO]: [],
        [APPROVED_BY_NOAH]: [],
        [APPROVED]: ['Settle'],
        [PARTLY_SETTLED]: ['Settle'],
        ...FINISHED,
      },
      [chain('user-nora', 'user-niels')]: {
        [PENDING]: [],
        [PENDING_FOR_TWO]: [],
        [APPROVED_BY_NOAH]: [],
        [APPROVED]: ['Settle'],
        [PARTLY_SETTLED]: ['Settle'],
      },
    },
    'user-niels': {
      [chain('user-nora', 'user-nadia', 'user-niels')]: {
        [PENDING]: [CANCEL, HAND_OVER],
        [PENDING_FOR_TWO]: [CANCEL, HAND_OVER],
        [APPROVED_BY_NOAH]: [CANCEL, HAND_OVER],
        [APPROVED]: ['Settle', CANCEL, HAND_OVER],
        [PARTLY_SETTLED]: ['Settle', HAND_OVER],
      },
    },
    'user-noah': {
      [chain('user-nora', 'user-nadia', 'user-niels')]: {
        [PENDING]: ['Approve', 'Reject', CANCEL, OR_TAKE_OVER],
        [PENDING_FOR_TWO]: ['Approve', 'Reject', CANCEL, OR_TAKE_OVER],
        [APPROVED_BY_NOAH]: ['Reject', CANCEL, HAND_OVER],
        [APPROVED]: ['Settle', CANCEL, OR_TAKE_OVER],
        [PARTLY_SETTLED]: ['Settle', OR_TAKE_OVER],
      },
    },
    'user-nadia': {
      'user-nadia': {
        [PENDING]: [CANCEL, HAND_OVER],
        [PENDING_FOR_TWO]: [CANCEL, HAND_OVER],
        [APPROVED_BY_NOAH]: [CANCEL, HAND_OVER],
        [APPROVED]: ['Settle', CANCEL, HAND_OVER],
        [PARTLY_SETTLED]: ['Settle', HAND_OVER],
        ...FINISHED,
      },
      'user-nora': {
        [PENDING]: ['Approve', 'Reject', CANCEL, OR_TAKE_OVER],
        [PENDING_FOR_TWO]: ['Approve', 'Reject', CANCEL, OR_TAKE_OVER],
        [APPROVED_BY_NADIA]: ['Reject', CANCEL, HAND_OVER],
        [APPROVED_BY_NOAH]: ['Approve', 'Reject', CANCEL, OR_TAKE_OVER],
        [APPROVED]: ['Settle', CANCEL, OR_TAKE_OVER],
        [PARTLY_SETTLED]: ['Settle', OR_TAKE_OVER],
        ...FINISHED,
      },
      // She gave it away, and then she is a middle owner: she never decides on it.
      [chain('user-nadia', 'user-nora')]: FORMER_APPROVER,
      [chain('user-nora', 'user-nadia', 'user-niels')]: FORMER_APPROVER,
      [chain('user-nora', 'user-nadia')]: {
        [PENDING]: [CANCEL, HAND_OVER],
        [PENDING_FOR_TWO]: [CANCEL, HAND_OVER],
        [APPROVED_BY_NOAH]: [CANCEL, HAND_OVER],
        [APPROVED]: ['Settle', CANCEL, HAND_OVER],
        [PARTLY_SETTLED]: ['Settle', HAND_OVER],
      },
    },
    // An administrator creates no case.
    'user-adam': {
      'user-nora': {
        [PENDING]: [],
        [PENDING_FOR_TWO]: [],
        [APPROVED_BY_NOAH]: [],
        [APPROVED]: [],
        [PARTLY_SETTLED]: [],
        ...FINISHED,
      },
    },
  };

  for (const [userId, chains] of Object.entries(ALLOWED)) {
    for (const [owned, states] of Object.entries(chains)) {
      const owners = owned.split(' > ');
      test(`the actions offered are those the API accepts, as ${userId}, owned by ${owned}`, async ({
        apiAs,
        page,
        signIn,
      }) => {
        test.slow(); // up to nine pages, and six cases for each
        const people = new Map<string, APIRequestContext>();
        for (const id of new Set([userId, ...owners, 'user-nadia', 'user-noah']))
          people.set(id, await apiAs(id));
        const personOf = (id: string) => people.get(id)!;

        const newCase = async ({ amount, steps, status }: State) => {
          const id = await createCase(personOf(owners[0]!), 'client-03', amount);
          const handovers = owners.slice(1).map((receiver, index) => ({
            by: owners[index]!,
            path: 'handover',
            data: { userId: receiver },
          }));
          for (const { by, path, data = {} } of [...handovers, ...steps]) {
            const response = await personOf(by).post(`/api/cases/${id}/${path}`, { data });
            expect(response.status(), `${by}: ${path}`).toBe(200);
          }
          expect((await read<Case>(personOf(owners[0]!), `/api/cases/${id}`)).status).toBe(status);
          return id;
        };

        await signIn(page, userId);
        for (const [name, allowed] of Object.entries(states)) {
          const state = STATES[name as StateName];
          const accepted: string[] = [];
          for (const { button, path, data } of actionsOn(owners.at(-1)!)) {
            const id = await newCase(state);
            const response = await personOf(userId).post(`/api/cases/${id}/${path}`, { data });
            if (response.status() === 200) accepted.push(button);
          }
          await page.goto(`/cases/${await newCase(state)}`);
          await expect(page.getByRole('list', { name: 'History' }), name).toBeVisible();
          const offered = await main(page).getByRole('button').allInnerTexts();
          const wanted = allowed.map((action) => (action === OR_TAKE_OVER ? HAND_OVER : action));
          expect(accepted.toSorted(), `accepted: ${name}`).toEqual(wanted.toSorted());
          expect(offered.toSorted(), `offered: ${name}`).toEqual(allowed.toSorted());
        }
      });
    }
  }
});
