import type { APIRequestContext, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { expect, test } from '../support/app.js';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const waiting = (page: Page) => page.getByRole('list', { name: 'Waiting for your decision' });
const approvals = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Approvals' });

async function createCase(agent: APIRequestContext): Promise<string> {
  const response = await agent.post('/api/cases', {
    data: {
      clientId: 'client-03',
      side: 'BUY',
      asset: 'BTC',
      currency: 'EUR',
      amount: '600000',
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
  await expect(page.getByRole('list', { name: 'Created by you' }).getByRole('link')).toHaveText([
    /case-0002/,
  ]);
  await waiting(page).getByRole('link', { name: 'case-0001' }).click();
  await expect(heading(page, 'case-0001')).toBeFocused();
});

test('an approver is told about their own case', async ({ apiAs, page, signIn }) => {
  const id = await createCase(await apiAs('user-nadia'));
  await signIn(page, 'user-nadia');
  await page.goto('/approvals');
  await expect(page.getByText('Nothing waits for your decision')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Another approver of your team');
  await page.goto(`/cases/${id}`);
  await expect(page.getByRole('main')).toContainText('another approver of team North');
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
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
