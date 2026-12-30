import type { APIRequestContext, Page } from '@playwright/test';
import type { Case, CreateCaseRequest } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import { expectAccessible } from '../support/accessibility.js';
import { expect, test } from '../support/app.js';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const history = (page: Page) => page.getByRole('list', { name: 'History' });
const button = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name });
const dialog = (page: Page) => page.getByRole('dialog');
const openCase = async (page: Page, id: string) => {
  await page.goto(`/cases/${id}`);
  await expect(history(page)).toBeVisible();
};

/** Creates a case that waits for approval, unless the overrides ask for less. */
async function createCase(
  agent: APIRequestContext,
  overrides: Partial<CreateCaseRequest> = {},
): Promise<Case> {
  const response = await agent.post('/api/cases', {
    data: {
      clientId: 'client-03',
      side: 'BUY',
      asset: 'BTC',
      currency: 'EUR',
      amount: '600000',
      deskId: 'desk-quarry',
      requestId: randomUUID(),
      ...overrides,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as Case;
}

async function act(
  agent: APIRequestContext,
  { id }: Case,
  action: string,
  data: object = {},
): Promise<void> {
  const response = await agent.post(`/api/cases/${id}/${action}`, { data });
  expect(response.status(), await response.text()).toBe(200);
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
}

test.beforeEach(async ({ resetData }) => resetData());

test('a case is approved and settled on the screen', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'));
  await signIn(page, 'user-nadia');
  await openCase(page, id);
  const main = page.getByRole('main');
  for (const fact of ['Copperfield Assets', 'France', 'Until 30 Jun 2028', 'Quarry Lane Markets'])
    await expect(main.getByText(fact).first()).toBeVisible();
  await button(page, 'Approve').click();
  await expect(dialog(page)).toContainText('600,000.00 EUR');
  await expect(dialog(page)).toContainText('Copperfield Assets');
  await expect(dialog(page)).toContainText('Quarry Lane Markets');
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  await expect(main.getByText('You approved the case')).toBeVisible();
  await expect(history(page)).toContainText('Nadia Berg approved');

  await signOut(page);
  await signIn(page, 'user-niels');
  await openCase(page, id);
  await button(page, 'Settle').click();
  await dialog(page).getByLabel('Reference of the settlement').fill('QLM-2027-0310');
  await page.keyboard.press('Enter');
  await expect(main.getByText('You settled the case')).toBeVisible();
  await expect(history(page).getByRole('listitem')).toHaveCount(3);
  await expect(history(page)).toContainText('QLM-2027-0310');
  await expect(main.getByRole('button')).toHaveCount(0);
});

test('a rejection reaches the trader', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'));
  await signIn(page, 'user-nadia');
  await openCase(page, id);
  await button(page, 'Reject').click();
  await dialog(page).getByLabel('Reason').fill('Too large for one day.\nPlease split it.');
  await dialog(page).getByRole('button', { name: 'Reject the case' }).click();
  await expect(page.getByRole('main').getByText('You rejected the case')).toBeVisible();

  await signOut(page);
  await signIn(page, 'user-nora');
  await openCase(page, id);
  await expect(page.getByRole('heading', { name: 'Nadia Berg rejected this case' })).toBeVisible();
  await expect(history(page)).toContainText('Please split it.');
});

test('a case is cancelled with or without a reason', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const pending = await createCase(nora);
  const approved = await createCase(nora);
  await act(await apiAs('user-nadia'), approved, 'approve');
  await signIn(page, 'user-nora');
  for (const [{ id }, reason] of [
    [pending, ''],
    [approved, 'The client changed their mind.'],
  ] as const) {
    await openCase(page, id);
    await button(page, 'Cancel the case').click();
    await dialog(page).getByLabel('Reason').fill(reason);
    await dialog(page).getByRole('button', { name: 'Cancel the case' }).click();
    await expect(page.getByRole('main').getByText('You cancelled the case')).toBeVisible();
    await expect(history(page)).toContainText('Nora Lind cancelled');
    if (reason) await expect(history(page)).toContainText(reason);
  }
});

test('an approval that is not possible says why', async ({ apiAs, asOf, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const closing = await createCase(nora);
  const expiring = await createCase(nora, { clientId: 'client-02' }); // consent until 10 March
  for (const [time, { id }, why] of [
    ['2027-03-10T17:00:00Z', closing, /before 17:00, Berlin time/],
    ['2027-03-11T09:00:00Z', expiring, /consent/],
  ] as const) {
    await asOf(time);
    await signIn(page, 'user-nadia');
    await openCase(page, id);
    await button(page, 'Approve').click();
    await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
    await expect(dialog(page).getByRole('alert')).toContainText(why);
    await expect(dialog(page).getByRole('alert')).toContainText('still waiting for approval');
    await dialog(page).getByRole('button', { name: 'Go back' }).click();
    await expect(button(page, 'Approve')).toBeFocused();
    await signOut(page);
  }
});

test('whoever is second learns what happened', async ({ apiAs, browser, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'));
  await signIn(page, 'user-nadia');
  await openCase(page, id);

  const { baseURL, extraHTTPHeaders } = test.info().project.use;
  const other = await browser.newContext({
    baseURL: baseURL ?? new URL(page.url()).origin,
    extraHTTPHeaders: { ...extraHTTPHeaders, 'X-As-Of': '2027-03-10T09:00:00Z' },
  });
  const noah = await other.newPage();
  await signIn(noah, 'user-noah');
  await openCase(noah, id);
  await button(noah, 'Reject').click();
  await dialog(noah).getByLabel('Reason').fill('Not today.');
  await dialog(noah).getByRole('button', { name: 'Reject the case' }).click();
  await expect(noah.getByRole('main').getByText('You rejected the case')).toBeVisible();
  await other.close();

  await button(page, 'Approve').click();
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('You did not approve the case');
  await expect(alert).toContainText('Noah Vance rejected it');
  await expect(alert).toBeFocused();
  await expect(dialog(page)).toHaveCount(0);
  await expect(history(page)).toContainText('Not today.');
  await expect(button(page, 'Approve')).toHaveCount(0);
});

test('a case of the other team is not found', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'));
  await signIn(page, 'user-sami');
  const texts: string[] = [];
  for (const number of [id, 'case-9999']) {
    await page.goto(`/cases/${number}`);
    await expect(heading(page, 'Case not found')).toBeVisible();
    texts.push((await page.getByRole('main').innerText()).replace(number, ''));
  }
  expect(texts[0]).toBe(texts[1]);
  await page.getByRole('main').getByRole('link', { name: 'Go to the cases' }).click();
  await expect(page).toHaveURL('/cases');
});

test('typed text is only text', async ({ apiAs, page, signIn }) => {
  const created = await createCase(await apiAs('user-nora'));
  const reason = `<script>document.title = 'gone'</script>`.padEnd(500, 'x');
  await act(await apiAs('user-nadia'), created, 'reject', { reason });
  await signIn(page, 'user-nora');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await openCase(page, created.id);
    await expect(history(page)).toContainText(reason);
    await expectAccessible(page, `A long reason at ${width} px`);
  }
  await expect(page).toHaveTitle(`${created.id} · OTC Rescue`);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`case and approvals are accessible at both widths: ${colorScheme}`, async ({
    apiAs,
    page,
    signIn,
  }) => {
    test.slow(); // sixteen screens, each with a whole axe run
    const nora = await apiAs('user-nora');
    const nadia = await apiAs('user-nadia');
    const pending = await createCase(nora);
    await createCase(nadia);
    const approved = await createCase(nora);
    await act(nadia, approved, 'approve');
    const settled = await createCase(nora, { amount: '200000' });
    await act(nora, settled, 'settle', { reference: 'REF-1' });

    await signIn(page, 'user-nadia');
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/approvals');
      await expect(page.getByRole('list', { name: 'Waiting for your decision' })).toBeVisible();
      await expectAccessible(page, `Approvals at ${width} px`);
      for (const c of [settled, pending, approved]) {
        await openCase(page, c.id);
        await expectAccessible(page, `${c.id} at ${width} px`);
      }
      await tryDialog(page, 'Settle', width);
      await openCase(page, pending.id);
      for (const name of ['Approve', 'Reject', 'Cancel the case']) {
        await tryDialog(page, name, width);
      }
    }
  });
}

/** Opens a dialog and leaves it by the keyboard; the focus goes in and comes back. */
async function tryDialog(page: Page, name: string, width: number): Promise<void> {
  await button(page, name).focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page).locator(':focus')).toHaveCount(1);
  if (name === 'Settle' || name === 'Reject') {
    await expect(dialog(page).getByRole('textbox')).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(dialog(page).locator('[aria-invalid]')).toBeFocused();
  } else if (name === 'Approve') {
    await expect(dialog(page).getByRole('button', { name: 'Go back' })).toBeFocused();
  }
  await expectAccessible(page, `${name} at ${width} px`);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, name)).toBeFocused();
}
