import type { APIRequestContext, Page } from '@playwright/test';
import type { Case, CreateCaseRequest, TeamMember } from '@otc/contract';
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

test('a case is settled at once by keyboard', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'), { amount: '400000' });
  await signIn(page, 'user-niels');
  await openCase(page, id);
  await button(page, 'Settle').focus();
  await page.keyboard.press('Enter');
  await expect(amount(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(reference(page)).toBeFocused();
  await page.keyboard.type('QLM-2027-0311');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main').getByText('You settled the case')).toBeVisible();
  await expect(history(page)).toContainText('QLM-2027-0311');
});

/** `POST` requests to settle that the page sends from now on. */
function countSettling(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/settle')) sent.push(request.url());
  });
  return sent;
}

const amount = (page: Page) => dialog(page).getByLabel('Amount in EUR');
const reference = (page: Page) => dialog(page).getByLabel('Reference of the settlement');

test('a large case is approved by two people on the screen', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'), { amount: '2000000' });
  const main = page.getByRole('main');
  const approvals = main.getByRole('list', { name: 'Approvals' });
  await signIn(page, 'user-nadia');
  await openCase(page, id);
  await button(page, 'Approve').click();
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  await expect(main.getByText('You approved the case')).toBeVisible();
  await expect(main.getByText('1 of 2')).toBeVisible();
  await expect(main.getByText('One more approval is needed.', { exact: true })).toBeVisible();
  await expect(approvals.getByRole('listitem')).toHaveText([/^Nadia Berg.*10 Mar 2027, /]);
  await expect(main).not.toContainText('can go ahead');
  await expect(main.getByRole('button')).toHaveText(['Reject', 'Cancel the case', 'Hand over']);

  await signOut(page);
  await signIn(page, 'user-noah');
  await openCase(page, id);
  await button(page, 'Approve').click();
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  await expect(main.getByText('You approved the case')).toBeVisible();
  await expect(main).toContainText('The trade can go ahead');
  await expect(approvals.getByRole('listitem')).toHaveText([/^Nadia Berg/, /^Noah Vance/]);
  await expect(main.getByText('1 of 2')).toHaveCount(0);
  await expect(button(page, 'Settle')).toBeVisible();
});

test('the second approver needs no reload', async ({ apiAs, page, signIn }) => {
  const created = await createCase(await apiAs('user-nora'), { amount: '2000000' });
  await signIn(page, 'user-noah');
  await openCase(page, created.id);
  await button(page, 'Approve').click();
  await act(await apiAs('user-nadia'), created, 'approve');
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  const main = page.getByRole('main');
  await expect(main.getByText('You approved the case')).toBeVisible();
  await expect(main.getByText('Nadia Berg approved it before that.')).toBeVisible();
  await expect(main).toContainText('The trade can go ahead');
});

test('a case is settled in parts on the screen', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'), { amount: '400000' });
  const main = page.getByRole('main');
  const settlements = main.getByRole('list', { name: 'Settlements' }).getByRole('listitem');
  await signIn(page, 'user-niels');
  await openCase(page, id);
  await button(page, 'Settle').click();
  await expect(amount(page)).toHaveValue('400,000.00');
  await amount(page).fill('150,000');
  await reference(page).fill('REF-1');
  await dialog(page).getByRole('button', { name: 'Settle 150,000.00 EUR' }).click();
  await expect(main.getByText('You settled 150,000.00 EUR of this case')).toBeVisible();
  await expect(main.getByText('Partly settled', { exact: true })).toBeVisible();
  const progress = main.getByRole('region', { name: 'Settled so far', exact: true });
  await expect(progress).toContainText('150,000.00 EUR');
  await expect(progress).toContainText('250,000.00 EUR');
  await expect(settlements).toHaveText([/150,000\.00 EUR.*REF-1.*Niels Aro.*10 Mar 2027, /]);

  await button(page, 'Settle').click();
  await expect(amount(page)).toHaveValue('250,000.00');
  await reference(page).fill('REF-2');
  await dialog(page).getByRole('button', { name: 'Settle 250,000.00 EUR, the rest' }).click();
  await expect(main.getByText('You settled the rest of this case')).toBeVisible();
  await expect(main.getByText('Settled', { exact: true }).first()).toBeVisible();
  await expect(settlements).toHaveText([/150,000\.00 EUR.*REF-1/, /250,000\.00 EUR.*REF-2/]);
  await expect(main.getByRole('button')).toHaveCount(0);
});

test('an outdated rest is not settled', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const created = await createCase(nora, { amount: '400000' });
  await signIn(page, 'user-niels');
  await openCase(page, created.id);
  const sent = countSettling(page);
  await button(page, 'Settle').click();
  await reference(page).fill('REF-1');
  await act(nora, created, 'settle', { amount: '150000', reference: 'REF-N' });
  await dialog(page).getByRole('button', { name: 'Settle the case' }).click();
  await expect(dialog(page)).toContainText('Nora Lind settled 150,000.00 EUR of it');
  await expect(dialog(page)).toContainText('Only 250,000.00 EUR is left');
  await expect(amount(page)).toHaveValue('400,000.00');
  await expect(reference(page)).toHaveValue('REF-1');
  expect(sent).toEqual([]);
  await dialog(page).getByRole('button', { name: 'Go back' }).click();
  await expect(history(page).getByRole('listitem')).toHaveCount(2);
});

test('an outdated part is not settled', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const created = await createCase(nora, { amount: '400000' });
  await signIn(page, 'user-niels');
  await openCase(page, created.id);
  const sent = countSettling(page);
  await button(page, 'Settle').click();
  await amount(page).fill('150000');
  await reference(page).fill('REF-1');
  await act(nora, created, 'settle', { amount: '150000', reference: 'REF-N' });
  const settle = dialog(page).getByRole('button', { name: 'Settle 150,000.00 EUR' });
  await settle.click();
  await expect(dialog(page)).toContainText('Nora Lind settled 150,000.00 EUR of it');
  await expect(dialog(page)).toContainText('250,000.00 EUR is left');
  await expect(amount(page)).toHaveValue('150000');
  await expect(reference(page)).toHaveValue('REF-1');
  expect(sent).toEqual([]);

  await settle.click();
  const main = page.getByRole('main');
  await expect(main.getByText('You settled 150,000.00 EUR of this case')).toBeVisible();
  await expect(main).toContainText('100,000.00 EUR is left');
  expect(sent).toHaveLength(1);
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

const newOwner = (page: Page) => dialog(page).getByLabel('New owner');
const NIELS = 'Niels Aro (Trader)';

/** Opens the dialog, chooses the person and writes a note. */
async function chooseReceiver(page: Page, option: string, note: string): Promise<void> {
  await button(page, 'Hand over').click();
  await newOwner(page).selectOption(option);
  await dialog(page).getByLabel('Note').fill(note);
}

test('a case is handed over on the screen', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'));
  const main = page.getByRole('main');
  await signIn(page, 'user-nora');
  await openCase(page, id);
  await chooseReceiver(page, NIELS, 'On holiday until Monday');
  await dialog(page).getByRole('button', { name: 'Hand over to Niels Aro' }).click();
  await expect(main.getByText('You handed the case over to Niels Aro')).toBeVisible();
  await expect(main.getByText('Owner: Niels Aro')).toBeVisible();
  await expect(main).toContainText(
    'Niels Aro owns the case now. No message is sent, so tell Niels Aro.',
  );
  await expect(main.getByRole('definition').filter({ hasText: /^Niels Aro$/ })).toHaveCount(1);
  await expect(main.getByRole('definition').filter({ hasText: /^Nora Lind$/ })).toHaveCount(1);
  await expect(history(page).getByRole('listitem').last()).toContainText(
    /Nora Lind handed the case over to Niels Aro.*Note: On holiday until Monday/,
  );
  await expect(main.getByRole('button')).toHaveCount(0);
  await main.getByRole('link', { name: 'Go to the cases' }).click();
  await expect(heading(page, 'Cases')).toBeVisible();

  await signOut(page);
  await signIn(page, 'user-niels');
  await openCase(page, id);
  await expect(main.getByText('Owner: you')).toBeVisible();
  await expect(main.getByText(/^Nora Lind handed it over on /)).toBeVisible();
  await expect(main.getByRole('button')).toHaveText(['Cancel the case', 'Hand over']);
});

test('an approver takes a case over', async ({ apiAs, page, signIn }) => {
  const { id } = await createCase(await apiAs('user-nora'));
  const main = page.getByRole('main');
  await signIn(page, 'user-nadia');
  await openCase(page, id);
  await button(page, 'Hand over or take over').click();
  await expect(newOwner(page).getByRole('option')).toHaveText([
    'Choose a person',
    'You (Approver)',
    NIELS,
    'Noah Vance (Approver)',
  ]);
  await newOwner(page).selectOption('You (Approver)');
  await expect(dialog(page)).toContainText(
    'You can then never approve or reject this case. After this, only Noah Vance can approve or reject it.',
  );
  await dialog(page).getByRole('button', { name: 'Take the case over' }).click();
  await expect(main.getByText('You took the case over')).toBeVisible();
  await expect(history(page)).toContainText('Nadia Berg took the case over from Nora Lind');
  await expect(main.getByRole('button')).toHaveText(['Cancel the case', 'Hand over']);
});

test('a case that moved on is not handed over', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const nadia = await apiAs('user-nadia');
  const main = page.getByRole('main');
  await signIn(page, 'user-nora');
  for (const [path, data, words] of [
    ['handover', { userId: 'user-niels' }, 'Nadia Berg handed it over to Niels Aro'],
    ['cancel', {}, 'Nadia Berg cancelled it'],
  ] as const) {
    const created = await createCase(nora);
    await openCase(page, created.id);
    await chooseReceiver(page, 'Noah Vance (Approver)', 'On holiday');
    await act(nadia, created, path, data);
    await dialog(page).getByRole('button', { name: 'Hand over to Noah Vance' }).click();
    const alert = main.getByRole('alert');
    await expect(alert).toContainText('You did not hand the case over');
    await expect(alert).toContainText(words);
    await expect(alert).toContainText('You had chosen Noah Vance, with the note On holiday');
    await expect(alert).toBeFocused();
    await expect(main.getByRole('button')).toHaveCount(0);
  }

  const large = await createCase(nora, { amount: '2000000' });
  await openCase(page, large.id);
  await chooseReceiver(page, NIELS, 'On holiday');
  await act(nadia, large, 'approve');
  await dialog(page).getByRole('button', { name: 'Hand over to Niels Aro' }).click();
  await expect(main.getByText('You handed the case over to Niels Aro')).toBeVisible();
  await expect(main.getByText('Nadia Berg approved it before that.')).toBeVisible();
  await expect(main.getByText('1 of 2')).toBeVisible();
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
  const nora = await apiAs('user-nora');
  const created = await createCase(nora);
  const reason = `<script>document.title = 'gone'</script>`.padEnd(500, 'x');
  await act(await apiAs('user-nadia'), created, 'reject', { reason });
  const parts = await createCase(nora, { amount: '400000' });
  for (let count = 0; count < 20; count += 1)
    await act(nora, parts, 'settle', { amount: '10000.01', reference: reason });
  await signIn(page, 'user-nora');
  const listed = page.getByRole('list', { name: 'Settlements' }).getByRole('listitem');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await openCase(page, created.id);
    await expect(history(page)).toContainText(reason);
    await expectAccessible(page, `A long reason at ${width} px`);
    await expect(page).toHaveTitle(`${created.id} · OTC Rescue`);

    await openCase(page, parts.id);
    await expect(listed).toHaveCount(20);
    await expect(listed.last()).toContainText(reason);
    await expectNothingCutOff(page, `Twenty settlements at ${width} px`);
    await expectAccessible(page, `Twenty settlements at ${width} px`);
  }
  await expect(page).toHaveTitle(`${parts.id} · OTC Rescue`);

  await page.route(`**/api/cases/${parts.id}`, async (route) => {
    const response = await route.fetch();
    const c = (await response.json()) as Case;
    await route.fulfill({
      response,
      json: { ...c, amount: '999999999999.99', settledAmount: '111111111111.11' },
    });
  });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await openCase(page, parts.id);
    await expect(page.getByRole('region', { name: 'Settled so far', exact: true })).toContainText(
      '888,888,888,888.88 EUR',
    );
    await expectNothingCutOff(page, `Twelve digits at ${width} px`);
    await button(page, 'Settle').click();
    await expect(amount(page)).toHaveValue('888,888,888,888.88');
    await expectNothingCutOff(page, `The dialog with twelve digits at ${width} px`);
    await dialog(page).getByRole('button', { name: 'Go back' }).click();
  }
});

test('typed text is only text: a note, and long names', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const note = `<script>document.title = 'gone'</script>`.padEnd(500, 'x');
  const created = await createCase(nora);
  await act(nora, created, 'handover', { userId: 'user-niels', note });
  const longName = (name: string) => name.replace(' ', '').padEnd(200, 'w');
  await page.route(`**/api/cases/${created.id}`, async (route) => {
    const response = await route.fetch();
    const c = (await response.json()) as Case;
    const rename = <T extends { id: string; name: string }>(person: T): T => ({
      ...person,
      name: longName(person.name),
    });
    await route.fulfill({
      response,
      json: {
        ...c,
        createdBy: rename(c.createdBy),
        owner: rename(c.owner),
        previousOwners: c.previousOwners.map(rename),
        events: c.events.map((event) => ({ ...event, by: rename(event.by) })),
      },
    });
  });
  await page.route('**/api/team', async (route) => {
    const response = await route.fetch();
    const team = (await response.json()) as { id: string; name: string }[];
    await route.fulfill({
      response,
      json: team.map((person) => ({ ...person, name: longName(person.name) })),
    });
  });
  await signIn(page, 'user-nadia');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await openCase(page, created.id);
    await expect(history(page)).toContainText(note);
    await expect(page).toHaveTitle(`${created.id} · OTC Rescue`);
    await expectNothingCutOff(page, `A handover at ${width} px`);
    await expectAccessible(page, `A handover at ${width} px`);
    await button(page, 'Hand over').click();
    await newOwner(page).selectOption(`${longName('Noah Vance')} (Approver)`);
    await expect(dialog(page)).toContainText('can then never approve');
    await dialog(page).getByLabel('Note').fill(note);
    await expectNothingCutOff(page, `The dialog at ${width} px`);
    await expectAccessible(page, `The dialog at ${width} px`);
    await dialog(page).getByRole('button', { name: 'Go back' }).click();
  }

  // The same person takes it over meanwhile, so that the notice names everybody.
  await act(await apiAs('user-noah'), created, 'handover', { userId: 'user-noah' });
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, 'Cancel the case').click();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(dialog(page)).toContainText('took it over in the meantime');
  await expectNothingCutOff(page, 'The news of a handover');
});

const PHONES = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
] as const;

for (const size of PHONES) {
  test(`the dialog of a handover is compact at ${size.width} x ${size.height}`, async ({
    apiAs,
    page,
    signIn,
  }) => {
    const name = 'Maximiliane Friederike Wolkenstein-Trostburg';
    const { id } = await createCase(await apiAs('user-nora'), { amount: '2000000' });
    await page.route('**/api/team', async (route) => {
      const response = await route.fetch();
      const team = (await response.json()) as TeamMember[];
      await route.fulfill({
        response,
        json: team.map((person) => (person.id === 'user-noah' ? { ...person, name } : person)),
      });
    });
    await signIn(page, 'user-nora');
    await page.setViewportSize(size);
    await openCase(page, id);
    await button(page, 'Hand over').click();
    await newOwner(page).selectOption(`${name} (Approver)`);
    await expect(dialog(page).getByRole('alert')).toContainText('only Nadia Berg can approve');
    await expectFramed(page);
    await expectNothingCutOff(page, 'A long name on the button');
    // Its facts stand beside each other, so they take less of the small screen.
    const [trade, client] = await Promise.all(
      ['Trade', 'Client'].map((label) =>
        dialog(page).getByText(label, { exact: true }).boundingBox(),
      ),
    );
    expect(client?.y).toBe(trade?.y);
    const note = dialog(page).getByLabel('Note');
    // The buttons are framed, and what is above them scrolls in this order.
    const places = await Promise.all(
      [newOwner(page), dialog(page).getByRole('alert'), note].map(
        async (part) => (await part.boundingBox())!.y,
      ),
    );
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    await page.keyboard.press('Tab');
    await expect(note).toBeFocused();
    await expectUncovered(page);
  });

  test(`a dialog keeps its title and its buttons in view at ${size.width} x ${size.height}`, async ({
    apiAs,
    page,
    signIn,
  }) => {
    const nora = await apiAs('user-nora');
    const large = await createCase(nora, { amount: '2000000' });
    const parts = await createCase(nora, { amount: '400000' });
    for (const part of ['REF-1', 'REF-2', 'REF-3', 'REF-4', 'REF-5'])
      await act(nora, parts, 'settle', { amount: '10000', reference: part });
    await signIn(page, 'user-nadia');
    await page.setViewportSize(size);

    await openCase(page, large.id);
    await button(page, 'Approve').click();
    await expectFramed(page);
    const first = dialog(page).getByText('Trade', { exact: true });
    await expect(first).toBeInViewport({ ratio: 1 });
    await expect(dialog(page).locator(':focus')).toBeInViewport({ ratio: 1 });
    // By keyboard: the buttons are first, and before them is what scrolls.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('End');
    await expectEndReached(page);
    await expectFramed(page);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Approve')).toBeFocused();

    await openCase(page, parts.id);
    await button(page, 'Settle').click();
    await expectFramed(page);
    await expect(amount(page)).toBeFocused();
    await expectUncovered(page);
    await page.keyboard.press('Tab');
    await page.keyboard.type('REF-6');
    await expect(reference(page)).toHaveValue('REF-6');
    await expectFramed(page);
    await expectUncovered(page);
    await dialog(page).getByText('REF-5').scrollIntoViewIfNeeded();
    await expect(dialog(page).getByText('REF-5')).toBeInViewport({ ratio: 1 });
    await expectFramed(page);
  });

  test(`a refusal is in view at ${size.width} x ${size.height}`, async ({
    apiAs,
    asOf,
    page,
    signIn,
  }) => {
    const { id } = await createCase(await apiAs('user-nora'), { amount: '2000000' });
    await asOf('2027-03-10T17:00:00Z');
    await signIn(page, 'user-nadia');
    await page.setViewportSize(size);
    await openCase(page, id);
    await button(page, 'Approve').click();
    await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
    await expect(dialog(page).getByText('Not approved')).toBeInViewport({ ratio: 1 });
    await expectFramed(page);
  });
}

/** The title and every button of the dialog are wholly on the screen. */
async function expectFramed(page: Page): Promise<void> {
  await expect(dialog(page).getByRole('heading', { level: 2 })).toBeInViewport({ ratio: 1 });
  const buttons = dialog(page).getByRole('button');
  await expect(buttons).toHaveCount(2);
  for (const each of await buttons.all()) await expect(each).toBeInViewport({ ratio: 1 });
}

/** Nothing lies over the control that has the focus, at its upper and at its lower edge. */
async function expectUncovered(page: Page): Promise<void> {
  const isUncovered = await dialog(page)
    .locator(':focus')
    .evaluate((control) => {
      const { left, width, top, bottom } = control.getBoundingClientRect();
      return [top + 2, bottom - 2].every(
        (y) => document.elementFromPoint(left + width / 2, y) === control,
      );
    });
  expect(isUncovered).toBe(true);
}

/** The last words above the buttons can be read. */
async function expectEndReached(page: Page): Promise<void> {
  await expect
    .poll(() =>
      dialog(page)
        .getByText(/You cannot take your approval back/)
        .evaluate((words) => {
          const { left, bottom } = words.getBoundingClientRect();
          return document.elementFromPoint(left + 5, bottom - 5) === words;
        }),
    )
    .toBe(true);
}

/** Fails when an element of the page has more text than it shows. */
async function expectNothingCutOff(page: Page, where: string): Promise<void> {
  const cutOff = await page.evaluate(() =>
    Array.from(document.querySelectorAll('main *, dialog, dialog *, main'))
      .filter(
        (element) =>
          !element.matches('.sr-only, progress') &&
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth + 1,
      )
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(cutOff, where).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`case and approvals are accessible at both widths: ${colorScheme}`, async ({
    apiAs,
    page,
    signIn,
  }) => {
    test.setTimeout(150_000); // over thirty screens, each with a whole axe run
    const nora = await apiAs('user-nora');
    const nadia = await apiAs('user-nadia');
    const pending = await createCase(nora);
    await createCase(nadia);
    const approved = await createCase(nora);
    await act(nadia, approved, 'approve');
    const settled = await createCase(nora, { amount: '200000' });
    await act(nora, settled, 'settle', { reference: 'REF-1' });
    const large = await createCase(nora, { amount: '2000000' });
    await act(await apiAs('user-noah'), large, 'approve');
    const partly = await createCase(nora, { amount: '400000' });
    await act(nora, partly, 'settle', { amount: '150000', reference: 'REF-2' });
    await act(nora, partly, 'handover', { userId: 'user-niels', note: 'On holiday' });

    await signIn(page, 'user-nadia');
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/approvals');
      await expect(page.getByRole('list', { name: 'Waiting for your decision' })).toBeVisible();
      await expectAccessible(page, `Approvals at ${width} px`);
      for (const c of [settled, large, partly, pending, approved]) {
        await openCase(page, c.id);
        await expectAccessible(page, `${c.id} at ${width} px`);
      }
      await tryDialog(page, 'Settle', width);
      await openCase(page, pending.id);
      for (const name of ['Approve', 'Reject', 'Cancel the case', 'Hand over']) {
        await tryDialog(page, name, width);
      }
      await openCase(page, large.id);
      for (const name of ['Approve', 'Reject', 'Hand over']) await tryDialog(page, name, width);
      await openCase(page, partly.id);
      for (const name of ['Settle', 'Hand over']) await tryDialog(page, name, width);
    }
  });
}

/** Opens a dialog and leaves it by the keyboard; the focus goes in and comes back. */
async function tryDialog(page: Page, name: string, width: number): Promise<void> {
  await button(page, name).focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page).locator(':focus')).toHaveCount(1);
  if (name === 'Settle' || name === 'Reject') {
    if (name === 'Settle') {
      await expect(amount(page)).toBeFocused();
      await page.keyboard.press('Tab');
    }
    const note = name === 'Settle' ? reference(page) : dialog(page).getByLabel('Reason');
    await expect(note).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(dialog(page).locator('[aria-invalid]')).toBeFocused();
    await expect(note).toBeFocused();
  } else if (name === 'Hand over') {
    await expect(newOwner(page)).toBeFocused();
    await expect(newOwner(page).getByRole('option', { name: 'You' })).toHaveCount(1);
    // Past the note and the way out, to the button that does it.
    for (let stop = 0; stop < 3; stop += 1) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(newOwner(page)).toBeFocused();
    await expect(newOwner(page)).toHaveAttribute('aria-invalid', 'true');
    await expectAccessible(page, `${name}, nobody chosen, at ${width} px`);
    await page.keyboard.type('You');
    await expect(newOwner(page)).toHaveValue('user-nadia');
  } else if (name === 'Approve') {
    await expect(dialog(page).getByRole('button', { name: 'Go back' })).toBeFocused();
  }
  await expectAccessible(page, `${name} at ${width} px`);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, name)).toBeFocused();
}
