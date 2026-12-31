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

/** Requests a purchase of Bitcoin in EUR from Quarry Lane Markets; gives the case number. */
async function requestTrade(page: Page, clientId: string, amount = '600,000'): Promise<string> {
  await goTo(page, 'New request');
  // The page before has a field for a client too.
  await expect(page.getByRole('heading', { level: 1, name: 'New request' })).toBeVisible();
  await page.getByLabel('Client').selectOption(clientId);
  await page.getByRole('radio', { name: 'Buy' }).check();
  await page.getByRole('radio', { name: 'Bitcoin (BTC)' }).check();
  await page.getByLabel('Currency').selectOption('EUR');
  await page.getByLabel('Amount').fill(amount);
  await button(page, 'Find a desk').click();
  await button(page, 'Choose Quarry Lane Markets').click();
  await button(page, 'Create the case').click();
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  return new URL(page.url()).pathname.replace('/cases/', '');
}

/** Approves the case from what waits for the approver who is signed in. */
async function approve(page: Page, id: string): Promise<void> {
  await goTo(page, /^Approvals/);
  await main(page).getByRole('link', { name: id }).click();
  await button(page, 'Approve').click();
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  await expect(main(page)).toContainText('You approved the case');
}

/** The lines of the file that the list with its one case gives, without the header. */
async function savedCases(page: Page): Promise<string[]> {
  const saving = page.waitForEvent('download');
  await button(page, 'Save 1 case as a file').click();
  const file = await readFile(await (await saving).path(), 'utf8');
  return file.trimEnd().split('\n').slice(1);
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
      await approve(page, id);
      await signOut(page);

      await signIn(page, 'user-niels');
      await main(page).getByRole('link', { name: id }).click();
      await button(page, 'Settle').click();
      await dialog(page).getByLabel('Reference of the settlement').fill('QLM-2027-0310');
      await dialog(page).getByRole('button', { name: 'Settle the case' }).click();
      await expect(main(page)).toContainText('You settled the case');
      await signOut(page);

      await signIn(page, 'user-nora');
      expect(await savedCases(page)).toEqual([
        `${id},2027-03-10T09:00:00.000Z,SETTLED,Copperfield Assets,BUY,BTC,EUR,600000.00,` +
          'Quarry Lane Markets,0.40,2400.00,Nora Lind,QLM-2027-0310,600000.00',
      ]);
    });
  }
});

test.describe('a large trade from request to file', () => {
  for (const width of [1280, 390]) {
    test(`on a screen of ${width} px`, async ({ page, signIn }) => {
      test.slow(); // five people, one after the other
      await page.setViewportSize({ width, height: 844 });
      await signIn(page, 'user-nora');
      await expect(main(page)).toContainText('There are no cases yet');
      const id = await requestTrade(page, 'client-03', '2,000,000');
      await expect(main(page)).toContainText('Waiting for approval');
      await expect(main(page)).toContainText('Two approvals are needed');
      await expect(main(page).getByRole('button')).toHaveText(['Cancel the case', 'Hand over']);
      await signOut(page);

      await signIn(page, 'user-nadia');
      await approve(page, id);
      await expect(main(page)).toContainText('One more approval is needed');
      await expect(main(page).getByText('1 of 2')).toBeVisible();
      await expect(main(page)).not.toContainText('can go ahead');
      await signOut(page);

      await signIn(page, 'user-noah');
      await expect(main(page)).toContainText('Approved by Nadia Berg (1 of 2)');
      await approve(page, id);
      await expect(main(page)).toContainText('The trade can go ahead');
      await expect(main(page).getByRole('list', { name: 'Approvals' })).toHaveText(
        /Nadia Berg.*Noah Vance/,
      );
      await signOut(page);

      await signIn(page, 'user-nora');
      await expect(main(page)).toContainText('Approved by Nadia Berg and Noah Vance');
      await main(page).getByRole('link', { name: id }).click();
      await button(page, 'Settle').click();
      await dialog(page).getByLabel('Amount in EUR').fill('500,000');
      await dialog(page).getByLabel('Reference of the settlement').fill('QLM-PART-1');
      await dialog(page).getByRole('button', { name: 'Settle 500,000.00 EUR' }).click();
      await expect(main(page)).toContainText('You settled 500,000.00 EUR of this case');
      await expect(main(page)).toContainText('1,500,000.00 EUR is left');
      await expect(main(page).getByRole('button')).toHaveText(['Settle', 'Hand over']);
      await signOut(page);

      await signIn(page, 'user-niels');
      await expect(main(page)).toContainText('1,500,000.00 EUR left');
      await expect(main(page)).toContainText('500,000.00 of 2,000,000.00 EUR settled');
      await main(page).getByRole('link', { name: id }).click();
      await expect(main(page)).toContainText('team North settles the rest, 1,500,000.00 EUR');
      await button(page, 'Settle').click();
      await dialog(page).getByLabel('Reference of the settlement').fill('QLM-PART-2');
      await dialog(page).getByRole('button', { name: 'Settle 1,500,000.00 EUR, the rest' }).click();
      await expect(main(page)).toContainText('You settled the rest of this case');
      await expect(main(page)).toContainText('This case is settled, in 2 parts');
      await expect(main(page).getByRole('button')).toHaveCount(0);
      await signOut(page);

      await signIn(page, 'user-nora');
      expect(await savedCases(page)).toEqual([
        `${id},2027-03-10T09:00:00.000Z,SETTLED,Copperfield Assets,BUY,BTC,EUR,2000000.00,` +
          'Quarry Lane Markets,0.40,8000.00,Nora Lind,QLM-PART-2,2000000.00',
      ]);
    });
  }
});

test.describe('a case changes hands from request to file', () => {
  for (const width of [1280, 390]) {
    test(`on a screen of ${width} px`, async ({ page, signIn }) => {
      test.slow(); // four people, one after the other
      const ownOnly = page.getByRole('checkbox', { name: 'Only my cases' });
      await page.setViewportSize({ width, height: 844 });
      await signIn(page, 'user-nora');
      const id = await requestTrade(page, 'client-03', '2,000,000');
      await expect(main(page)).toContainText('Owner: you');
      const kept = await requestTrade(page, 'client-03', '100,000');
      await signOut(page);

      await signIn(page, 'user-nadia');
      await approve(page, id);
      await signOut(page);

      await signIn(page, 'user-nora');
      await main(page).getByRole('link', { name: id }).click();
      await button(page, 'Hand over').click();
      await dialog(page).getByLabel('New owner').selectOption('Niels Aro (Trader)');
      await expect(dialog(page)).toContainText('The approval by Nadia Berg stays.');
      await dialog(page).getByRole('button', { name: 'Hand over to Niels Aro' }).click();
      await expect(main(page)).toContainText('You handed the case over to Niels Aro');
      await expect(main(page)).toContainText('Owner: Niels Aro');
      await expect(main(page).getByText('1 of 2')).toBeVisible();
      await signOut(page);

      await signIn(page, 'user-noah');
      await approve(page, id);
      await expect(main(page)).toContainText('The trade can go ahead');
      await signOut(page);

      await signIn(page, 'user-niels');
      await main(page).getByRole('link', { name: id }).click();
      await expect(main(page)).toContainText('Owner: you');
      await button(page, 'Settle').click();
      await dialog(page).getByLabel('Amount in EUR').fill('500,000');
      await dialog(page).getByLabel('Reference of the settlement').fill('QLM-PART-1');
      await dialog(page).getByRole('button', { name: 'Settle 500,000.00 EUR' }).click();
      await expect(main(page)).toContainText('1,500,000.00 EUR is left');
      await signOut(page);

      await signIn(page, 'user-nora');
      await expect(main(page).getByRole('link', { name: id })).toBeVisible();
      await ownOnly.click();
      await expect(main(page)).toContainText('1 case matches');
      await expect(main(page).getByRole('link', { name: kept })).toBeVisible();
      await expect(main(page).getByRole('link', { name: id })).toHaveCount(0);
      await signOut(page);

      await signIn(page, 'user-niels');
      await ownOnly.click();
      await expect(main(page)).toContainText('1 case matches');
      await expect(main(page)).toContainText('500,000.00 of 2,000,000.00 EUR settled');
      expect(await savedCases(page)).toEqual([
        `${id},2027-03-10T09:00:00.000Z,PARTIALLY_SETTLED,Copperfield Assets,BUY,BTC,EUR,2000000.00,` +
          'Quarry Lane Markets,0.40,8000.00,Nora Lind,QLM-PART-1,500000.00',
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
