import type { APIRequestContext, Locator, Page, Route } from '@playwright/test';
import type { Case, CasePage, Client } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import { expectAccessible } from '../support/accessibility.js';
import { expect, test } from '../support/app.js';

const CASES = '**/api/cases';

const heading = (page: Page, name: string) => page.getByRole('heading', { name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const main = (page: Page) => page.getByRole('main');
const confirmation = (page: Page) => heading(page, '3. Check and confirm');
const openQuestion = (page: Page) => heading(page, 'Was the case created?');

interface Entry {
  readonly client?: string;
  readonly currency?: string;
  readonly amount?: string;
}

async function enterTrade(page: Page, entry: Entry = {}) {
  const { client = 'client-03', currency = 'EUR', amount = '600,000' } = entry;
  await page.getByLabel('Client').selectOption(client);
  await page.getByRole('radio', { name: 'Buy' }).check();
  await page.getByRole('radio', { name: 'Bitcoin (BTC)' }).check();
  await page.getByLabel('Currency').selectOption(currency);
  await page.getByLabel('Amount').fill(amount);
}

/** From an open page to the confirmation of a trade with Quarry Lane Markets. */
async function goToConfirmation(page: Page, entry?: Entry): Promise<void> {
  await enterTrade(page, entry);
  await button(page, 'Find a desk').click();
  await button(page, 'Choose Quarry Lane Markets').click();
  await expect(confirmation(page)).toBeFocused();
}

/** What happens to the next request for a new case, and only to that one. */
async function onNextCreation(page: Page, handle: (route: Route) => Promise<void>): Promise<void> {
  await page.route(CASES, handle, { times: 1 });
}

/** The server stores the case, and its answer never arrives. */
async function loseNextAnswer(page: Page): Promise<void> {
  await onNextCreation(page, async (route) => {
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
}

/** The answer to the next creation waits until the returned function is called. */
async function holdNextAnswer(page: Page): Promise<{ stored: Promise<void>; release: () => void }> {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  let store: () => void = () => undefined;
  const stored = new Promise<void>((resolve) => (store = resolve));
  await onNextCreation(page, async (route) => {
    const response = await route.fetch();
    store();
    await released;
    // The page that asked may be gone by now.
    await route.fulfill({ response }).catch(() => undefined);
  });
  return { stored, release };
}

async function casesOf(person: APIRequestContext): Promise<CasePage> {
  return (await (await person.get('/api/cases')).json()) as CasePage;
}

/** The page shows the only case there is. */
async function expectOnlyCase(page: Page, person: APIRequestContext): Promise<void> {
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  const { items, total } = await casesOf(person);
  expect(total).toBe(1);
  expect(page.url()).toContain(`/cases/${items[0]!.id}`);
}

async function signOut(page: Page): Promise<void> {
  await button(page, 'Sign out').click();
  await expect(heading(page, 'Sign in')).toBeVisible();
}

test.beforeEach(async ({ resetData }) => resetData());

test('the desks are shown with fees and reasons', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await expect(main(page)).toContainText('becomes a case when you confirm it');
  await enterTrade(page);
  await button(page, 'Find a desk').click();
  await expect(heading(page, '2. Choose a desk')).toBeFocused();

  const desks = main(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading') });
  await expect(desks).toHaveCount(5);
  await expect(desks.nth(0)).toContainText('Quarry Lane Markets');
  await expect(desks.nth(0)).toContainText('2,400.00 EUR');
  await expect(desks.nth(0)).toContainText('0.40 %');
  await expect(desks.nth(0)).toContainText('Lowest fee');
  await expect(desks.nth(1)).toContainText('Tidewater Exchange');
  await expect(desks.nth(1)).toContainText('2,700.00 EUR');
  await expect(desks.nth(1)).not.toContainText('Lowest fee');
  const outside = 'The desk does not take clients from this jurisdiction (France).';
  await expect(desks.nth(2)).toContainText('Ironwood Settlement');
  await expect(desks.nth(2)).toContainText(outside);
  await expect(desks.nth(3)).toContainText('Larkspur Trading House');
  await expect(desks.nth(3)).toContainText('We have no agreement with Larkspur Trading House.');
  await expect(desks.nth(4)).toContainText('Saltmarsh Brokerage');
  await expect(desks.nth(4)).toContainText(outside);
  await expect(main(page)).toContainText(/Checked .*10 Mar 2027/);
  await expect(main(page).getByRole('button', { name: /^Choose/ })).toHaveCount(2);
});

test('a full desk says that both teams count', async ({ apiAs, page, signIn }) => {
  const open = async (person: APIRequestContext, clientId: string, amount: string) => {
    const trade = { clientId, side: 'BUY', asset: 'BTC', currency: 'GBP', amount };
    const data = { ...trade, deskId: 'desk-tidewater', requestId: randomUUID() };
    const answer = await person.post('/api/cases', { data });
    expect(answer.status(), await answer.text()).toBe(201);
    return (await answer.json()) as Case;
  };
  const sami = await apiAs('user-sami');
  const ofSouth = [
    await open(sami, 'client-05', '1000000'),
    await open(sami, 'client-05', '1000000'),
    await open(sami, 'client-05', '600000'),
  ];
  await open(await apiAs('user-nora'), 'client-12', '400000');

  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await enterTrade(page, { client: 'client-12', currency: 'GBP', amount: '100,000' });
  await button(page, 'Find a desk').click();

  const refusal = main(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Tidewater Exchange' }) });
  await expect(refusal).toContainText(
    'the open cases in GBP of both teams at the desk would exceed its limit of 3,000,000.00 GBP',
  );
  await expect(refusal).toContainText('The desk counts both teams together.');
  await expect(refusal).toContainText('cases of the other team would not be in your list');
  const text = await page.locator('body').innerText();
  for (const { id, clientName, createdBy } of ofSouth) {
    for (const fact of [id, clientName, createdBy.name]) expect(text).not.toContain(fact);
  }
  expect(text).not.toMatch(/South|2,600,000|1,000,000|600,000/);
  await expectAccessible(page, 'the refusal of a full desk');
});

test('a request above 500,000.00 becomes a pending case', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  for (const fact of [
    'Copperfield Assets, France',
    'Buy Bitcoin (BTC)',
    '600,000.00 EUR',
    'Quarry Lane Markets',
    '2,400.00 EUR',
    'An approver of your team must agree',
  ]) {
    await expect(main(page)).toContainText(fact);
  }
  await button(page, 'Create the case').click();
  const nora = await apiAs('user-nora');
  await expectOnlyCase(page, nora);
  expect((await casesOf(nora)).items[0]).toMatchObject({
    status: 'PENDING',
    clientId: 'client-03',
    side: 'BUY',
    asset: 'BTC',
    currency: 'EUR',
    amount: '600000.00',
    deskId: 'desk-quarry',
  });
  await expect(main(page)).toContainText('The case is created');
});

test('a request up to 500,000.00 is approved at once', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await enterTrade(page, { amount: '500,000.00' });
  await expect(main(page)).toContainText('No approval is needed');
  await goToConfirmation(page, { amount: '500,000.00' });
  await expect(main(page)).toContainText('No approval is needed');
  await button(page, 'Create the case').click();
  const nora = await apiAs('user-nora');
  await expectOnlyCase(page, nora);
  expect((await casesOf(nora)).items[0]).toMatchObject({ status: 'APPROVED' });
});

test('an approver is told that another one must agree', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nadia');
  await page.goto('/cases/new');
  await goToConfirmation(page, { amount: '500,000.01' });
  await expect(main(page)).toContainText('Another approver of your team must agree');
  await expect(main(page)).toContainText('you cannot approve your own request');
  await button(page, 'Create the case').click();
  const nadia = await apiAs('user-nadia');
  await expectOnlyCase(page, nadia);
  expect((await casesOf(nadia)).items[0]).toMatchObject({ status: 'PENDING' });
});

test('a request above 1,500,000.00 says that two must approve', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await enterTrade(page, { amount: '2,000,000' });
  await expect(main(page)).toContainText('Two different approvers of your team must approve');
  await goToConfirmation(page, { amount: '2,000,000' });
  await expect(main(page)).toContainText('Two different approvers of your team must approve');
  await expect(main(page)).toContainText('Both approvals must come before 17:00, Berlin time');
  await button(page, 'Create the case').click();
  const nora = await apiAs('user-nora');
  await expectOnlyCase(page, nora);
  expect((await casesOf(nora)).items[0]).toMatchObject({ status: 'PENDING', approvalsNeeded: 2 });
});

test.describe('an impatient click creates one case', () => {
  const impatience: Record<string, (create: Locator) => Promise<void>> = {
    'a double click': (create) => create.dblclick(),
    'Enter twice': async (create) => {
      await create.press('Enter');
      await create.press('Enter');
    },
  };
  for (const [name, act] of Object.entries(impatience)) {
    test(name, async ({ apiAs, page, signIn }) => {
      await signIn(page, 'user-nora');
      await page.goto('/cases/new');
      await goToConfirmation(page);
      let sent = 0;
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().endsWith('/api/cases')) sent += 1;
      });
      const { stored, release } = await holdNextAnswer(page);
      await act(page.getByRole('button', { name: /^Creat/ }));
      await stored;
      await expect(button(page, 'Creating the case…')).toBeVisible();
      release();
      await expectOnlyCase(page, await apiAs('user-nora'));
      expect(sent).toBe(1);
    });
  }

  test('a double click on a desk does not confirm', async ({ apiAs, page, signIn }) => {
    await signIn(page, 'user-nora');
    await page.goto('/cases/new');
    await goToConfirmation(page);
    // The second click of a pair whose first one opened the confirmation.
    await button(page, 'Create the case').dispatchEvent('click', { detail: 2 });
    await expect(button(page, 'Create the case')).toBeVisible();
    expect((await casesOf(await apiAs('user-nora'))).total).toBe(0);
  });
});

test.describe('a lost answer does not create a second case', () => {
  for (const reloads of [false, true]) {
    test(reloads ? 'after a reload' : 'when trying again', async ({ apiAs, page, signIn }) => {
      await signIn(page, 'user-nora');
      await page.goto('/cases/new');
      await goToConfirmation(page);
      await loseNextAnswer(page);
      await button(page, 'Create the case').click();
      await expect(openQuestion(page)).toBeFocused();
      if (reloads) await page.reload();
      await expect(main(page)).toContainText('never creates a second case');
      await expect(main(page)).toContainText('600,000.00 EUR');
      await button(page, 'Try again').click();
      await expectOnlyCase(page, await apiAs('user-nora'));
    });
  }
});

test('a server error does not create a second case', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  const nora = await apiAs('user-nora');
  for (const [index, status] of [500, 502, 504].entries()) {
    await page.goto('/cases/new');
    await goToConfirmation(page);
    await onNextCreation(page, async (route) => {
      await route.fetch();
      await route.fulfill({ status, contentType: 'text/html', body: '<h1>Bad gateway</h1>' });
    });
    await button(page, 'Create the case').click();
    await expect(openQuestion(page)).toBeVisible();
    await button(page, 'Try again').click();
    await expect(page).toHaveURL(/\/cases\/case-\d+$/);
    const { items, total } = await casesOf(nora);
    expect(total, `after ${status}`).toBe(index + 1);
    expect(page.url()).toContain(items[0]!.id);
  }
});

test('an answer that is not from the API proves nothing', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  const nora = await apiAs('user-nora');
  for (const [index, status] of [200, 403].entries()) {
    await page.goto('/cases/new');
    await goToConfirmation(page);
    await onNextCreation(page, async (route) => {
      await route.fetch();
      await route.fulfill({ status, contentType: 'text/html', body: '<h1>Company network</h1>' });
    });
    await button(page, 'Create the case').click();
    await expect(openQuestion(page)).toBeVisible();
    await button(page, 'Try again').click();
    await expect(page).toHaveURL(/\/cases\/case-\d+$/);
    expect((await casesOf(nora)).total, `after ${status}`).toBe(index + 1);
  }
});

test('an ended session does not create a second case', async ({ apiAs, asOf, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await loseNextAnswer(page);
  await button(page, 'Create the case').click();
  await expect(openQuestion(page)).toBeVisible();

  await asOf('2027-03-10T17:30:00Z');
  await button(page, 'Try again').click();
  await expect(heading(page, 'Sign in')).toBeVisible();
  await signIn(page, 'user-nora');
  await expect(openQuestion(page)).toBeVisible();
  await button(page, 'Try again').click();
  await expectOnlyCase(page, await apiAs('user-nora'));
});

test.describe('leaving before the answer does not create a second case', () => {
  test('by a reload', async ({ apiAs, page, signIn }) => {
    await signIn(page, 'user-nora');
    await page.goto('/cases/new');
    await goToConfirmation(page);
    const { stored, release } = await holdNextAnswer(page);
    await button(page, 'Create the case').click();
    await stored;
    await page.reload();
    release();
    await expect(openQuestion(page)).toBeVisible();
    await expect(page).toHaveURL('/cases/new');
    await button(page, 'Try again').click();
    await expectOnlyCase(page, await apiAs('user-nora'));
  });

  test('to another page', async ({ apiAs, page, signIn }) => {
    await signIn(page, 'user-nora');
    await page.goto('/cases/new');
    await goToConfirmation(page);
    const { stored, release } = await holdNextAnswer(page);
    await button(page, 'Create the case').click();
    await stored;
    const navigation = page.getByRole('navigation', { name: 'Main' });
    await navigation.getByRole('link', { name: 'Clients' }).click();
    await expect(heading(page, 'Clients')).toBeVisible();
    const answered = page.waitForResponse(CASES);
    release();
    await (await answered).finished();
    await navigation.getByRole('link', { name: 'New request' }).click();
    await expect(openQuestion(page)).toBeVisible();
    await button(page, 'Try again').click();
    await expectOnlyCase(page, await apiAs('user-nora'));
  });
});

test('an open question is settled before a new request', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await onNextCreation(page, (route) => route.abort());
  await button(page, 'Create the case').click();
  await expect(openQuestion(page)).toBeVisible();
  await expect(main(page)).toContainText('may already exist');
  await expect(page.getByLabel('Amount')).toHaveCount(0);

  await main(page).getByRole('link', { name: 'Look at the cases first' }).click();
  await expect(page).toHaveURL('/cases');
  await page.goBack();
  await expect(openQuestion(page)).toBeVisible();

  const notThere = button(page, 'The case is not there');
  await notThere.click();
  const dialog = page.getByRole('dialog', { name: 'Start a new request?' });
  await expect(dialog).toContainText('may still arrive');
  await expect(dialog.getByRole('button', { name: 'Go back' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(notThere).toBeFocused();

  await notThere.click();
  await expect(dialog.getByRole('button')).toHaveText([
    'Go back',
    'Start a new request',
    'Try again',
  ]);
  await dialog.getByRole('button', { name: 'Start a new request' }).click();
  await expect(heading(page, '1. Enter the trade')).toBeFocused();
  await expect(page.getByLabel('Amount')).toHaveValue('600,000');
  await goToConfirmation(page, { amount: '700,000' });
  await button(page, 'Create the case').click();
  const nora = await apiAs('user-nora');
  await expectOnlyCase(page, nora);
  expect((await casesOf(nora)).items[0]).toMatchObject({ amount: '700000.00' });
});

test('starting anew offers the safe way first', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await loseNextAnswer(page);
  await button(page, 'Create the case').click();
  await button(page, 'The case is not there').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).click();
  await expectOnlyCase(page, await apiAs('user-nora'));
});

test('a refused retry settles the open question', async ({ apiAs, asOf, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await onNextCreation(page, (route) => route.abort());
  await button(page, 'Create the case').click();
  await expect(openQuestion(page)).toBeVisible();

  await asOf('2027-03-10T16:15:00Z'); // 17:15 in Berlin and 16:15 in London
  await button(page, 'Try again').click();
  const notice = main(page).getByRole('alert');
  await expect(notice).toContainText('No case was created');
  await expect(notice).toContainText('The desk is closed now.');
  await expect(page.getByLabel('Amount')).toHaveValue('600,000');
  expect((await casesOf(await apiAs('user-nora'))).total).toBe(0);

  await button(page, 'Search again').click();
  await expect(button(page, 'Choose Tidewater Exchange')).toBeVisible();
  await expect(button(page, 'Choose Quarry Lane Markets')).toHaveCount(0);
});

test('a refused retry keeps its entry whatever the address says', async ({
  asOf,
  page,
  signIn,
}) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await onNextCreation(page, (route) => route.abort());
  await button(page, 'Create the case').click();
  await expect(openQuestion(page)).toBeVisible();

  await page.goto('/cases/new?clientId=client-01');
  await expect(openQuestion(page)).toBeVisible();
  await asOf('2027-03-10T16:15:00Z'); // 17:15 in Berlin
  await button(page, 'Try again').click();
  await expect(main(page).getByRole('alert')).toContainText('No case was created');
  await expect(page).toHaveURL('/cases/new');
  await expect(page.getByLabel('Client')).toHaveValue('client-03');
  await expect(page.getByLabel('Amount')).toHaveValue('600,000');
});

test('a finished or changed request is never sent again', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  const nora = await apiAs('user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await button(page, 'Create the case').click();
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  await page.goBack();
  await expect(heading(page, '1. Enter the trade')).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveValue('');
  await expect(page.getByLabel('Client')).toHaveValue('');

  await goToConfirmation(page);
  await button(page, 'Go back and change').click();
  await expect(heading(page, '2. Choose a desk')).toBeFocused();
  await page.getByLabel('Amount').fill('700,000');
  await button(page, 'Find a desk').click();
  await button(page, 'Choose Tidewater Exchange').click();
  await expect(main(page)).toContainText('700,000.00 EUR');
  await button(page, 'Create the case').click();
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  const { items, total } = await casesOf(nora);
  expect(total).toBe(2);
  expect(items[0]).toMatchObject({ amount: '700000.00', deskId: 'desk-tidewater' });
});

test('a draft belongs to one person', async ({ apiAs, page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await loseNextAnswer(page);
  await button(page, 'Create the case').click();
  await expect(openQuestion(page)).toBeVisible();

  await signOut(page);
  await signIn(page, 'user-sami');
  await page.goto('/cases/new');
  await expect(page.getByLabel('Amount')).toHaveValue('');
  await expect(openQuestion(page)).toHaveCount(0);
  await expect(page.getByText('Copperfield')).toHaveCount(0);

  await signOut(page);
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await expect(openQuestion(page)).toBeVisible();
  await button(page, 'Try again').click();
  await expectOnlyCase(page, await apiAs('user-nora'));
});

test('a foreign client in the address chooses nothing', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  for (const clientId of ['client-05', 'client-none', '%00']) {
    await page.goto(`/cases/new?clientId=${clientId}`);
    await expect(main(page).getByText('The link names a client')).toBeVisible();
    await expect(page.getByLabel('Client')).toHaveValue('');
  }
  await goToConfirmation(page);
  await expect(main(page)).toContainText('Copperfield Assets, France');
});

test('a client from the address replaces the draft', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await goToConfirmation(page);
  await page.goto('/cases/new?clientId=client-01');
  await expect(page.getByLabel('Client')).toHaveValue('client-01');
  await expect(page.getByLabel('Amount')).toHaveValue('');
  await expect(confirmation(page)).toHaveCount(0);
  await expect(button(page, 'Choose Quarry Lane Markets')).toHaveCount(0);

  // What is entered afterwards survives a reload.
  await enterTrade(page, { client: 'client-04' });
  await page.reload();
  await expect(page.getByLabel('Client')).toHaveValue('client-04');

  await goToConfirmation(page);
  await onNextCreation(page, (route) => route.abort());
  await button(page, 'Create the case').click();
  await expect(openQuestion(page)).toBeVisible();
  await page.goto('/cases/new?clientId=client-01');
  await expect(openQuestion(page)).toBeVisible();
  await expect(main(page)).toContainText('Copperfield Assets, France');
  await button(page, 'The case is not there').click();
  await button(page, 'Start a new request').click();
  await expect(page.getByLabel('Client')).toHaveValue('client-01');
});

test('clients with the same name are told apart', async ({ apiAs, page, signIn }) => {
  const adam = await apiAs('user-adam');
  const file =
    'id,name,jurisdiction,consentExpiresOn,teamId\n' +
    'twin-a,Twin Holdings,DE,2028-12-31,team-north\n' +
    'twin-b,Twin Holdings,DE,2028-12-31,team-north\n';
  const imported = await adam.post('/api/clients/import', {
    headers: { 'Content-Type': 'text/csv' },
    data: file,
  });
  expect(imported.status()).toBe(200);
  const nora = await apiAs('user-nora');
  const clients = (await (await nora.get('/api/clients')).json()) as Client[];
  expect(clients.filter(({ name }) => name === 'Twin Holdings')).toHaveLength(2);

  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  const twins = page.getByLabel('Client').getByRole('option', { name: /^Twin Holdings/ });
  await expect(twins).toHaveText([
    'Twin Holdings, Germany, number twin-a',
    'Twin Holdings, Germany, number twin-b',
  ]);
  await goToConfirmation(page, { client: 'twin-b' });
  await expect(main(page)).toContainText('Twin Holdings, Germany, number twin-b');
  await button(page, 'Create the case').click();
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  expect((await casesOf(nora)).items[0]).toMatchObject({ clientId: 'twin-b' });
});

test('a wrong amount is explained in view on a phone', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/cases/new');
  await enterTrade(page, { amount: '1.000.000,50' });
  await page.getByLabel('Amount').press('Enter');
  const problem = page.getByText('Commas or spaces go between thousands');
  await expect(problem).toBeVisible();
  const bottomOfProblem = async () => {
    const box = await problem.boundingBox();
    return box ? box.y + box.height : Infinity;
  };
  const navigation = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
  await expect.poll(bottomOfProblem).toBeLessThanOrEqual(navigation!.y);
});

test('a failed search is not an answer', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await enterTrade(page);
  const failure = { status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' };

  await page.route('**/api/eligibility', (route) => route.fulfill(failure), { times: 1 });
  await button(page, 'Find a desk').click();
  await expect(main(page).getByRole('alert')).toContainText('The desks could not be checked');
  await expect(page.getByText('No desk can take')).toHaveCount(0);
  await expect(page.getByLabel('Amount')).toHaveValue('600,000');
  await button(page, 'Try again').click();
  await expect(button(page, 'Choose Quarry Lane Markets')).toBeVisible();

  for (const [path, words] of [
    ['**/api/clients', 'The clients could not be loaded'],
    ['**/api/desks', 'The desks could not be loaded'],
  ] as const) {
    await page.route(path, (route) => route.fulfill(failure));
    await page.reload();
    await expect(main(page).getByRole('alert')).toContainText(words);
    await expect(page.getByText('No desk can take')).toHaveCount(0);
    await page.unroute(path);
    await button(page, 'Try again').click();
    await expect(page.getByLabel('Amount')).toHaveValue('600,000');
  }
});

/** Goes on with the Tab key until the control has the focus. */
async function tabTo(page: Page, control: Locator): Promise<void> {
  const hasFocus = () => control.evaluate((element) => element === document.activeElement);
  for (let presses = 0; presses < 40; presses += 1) {
    if (await hasFocus()) return;
    await page.keyboard.press('Tab');
  }
  await expect(control).toBeFocused();
}

test('a new request works by keyboard at both widths', async ({ apiAs, page, signIn }) => {
  test.slow(); // sixteen screens, each with a whole axe run
  const { keyboard } = page;
  await signIn(page, 'user-nora');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      const where = `at ${width} px in ${colorScheme}`;
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/cases/new');
      await expect(page.getByLabel('Client')).toBeVisible();

      await tabTo(page, button(page, 'Find a desk'));
      await keyboard.press('Enter');
      await expect(page.getByLabel('Client')).toBeFocused();
      await expectAccessible(page, `An incomplete entry ${where}`);

      await keyboard.type('Copper');
      await expect(page.getByLabel('Client')).toHaveValue('client-03');
      await tabTo(page, page.getByRole('radio', { name: 'Buy' }));
      await keyboard.press('Space');
      await tabTo(page, page.getByRole('radio', { name: 'Bitcoin (BTC)' }));
      await keyboard.press('Space');
      await tabTo(page, page.getByLabel('Currency'));
      await keyboard.type('EUR');
      await tabTo(page, page.getByLabel('Amount'));
      await keyboard.type('600,000');
      await keyboard.press('Enter');
      await expect(heading(page, '2. Choose a desk')).toBeFocused();
      const choose = button(page, 'Choose Quarry Lane Markets');
      await expect(choose).toBeVisible();
      await expectAccessible(page, `The desks ${where}`);

      await tabTo(page, choose);
      await keyboard.press('Enter');
      await expect(confirmation(page)).toBeFocused();
      await expectAccessible(page, `The confirmation ${where}`);

      await onNextCreation(page, (route) => route.abort());
      await tabTo(page, button(page, 'Create the case'));
      await keyboard.press('Enter');
      await expect(openQuestion(page)).toBeFocused();
      await expectAccessible(page, `The open question ${where}`);

      await tabTo(page, button(page, 'Try again'));
      await keyboard.press('Enter');
      await expect(page).toHaveURL(/\/cases\/case-\d+$/);
    }
  }
  const { total, items } = await casesOf(await apiAs('user-nora'));
  expect(total).toBe(4);
  expect(items.map(({ status }: Pick<Case, 'status'>) => status)).not.toContain('APPROVED');
});
