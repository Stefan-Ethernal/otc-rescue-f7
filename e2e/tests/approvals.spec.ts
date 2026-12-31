import type { APIRequestContext, Page } from '@playwright/test';
import type { CasePage, CaseSummary, Person } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import { expectAccessible } from '../support/accessibility.js';
import { expect, test } from '../support/app.js';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const waiting = (page: Page) => page.getByRole('list', { name: 'Waiting for your decision' });
const approvals = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Approvals' });

async function createCase(agent: APIRequestContext, amount = '600000'): Promise<string> {
  const response = await agent.post('/api/cases', {
    data: {
      clientId: 'client-03',
      side: 'BUY',
      asset: 'BTC',
      currency: 'EUR',
      amount,
      deskId: 'desk-quarry',
      requestId: randomUUID(),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test.beforeEach(async ({ resetData }) => resetData());

test('approvals shows what waits', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nadia');
  await page.goto('/approvals');
  await expect(page.getByText('Nothing waits for your decision')).toBeVisible();

  const nora = await apiAs('user-nora');
  await createCase(nora);
  await createCase(await apiAs('user-nadia'));
  await createCase(nora);
  await page.reload();
  await expect(waiting(page).getByRole('link')).toHaveText([/case-0001/, /case-0003/]);
  await expect(
    page.getByRole('list', { name: 'Owned by you now or before' }).getByRole('link'),
  ).toHaveText([/case-0002/]);
  await waiting(page).getByRole('link', { name: 'case-0001' }).click();
  await expect(heading(page, 'case-0001')).toBeFocused();
});

test('an approver is told about their own case', async ({ apiAs, page, signIn }) => {
  const id = await createCase(await apiAs('user-nadia'));
  await signIn(page, 'user-nadia');
  await page.goto('/approvals');
  await expect(page.getByText('Nothing waits for your decision')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Another approver of your team');

  const large = await createCase(await apiAs('user-nadia'), '2000000');
  await page.reload();
  const own = page.getByRole('list', { name: 'Owned by you now or before' }).getByRole('listitem');
  await expect(own.filter({ hasText: large })).toContainText(
    'This needs two approvers besides you, so at least three in your team. With fewer, the case waits.',
  );
  await page.goto(`/cases/${id}`);
  await expect(page.getByRole('main')).toContainText('another approver of team North');
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
});

test('a case leaves the decisions of whoever approved it', async ({ apiAs, page, signIn }) => {
  const id = await createCase(await apiAs('user-nora'), '2000000');
  const approved = await (await apiAs('user-nadia')).post(`/api/cases/${id}/approve`);
  expect(approved.status(), await approved.text()).toBe(200);

  await signIn(page, 'user-nadia');
  await page.goto('/approvals');
  const byHer = page.getByRole('list', { name: 'Approved by you' });
  await expect(byHer.getByRole('link')).toHaveText([`Open ${id}`]);
  await expect(byHer).toContainText(
    'Approved by you (1 of 2). One more approval is needed, from an approver other than you and Nora Lind, who created it.',
  );
  await expect(waiting(page)).toHaveCount(0);
  await expect(approvals(page)).toHaveAccessibleName('Approvals');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
  await signIn(page, 'user-noah');
  await expect(approvals(page)).toHaveAccessibleName('Approvals 1 waiting for your decision');
  await approvals(page).click();
  const item = waiting(page).getByRole('listitem').filter({ hasText: id });
  await expect(item).toContainText('Approved by Nadia Berg (1 of 2)');
  await expect(item).toContainText('Yours is the last approval needed');
  await expect(item).toContainText('Monday to Friday before 17:00, Berlin time');
  await expect(byHer).toHaveCount(0);
});

test('the navigation counts what waits', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const first = await createCase(nora);
  await createCase(nora);
  await createCase(await apiAs('user-nadia'));
  await signIn(page, 'user-nadia');
  await expect(approvals(page)).toHaveAccessibleName('Approvals 2 waiting for your decision');
  await page.goto(`/cases/${first}`);
  await page.getByRole('main').getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve the case' }).click();
  await expect(approvals(page)).toHaveAccessibleName('Approvals 1 waiting for your decision');
});

test('approvals reads every page', async ({ apiAs, page, signIn }) => {
  test.slow(); // 101 cases, one after the other, so that their order is known
  const nora = await apiAs('user-nora');
  for (let count = 0; count < 101; count += 1) await createCase(nora);
  await signIn(page, 'user-nadia');
  await expect(approvals(page)).toHaveAccessibleName('Approvals 101 waiting for your decision');
  await approvals(page).click();
  const links = waiting(page).getByRole('link');
  await expect(links).toHaveCount(101);
  await expect(links.first()).toContainText('case-0001');
  await expect(links.last()).toContainText('case-0101');
});

/** What no person of the seed has: the longest names that an import accepts. */
function longCase(
  number: number,
  createdBy: Person,
  approver: Person,
  owner: Person = createdBy,
): CaseSummary {
  return {
    id: `case-000${number}`,
    status: 'PENDING',
    teamId: 'team-north',
    clientId: 'client-01',
    clientName: 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerk'.repeat(4).slice(0, 200),
    side: 'SELL',
    asset: 'USDC',
    currency: 'CHF',
    amount: '999999999999.99',
    approvalsNeeded: 2,
    approvals: [{ by: approver, at: '2027-03-10T09:30:00.000Z' }],
    settledAmount: '0.00',
    settlements: [],
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets and Settlement International',
    feePct: '0.40',
    feeAmount: '4000000000.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy,
    owner,
    previousOwners: owner === createdBy ? [] : [createdBy],
  };
}

test('approvals with every section is accessible at both widths', async ({ page, signIn }) => {
  test.slow(); // four screens, each with a whole axe run
  const nadia = { id: 'user-nadia', name: 'Nadia Berg' };
  const other = { id: 'user-other', name: 'Maximiliane Featherstonehaugh-Cholmondeley' };
  const receiver = { id: 'user-receiver', name: 'Bartholomew Wolfeschlegelsteinhausenbergerdorff' };
  const items = [
    longCase(3, other, other, receiver),
    longCase(2, other, nadia, receiver),
    longCase(1, nadia, other, receiver),
  ];
  await signIn(page, 'user-nadia');
  await page.route(/\/api\/cases\?/, (route) =>
    route.fulfill({ json: { items, total: 3, page: 1, pageSize: 100 } satisfies CasePage }),
  );
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/approvals');
      for (const name of [
        'Waiting for your decision',
        'Approved by you',
        'Owned by you now or before',
      ])
        await expect(page.getByRole('list', { name }).getByRole('listitem')).toHaveCount(1);
      await expect(page.getByRole('main')).toContainText(`not from you, ${other.name} or`);
      for (const item of await page.getByRole('main').getByRole('listitem').all()) {
        await expect(item).toContainText(`Owner${receiver.name}`);
        const cut = await item.evaluate((box) => box.scrollWidth - box.clientWidth);
        expect(cut, `a card at ${width} px`).toBeLessThanOrEqual(0);
      }
      await expectAccessible(page, `Approvals at ${width} px in ${colorScheme}`);
    }
  }
});
