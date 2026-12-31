import type { APIRequestContext, Page } from '@playwright/test';
import type { Case, CasePage, CaseSummary, CreateCaseRequest } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expectAccessible } from '../support/accessibility.js';
import { expect, test } from '../support/app.js';

/** The day of the server's clock, the time of the browser's. */
const FILE_NAME = /otc-cases-2027-03-10-\d{6}\.csv/;

const main = (page: Page) => page.getByRole('main');
const caseLinks = (page: Page) => main(page).getByRole('link', { name: /^case-/ });
const rowOf = (page: Page, id: string) => main(page).getByRole('row').filter({ hasText: id });
const search = (page: Page) => page.getByRole('searchbox');
const ownOnly = (page: Page) => page.getByRole('checkbox', { name: 'Only my cases' });
const status = (page: Page) => page.getByRole('combobox', { name: 'Status' });

const smallTrade: Omit<CreateCaseRequest, 'requestId'> = {
  clientId: 'client-01',
  side: 'BUY',
  asset: 'BTC',
  currency: 'EUR',
  amount: '100000',
  deskId: 'desk-quarry',
};

async function create(
  as: APIRequestContext,
  trade: Partial<CreateCaseRequest> = {},
): Promise<string> {
  const data = { ...smallTrade, requestId: randomUUID(), ...trade };
  const answer = await as.post('/api/cases', { data });
  expect(answer.status(), await answer.text()).toBe(201);
  return ((await answer.json()) as Case).id;
}

async function createMany(
  as: APIRequestContext,
  count: number,
  trade: Partial<CreateCaseRequest> = {},
): Promise<void> {
  for (let made = 0; made < count; made += 1) await create(as, trade);
}

async function act(as: APIRequestContext, path: string, data?: unknown): Promise<void> {
  const answer = await as.post(`/api/cases/${path}`, data === undefined ? {} : { data });
  expect(answer.status(), await answer.text()).toBe(200);
}

/** A trade that a desk takes for a client of South. */
const south = { clientId: 'client-11', deskId: 'desk-tidewater' };

test.beforeEach(({ resetData }) => resetData());

test('the newest cases are shown first', async ({ apiAs, asOf, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const oldest = await create(nora);
  await act(nora, `${oldest}/settle`, { reference: 'S-1' });
  await asOf('2027-03-10T10:30:00Z');
  const newest = await create(await apiAs('user-niels'), {
    clientId: 'client-03',
    side: 'SELL',
    asset: 'ETH',
    amount: '600000.5',
  });
  await asOf('2027-03-10T09:30:00Z');
  const middle = await create(await apiAs('user-nora'));

  await asOf('2027-03-10T11:00:00Z');
  await signIn(page, 'user-nora');
  await expect(caseLinks(page)).toHaveText([newest, middle, oldest]);
  const row = rowOf(page, newest);
  for (const fact of [
    'Copperfield Assets',
    'Sell ETH',
    '600,000.50 EUR',
    'Quarry Lane Markets',
    'Waiting for approval',
    '10 Mar 2027',
    'Niels Aro',
  ]) {
    await expect(row).toContainText(fact);
  }
  await expect(rowOf(page, middle)).toContainText('Approved');
  await expect(rowOf(page, oldest)).toContainText('Settled');

  await row.click(); // in its middle: the whole row leads to the case
  await expect(page).toHaveURL(`/cases/${newest}`);
});

test('the list shows approvals and settlements at a glance', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  const nadia = await apiAs('user-nadia');
  const half = await create(nora, { amount: '2000000' });
  await act(nadia, `${half}/approve`);
  const unapproved = await create(nora, { amount: '600000' });
  const partly = await create(nora, { amount: '400000' });
  await act(nora, `${partly}/settle`, { amount: '150000.5', reference: 'S-1' });

  await signIn(page, 'user-nora');
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(rowOf(page, half)).toContainText('Approved by Nadia Berg (1 of 2)');
    await expect(rowOf(page, half)).toContainText('Waiting for 1 more approver of the team');
    await expect(rowOf(page, unapproved)).toContainText('Waiting for 1 approver of the team');
    await expect(rowOf(page, partly)).toContainText('249,999.50 EUR left');
    await expect(rowOf(page, partly)).toContainText('150,000.50 of 400,000.00 EUR settled');
    await expect(rowOf(page, partly)).not.toContainText('approver');
  }
});

test('the partly settled cases can be narrowed', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  await create(nora);
  const partly = await create(nora);
  await act(nora, `${partly}/settle`, { amount: '25000', reference: 'S-1' });
  const settled = await create(nora);
  await act(nora, `${settled}/settle`, { reference: 'S-2' });

  await signIn(page, 'user-nora');
  await expect(caseLinks(page)).toHaveCount(3);
  await expect(status(page).locator('optgroup[label="Still open"] option')).toHaveText([
    'Waiting for approval',
    'Approved, waiting to be settled',
    'Partly settled',
  ]);
  await status(page).selectOption('Partly settled');
  await expect(caseLinks(page)).toHaveText([partly]);
  await expect(page).toHaveURL('/cases?status=PARTIALLY_SETTLED');
  await page.reload();
  await expect(status(page)).toHaveValue('PARTIALLY_SETTLED');
  await expect(caseLinks(page)).toHaveText([partly]);

  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save 1 case as a file' }).click();
  const lines = (await readFile(await (await saving).path(), 'utf8')).trimEnd().split('\n');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toMatch(new RegExp(`^${partly},.*,25000\\.00\\r?$`));
});

test('a narrowed list can be sent as a link', async ({ apiAs, browser, page, signIn, baseURL }) => {
  const nora = await apiAs('user-nora');
  await createMany(nora, 21);
  await create(nora, { clientId: 'client-03' });
  await create(nora, { clientId: 'client-01', deskId: 'desk-tidewater' });

  await signIn(page, 'user-nora');
  await search(page).fill('alder');
  await status(page).selectOption('Approved, waiting to be settled');
  await page.getByRole('combobox', { name: 'Desk' }).selectOption('Quarry Lane Markets');
  await expect(main(page)).toContainText('21 cases match');
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(caseLinks(page)).toHaveCount(1);
  const ids = await caseLinks(page).allTextContents();

  const context = await browser.newContext({
    baseURL: baseURL!,
    extraHTTPHeaders: { 'X-As-Of': '2027-03-10T09:00:00Z' },
  });
  const colleague = await context.newPage();
  await colleague.goto(page.url());
  await expect(colleague.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signIn(colleague, 'user-niels');
  await expect(colleague).toHaveURL(page.url());
  await expect(caseLinks(colleague)).toHaveText(ids);
  await expect(search(colleague)).toHaveValue('alder');
  await context.close();
});

test("the list is narrowed to one's own cases", async ({
  apiAs,
  browser,
  page,
  signIn,
  baseURL,
}) => {
  const nora = await apiAs('user-nora');
  const niels = await apiAs('user-niels');
  await createMany(nora, 21);
  const other = await create(nora, { clientId: 'client-03' });
  const given = await create(nora);
  await act(nora, `${given}/handover`, { userId: 'user-niels' });
  const received = await create(niels);
  await act(niels, `${received}/handover`, { userId: 'user-nora' });
  const settled = await create(nora);
  await act(nora, `${settled}/settle`, { reference: 'S-1' });

  await signIn(page, 'user-nora');
  await expect(main(page)).toContainText('25 cases');
  await ownOnly(page).click();
  await expect(ownOnly(page)).toBeChecked();
  await expect(page).toHaveURL('/cases?mine=true');
  await expect(main(page)).toContainText('24 cases match, page 1 of 2');
  await expect(rowOf(page, received)).toContainText('created by Niels Aro');
  await expect(rowOf(page, given)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL('/cases');
  await expect(ownOnly(page)).not.toBeChecked();
  await expect(main(page)).toContainText('25 cases, page 1 of 2');
  await page.goForward();

  await search(page).fill('alder');
  await status(page).selectOption('Approved, waiting to be settled');
  await expect(main(page)).toContainText('22 cases match, page 1 of 2');
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save 22 cases as a file' }).click();
  const lines = (await readFile(await (await saving).path(), 'utf8')).trimEnd().split('\n');
  const saved = lines.slice(1).map((line) => line.split(',')[0]);
  expect(saved).toHaveLength(22);
  expect(saved[0]).toBe(received);
  for (const id of [given, other, settled]) expect(saved).not.toContain(id);

  const context = await browser.newContext({
    baseURL: baseURL!,
    extraHTTPHeaders: { 'X-As-Of': '2027-03-10T09:00:00Z' },
  });
  const colleague = await context.newPage();
  await colleague.goto(page.url());
  await expect(colleague.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signIn(colleague, 'user-niels');
  await expect(colleague).toHaveURL(page.url());
  await expect(ownOnly(colleague)).toBeChecked();
  await expect(caseLinks(colleague)).toHaveText([given]);
  await context.close();
});

test('a case is found without accents', async ({ apiAs, page, signIn }) => {
  const imported = await (
    await apiAs('user-adam')
  ).post('/api/clients/import', {
    headers: { 'Content-Type': 'text/csv' },
    data: 'id,name,jurisdiction,consentExpiresOn,teamId\nclient-41,Café Zoë Holding,DE,2028-12-31,team-south\n',
  });
  expect(imported.status(), await imported.text()).toBe(200);
  const sami = await apiAs('user-sami');
  const cafe = await create(sami, { ...south, clientId: 'client-41' });
  await create(sami, south);

  await signIn(page, 'user-sami');
  await expect(caseLinks(page)).toHaveCount(2);
  await search(page).fill('cafe zoe');
  await expect(caseLinks(page)).toHaveText([cafe]);
  await expect(rowOf(page, cafe)).toContainText('Café Zoë Holding');
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save 1 case as a file' }).click();
  const lines = (await readFile(await (await saving).path(), 'utf8')).trimEnd().split('\n');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toMatch(new RegExp(`^${cafe},.*,Café Zoë Holding,`));

  await page.goto(`/cases?q=${encodeURIComponent('café zoë')}`);
  await expect(caseLinks(page)).toHaveText([cafe]);
  await expect(search(page)).toHaveValue('café zoë');
});

test('turning the page leads to its top', async ({ apiAs, page, signIn }) => {
  await createMany(await apiAs('user-nora'), 21);
  await signIn(page, 'user-nora');
  await page.getByRole('link', { name: 'Next page' }).click();
  const heading = page.getByRole('heading', { level: 1, name: 'Cases' });
  await expect(caseLinks(page)).toHaveCount(1);
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test('the file has the narrowed list, all pages', async ({ apiAs, page, signIn }) => {
  const nora = await apiAs('user-nora');
  await create(nora, { clientId: 'client-03' });
  await createMany(nora, 30);
  await signIn(page, 'user-nora');
  await search(page).fill('  alder ');
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save 30 cases as a file' }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toMatch(FILE_NAME);

  const bytes = await readFile(await file.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString().trimEnd().split('\n');
  expect(lines[0]).toMatch(/^id,createdAt,status,client,/);
  const { items } = (await (await nora.get('/api/cases?q=alder&pageSize=100')).json()) as CasePage;
  expect(items).toHaveLength(30);
  expect(lines.slice(1).map((line) => line.split(',')[0])).toEqual(items.map(({ id }) => id));
  await expect(main(page)).toContainText(FILE_NAME);
});

test('an administrator sees the cases of both teams', async ({ apiAs, page, signIn }) => {
  const north = await create(await apiAs('user-nora'));
  const southern = await create(await apiAs('user-sami'), south);
  await signIn(page, 'user-adam');
  await expect(caseLinks(page)).toHaveText([southern, north]);
  await expect(rowOf(page, north)).toContainText('Team North');
  await expect(rowOf(page, southern)).toContainText('Team South');
  await expect(page.getByRole('link', { name: 'New request' })).toHaveCount(0);
});

test('the search keeps what is typed', async ({ apiAs, page, signIn }) => {
  await create(await apiAs('user-nora'));
  await signIn(page, 'user-nora');
  await expect(caseLinks(page)).toHaveCount(1);
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/cases')) asked.push(url.searchParams.get('q') ?? '');
  });
  await search(page).pressSequentially('alder  quay');
  await expect(search(page)).toHaveValue('alder  quay');
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('xyz');
  await expect(search(page)).toHaveValue('alder xyz quay');
  await expect.poll(() => asked.at(-1)).toBe('alder xyz quay');

  await search(page).fill('  quay  ');
  await expect(caseLinks(page)).toHaveCount(1);
  await expect(search(page)).toHaveValue('  quay  ');
  await page.getByRole('button', { name: 'Save 1 case as a file' }).click();
  await expect(main(page)).toContainText(FILE_NAME);
  expect(asked.slice(-2)).toEqual(['quay', 'quay']); // the list and the file
  expect(asked.filter((q) => q !== q.trim())).toEqual([]);
});

test('an address the API would refuse is repaired', async ({ apiAs, page, signIn }) => {
  const id = await create(await apiAs('user-nora'));
  await signIn(page, 'user-nora');
  for (const query of [
    'page=99999999999999999999',
    'status=APPROVED&status=SETTLED',
    'q=%00',
    'q=alder&q=quay&deskId=desk-quarry&deskId=x',
  ]) {
    await page.goto(`/cases?${query}`);
    await expect(caseLinks(page), query).toHaveText([id]);
    const saving = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save 1 case as a file' }).click();
    expect((await saving).suggestedFilename(), query).toMatch(FILE_NAME);
  }
});

const LONG_OWNER = 'Bartholomew Wolfeschlegelsteinhausenbergerdorff';

/** What no desk of the seed takes: twelve digits, and the longest names that an import accepts. */
function largeCase(n: number): CaseSummary {
  const statuses = [
    'PENDING',
    'APPROVED',
    'PARTIALLY_SETTLED',
    'SETTLED',
    'REJECTED',
    'CANCELLED',
  ] as const;
  const status = statuses[n % statuses.length]!;
  const amount = '999999999999.99';
  const settled = { PARTIALLY_SETTLED: '123456789012.34', SETTLED: amount };
  const approvers = [
    'Maximiliane Featherstonehaugh-Cholmondeley',
    'Bartholomew Wolfeschlegelstein',
  ];
  const given = status === 'PENDING' ? approvers.slice(0, 1) : approvers;
  return {
    id: `case-${String(n).padStart(4, '0')}`,
    status,
    teamId: n % 2 === 0 ? 'team-north' : 'team-south',
    clientId: 'client-01',
    clientName:
      n % 2 === 0
        ? 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
            .repeat(3)
            .slice(0, 200)
        : 'The Honourable Company of Alder Quay, Bramble, Finch and Copperfield Asset Managers',
    side: 'SELL',
    asset: 'USDC',
    currency: 'CHF',
    amount,
    approvalsNeeded: 2,
    approvals: given.map((name) => ({ by: { id: name, name }, at: '2027-03-10T10:00:00.000Z' })),
    settledAmount:
      status === 'PARTIALLY_SETTLED' || status === 'SETTLED' ? settled[status] : '0.00',
    settlements: [],
    deskId: 'desk-quarry',
    deskName: 'Quarry Lane Markets and Settlement International',
    feePct: '0.40',
    feeAmount: '4000000000.00',
    createdAt: '2027-03-10T09:00:00.000Z',
    createdBy: { id: 'user-nora', name: 'Maximiliane Featherstonehaugh-Cholmondeley' },
    owner: { id: 'user-niels', name: LONG_OWNER },
    previousOwners: [{ id: 'user-nora', name: 'Maximiliane Featherstonehaugh-Cholmondeley' }],
  };
}

async function showLargeCases(page: Page): Promise<void> {
  const items = Array.from({ length: 20 }, (_, index) => largeCase(9999 - index));
  await page.route(/\/api\/cases(\?|$)/, (route) =>
    route.fulfill({ json: { items, total: 9999, page: 2, pageSize: 20 } satisfies CasePage }),
  );
}

/** The words that make the rows high, so that a check never runs on a list without them. */
async function expectLargeCases(page: Page): Promise<void> {
  await expect(caseLinks(page)).toHaveCount(20);
  const table = page.getByRole('table');
  for (const words of [
    LONG_OWNER,
    'created by Maximiliane Featherstonehaugh-Cholmondeley',
    'Approved by Maximiliane Featherstonehaugh-Cholmondeley (1 of 2)',
    'Waiting for 1 more approver of the team',
    'Approved by Maximiliane Featherstonehaugh-Cholmondeley and Bartholomew Wolfeschlegelstein',
    '876,543,210,987.65 CHF left',
    '123,456,789,012.34 of 999,999,999,999.99 CHF settled',
  ]) {
    await expect(table).toContainText(words);
  }
}

const BADGE = /^(Waiting for approval|Approved|Partly settled|Settled|Rejected|Cancelled)$/;

/** On a card the number of the case and its badge share one line. */
async function expectBadgesBesideLinks(page: Page, where: string): Promise<void> {
  const rows = main(page)
    .getByRole('row')
    .filter({ has: page.getByRole('link') });
  await expect(rows).toHaveCount(20);
  for (const row of await rows.all()) {
    const link = row.getByRole('link');
    const a = (await link.boundingBox())!;
    const b = (await row.getByText(BADGE).boundingBox())!;
    const isApart =
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y;
    expect(isApart, `${await link.textContent()} and its badge ${where}`).toBe(true);
  }
}

test('the list is accessible at both widths', async ({ page, signIn }) => {
  test.slow(); // eighteen screens, each with a whole axe run
  await signIn(page, 'user-nora');
  await showLargeCases(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 820, 1280]) {
      const where = `at ${width} px in ${colorScheme}`;
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/cases?page=2');
      await expectLargeCases(page);
      await expectAccessible(page, `The list ${where}`);
    }
  }
  await page.unroute(/\/api\/cases(\?|$)/);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      const where = `at ${width} px in ${colorScheme}`;
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/cases');
      await expect(main(page)).toContainText('There are no cases yet');
      await expectAccessible(page, `No case ${where}`);
      await page.goto('/cases?q=nobody');
      await expect(main(page)).toContainText('No case matches');
      await expectAccessible(page, `No match ${where}`);
      await status(page).focus();
      await page.keyboard.press('Tab'); // the desks
      await page.keyboard.press('Tab');
      await expect(ownOnly(page)).toBeFocused();
      await page.keyboard.press('Space');
      await expect(page).toHaveURL('/cases?q=nobody&mine=true');
      await expect(ownOnly(page)).toBeChecked();
      await expect(ownOnly(page)).toBeFocused();
      await expect(main(page)).toContainText('None of your cases matches');
      await expectAccessible(page, `No own match ${where}`);
    }
  }
});

test('the list fits between phone and desk', async ({ page, signIn }) => {
  test.slow(); // five long lists, each with a whole axe run
  await signIn(page, 'user-adam');
  await showLargeCases(page);
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/cases?page=2');
    await expectLargeCases(page);
    // The box cuts off what is wider, so the page itself would not scroll.
    const tooWide = await page
      .getByRole('table')
      .evaluate((table) => table.getBoundingClientRect().width - table.parentElement!.clientWidth);
    expect(tooWide, `the table in its box at ${width} px`).toBeLessThanOrEqual(0);
    await expectBadgesBesideLinks(page, `at ${width} px`);
    await expectAccessible(page, `The list at ${width} px`);
  }
});
