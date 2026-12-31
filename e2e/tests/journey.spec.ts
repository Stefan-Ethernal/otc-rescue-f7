import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect, test } from '../support/app.js';

const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const goTo = (page: Page, name: string | RegExp) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
}

/** Requests a purchase of Bitcoin for 600,000 EUR from Quarry Lane Markets; gives the case number. */
async function requestTrade(page: Page, clientId: string): Promise<string> {
  await goTo(page, 'New request');
  // The page before has a field for a client too.
  await expect(page.getByRole('heading', { level: 1, name: 'New request' })).toBeVisible();
  await page.getByLabel('Client').selectOption(clientId);
  await page.getByRole('radio', { name: 'Buy' }).check();
  await page.getByRole('radio', { name: 'Bitcoin (BTC)' }).check();
  await page.getByLabel('Currency').selectOption('EUR');
  await page.getByLabel('Amount').fill('600,000');
  await button(page, 'Find a desk').click();
  await button(page, 'Choose Quarry Lane Markets').click();
  await button(page, 'Create the case').click();
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  return new URL(page.url()).pathname.replace('/cases/', '');
}

test.beforeEach(({ resetData }) => resetData());
test.afterEach(({ resetData }) => resetData());

test.describe('a rescued trade from request to file', () => {
  for (const width of [1280, 390]) {
    test(`on a screen of ${width} px`, async ({ page, signIn }) => {
      await page.setViewportSize({ width, height: 844 });
      await signIn(page, 'user-nora');
      const id = await requestTrade(page, 'client-03');
      await expect(main(page)).toContainText('Waiting for approval');
      await signOut(page);

      await signIn(page, 'user-nadia');
      await goTo(page, /^Approvals/);
      await main(page).getByRole('link', { name: id }).click();
      await button(page, 'Approve').click();
      await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
      await expect(main(page)).toContainText('You approved the case');
      await signOut(page);

      await signIn(page, 'user-niels');
      await main(page).getByRole('link', { name: id }).click();
      await button(page, 'Settle').click();
      await dialog(page).getByLabel('Reference of the settlement').fill('QLM-2027-0310');
      await dialog(page).getByRole('button', { name: 'Settle the case' }).click();
      await expect(main(page)).toContainText('You settled the case');
      await signOut(page);

      await signIn(page, 'user-nora');
      const saving = page.waitForEvent('download');
      await button(page, 'Save 1 case as a file').click();
      const lines = (await readFile(await (await saving).path(), 'utf8')).trimEnd().split('\n');
      expect(lines.slice(1)).toEqual([
        `${id},2027-03-10T09:00:00.000Z,SETTLED,Copperfield Assets,BUY,BTC,EUR,600000.00,` +
          'Quarry Lane Markets,0.40,2400.00,Nora Lind,QLM-2027-0310,600000.00',
      ]);
    });
  }
});

test('an imported client can be traded', async ({ page, signIn }) => {
  await signIn(page, 'user-adam');
  await goTo(page, 'Import clients');
  await page.getByLabel('CSV file').setInputFiles({
    name: 'clients.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'id,name,jurisdiction,consentExpiresOn,teamId\n' +
        'client-90,Marlow Trading,DE,2028-12-31,team-south\n',
    ),
  });
  await button(page, 'Import').click();
  await dialog(page).getByRole('button', { name: 'Import these clients' }).click();
  await expect(main(page)).toContainText('1 new client was added.');
  await signOut(page);

  await signIn(page, 'user-sami');
  const id = await requestTrade(page, 'client-90');
  await expect(main(page)).toContainText('Marlow Trading');
  await signOut(page);

  await signIn(page, 'user-sofia');
  await main(page).getByRole('link', { name: id }).click();
  await expect(main(page)).toContainText('Marlow Trading');
  await signOut(page);

  await signIn(page, 'user-nora');
  await expect(main(page)).toContainText('There are no cases yet');
  await goTo(page, 'Clients');
  await expect(page.getByRole('rowheader', { name: 'Alder Quay Group' })).toBeVisible();
  await expect(main(page)).not.toContainText('Marlow Trading');
  await page.goto(`/cases/${id}`);
  await expect(page.getByRole('heading', { name: 'Case not found' })).toBeVisible();
});

for (const [way, leave] of [
  ['going back', (page: Page) => page.goBack()],
  ['asking for a new request', (page: Page) => goTo(page, 'New request')],
] as const) {
  test(`${way} before the new case has loaded leads to an empty request`, async ({
    page,
    signIn,
  }) => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/assets\/case-[^/]+\.js$/, async (route) => {
      await released;
      await route.continue();
    });
    await signIn(page, 'user-nora');
    await goTo(page, 'New request');
    await requestTrade(page, 'client-03');
    await leave(page);
    await expect(page.getByRole('heading', { name: '1. Enter the trade' })).toBeVisible();
    await expect(page.getByLabel('Amount')).toHaveValue('');
    release();
    await page.unrouteAll({ behavior: 'wait' });
    await expect(page).toHaveURL('/cases/new');
  });
}
