import type { APIRequestContext, Page } from '@playwright/test';
import type { Case, Client } from '@otc/contract';
import { randomUUID } from 'node:crypto';
import { expect, test } from '../support/app.js';

/* The three reports of `docs/brief-3.md`, each as its writer told it, with what `ANSWERS.md` promises. */

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });

async function createCase(
  person: APIRequestContext,
  trade: { clientId: string; currency: string; amount: string; deskId: string },
): Promise<Case> {
  const answer = await person.post('/api/cases', {
    data: { side: 'BUY', asset: 'BTC', requestId: randomUUID(), ...trade },
  });
  expect(answer.status(), await answer.text()).toBe(201);
  return (await answer.json()) as Case;
}

// The other tests of this worker count on the clients of the seed.
test.beforeEach(({ resetData }) => resetData());
test.afterEach(({ resetData }) => resetData());

test('Adam imports the file from Zurich', async ({ apiAs, page, signIn }) => {
  const columns = ['id', 'name', 'jurisdiction', 'consentExpiresOn', 'teamId'] as const;
  const clients = Array.from({ length: 400 }, (_, index) => ({
    id: `client-${41 + index}`,
    name: index === 0 ? 'Zürich Partner; Söhne AG' : `Zürich Partner ${index}, Genève`,
    jurisdiction: 'CH',
    consentExpiresOn: '2028-12-31',
    teamId: index % 2 === 0 ? 'team-south' : 'team-north',
  }));
  /** Quotes a value only where it has the separator, as Excel does. */
  const fileWith = (separator: ',' | ';') =>
    [columns, ...clients.map((client) => columns.map((column) => client[column]))]
      .map((values) =>
        values.map((value) => (value.includes(separator) ? `"${value}"` : value)).join(separator),
      )
      .join('\r\n');
  const fromZurich = fileWith(';');
  expect(fromZurich.split('\r\n').slice(0, 2)).toEqual([
    'id;name;jurisdiction;consentExpiresOn;teamId',
    'client-41;"Zürich Partner; Söhne AG";CH;2028-12-31;team-south',
  ]);
  const choose = async (name: string, content: string) => {
    await page
      .getByLabel('CSV file')
      .setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(content) });
    await button(page, 'Import').click();
  };
  const dialog = page.getByRole('dialog');
  const confirm = () => dialog.getByRole('button', { name: 'Import these clients' }).click();
  const adam = await apiAs('user-adam');
  const stored = async () => (await (await adam.get('/api/clients')).json()) as Client[];
  const older = await stored();

  await signIn(page, 'user-adam');
  await page.goto('/import');
  await choose('zurich.csv', fromZurich);
  await confirm();
  await expect(main(page)).toContainText('400 new clients were added.');
  const imported = await stored();
  expect(imported).toHaveLength(older.length + clients.length);
  expect(imported).toEqual(
    expect.arrayContaining(clients.map((client) => ({ ...client, consentValid: true }))),
  );

  await page.goto('/import');
  await choose('london.csv', fileWith(','));
  await expect(dialog).toContainText('Nothing will change');
  await confirm();
  await expect(main(page)).toContainText('No new client was added.');
  expect(await stored()).toEqual(imported);
});

test('Sami finds his cases', async ({ apiAs, page, signIn }) => {
  const imported = await (
    await apiAs('user-adam')
  ).post('/api/clients/import', {
    headers: { 'Content-Type': 'text/csv' },
    data:
      'id;name;jurisdiction;consentExpiresOn;teamId\n' +
      'client-42;Café Zoë Holding;DE;2028-12-31;team-south\n' +
      'client-43;Müller & Söhne;DE;2028-12-31;team-south\n',
  });
  expect(imported.status(), await imported.text()).toBe(200);
  const sami = await apiAs('user-sami');
  const open = async (clientId: string) =>
    (await createCase(sami, { clientId, currency: 'EUR', amount: '100000', deskId: 'desk-quarry' }))
      .id;
  const ofMueller: string[] = [];
  for (let count = 0; count < 5; count += 1) ofMueller.unshift(await open('client-43'));
  const ofZoe = await open('client-42');

  await signIn(page, 'user-sami');
  const cases = main(page).getByRole('link', { name: /^case-/ });
  await expect(cases).toHaveCount(6);
  await page.getByRole('searchbox').fill('Muller');
  await expect(cases).toHaveText(ofMueller);
  await page.getByRole('searchbox').fill('cafe zoe');
  await expect(cases).toHaveText([ofZoe]);
});

test('Nora learns why Tidewater is full', async ({ apiAs, page, signIn }) => {
  const inPounds = { currency: 'GBP', deskId: 'desk-tidewater' };
  const sami = await apiAs('user-sami');
  // With Nora's 400,000 this leaves 50,000 of the limit, the least that Tidewater takes.
  for (const amount of ['1000000', '1000000', '550000'])
    await createCase(sami, { ...inPounds, clientId: 'client-05', amount });
  const nora = await apiAs('user-nora');
  await createCase(nora, { ...inPounds, clientId: 'client-12', amount: '400000' });

  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await page.getByLabel('Client').selectOption('client-12');
  await page.getByRole('radio', { name: 'Buy' }).check();
  await page.getByRole('radio', { name: 'Bitcoin (BTC)' }).check();
  await page.getByLabel('Currency').selectOption('GBP');
  await page.getByLabel('Amount').fill('400,000');
  await button(page, 'Find a desk').click();
  await expect(main(page)).toContainText('The desk counts both teams together.');
  await expect(main(page)).not.toContainText(/South|Sami|Eastmoor|2,550,000|2,950,000/);

  await page.getByLabel('Amount').fill('50,000');
  await button(page, 'Find a desk').click();
  await button(page, 'Choose Tidewater Exchange').click();
  await button(page, 'Create the case').click();
  await expect(page).toHaveURL(/\/cases\/case-\d+$/);
  await expect(main(page)).toContainText('50,000.00 GBP');
});
