import type { Client } from '@otc/contract';
import { expectAccessible } from '../support/accessibility.js';
import { expect, test } from '../support/app.js';

/** The names in the order of the page. */
const NORTH = [
  'Alder Quay Group',
  'Bramble & Finch',
  'Copperfield Assets',
  'Dunmore Reserve',
  'Glenrowan AG',
  'Jessamine Energy',
  'Larch & Lowe',
];

test.afterEach(({ resetData }) => resetData());

test('each person finds the clients to trade for', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/clients');
  await expect(page.getByRole('rowheader')).toHaveText(NORTH);
  await page.getByLabel('Search by client name').fill('BRAMBLE');
  await expect(page.getByRole('rowheader')).toHaveText(['Bramble & Finch']);
  // The consent ends on the day of the test and is valid until that day is over.
  await page.getByRole('link', { name: 'New request for Bramble & Finch' }).click();
  // The page takes the client over and then out of the address, so only the choice stays to be seen.
  await expect(page).toHaveURL(/\/cases\/new/);
  await expect(page.getByLabel('Client')).toHaveValue('client-02');
});

test('clients are found without accents', async ({ apiAs, page, signIn }) => {
  const imported = await (
    await apiAs('user-adam')
  ).post('/api/clients/import', {
    headers: { 'Content-Type': 'text/csv' },
    data: 'id,name,jurisdiction,consentExpiresOn,teamId\nclient-42,Müller & Söhne,DE,2028-12-31,team-south\n',
  });
  expect(imported.status(), await imported.text()).toBe(200);

  for (const person of ['user-sami', 'user-adam']) {
    await page.context().clearCookies();
    await signIn(page, person);
    await page.goto('/clients');
    await page.getByRole('searchbox').fill('muller');
    await expect(page.getByRole('rowheader'), person).toHaveText(['Müller & Söhne']);
    await page.getByRole('searchbox').fill('mullerx');
    await expect(page.getByText('No client has “mullerx” in the name')).toBeVisible();
  }
});

test('clients and import are accessible at both widths', async ({ page, signIn }) => {
  test.setTimeout(180_000); // twenty-eight screens, each with a whole axe run
  await signIn(page, 'user-adam');
  const longName = `${'Interkontinentale'.repeat(6)} & Partners`;
  const longClient: Client = {
    id: 'client-99',
    name: longName,
    jurisdiction: 'GB',
    consentExpiresOn: '2026-01-01',
    teamId: 'team-north',
    consentValid: false,
  };
  const errors = Array.from({ length: 200 }, (_, index) => ({
    line: index + 2,
    message: `id "${'x'.repeat(40)}…" has 120 characters, at most 100 are possible`,
  }));
  const readableFile = {
    name: 'clients.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'id,name,jurisdiction,consentExpiresOn,teamId',
        'client-06,Foxglove Industries,GB,2029-06-30,team-south',
        ...Array.from(
          { length: 12 },
          (_, index) => `new-${index},${longName},DE,2028-12-31,team-north`,
        ),
      ].join('\n'),
    ),
  };
  const file = {
    name: `${'clients'.repeat(20)}.csv`,
    mimeType: 'text/csv',
    buffer: Buffer.from('x'),
  };

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      const where = `at ${width} px in ${colorScheme}`;
      await page.setViewportSize({ width, height: 844 });

      await page.goto('/clients');
      await expect(page.getByRole('rowheader')).toHaveCount(12);
      await expectAccessible(page, `The clients ${where}`);

      await page.route('**/api/clients', (route) => route.fulfill({ json: [longClient] }));
      await page.reload();
      await expect(page.getByRole('rowheader', { name: longName })).toBeVisible();
      await expectAccessible(page, `A long name ${where}`);
      await page.route('**/api/clients', (route) => route.fulfill({ json: [] }));
      await page.reload();
      await expect(page.getByText('There are no clients yet')).toBeVisible();
      await expectAccessible(page, `No clients ${where}`);
      await page.unroute('**/api/clients');

      await page.goto('/import');
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await expect(page.getByLabel('CSV file')).toHaveAccessibleDescription(/Choose a file first/);
      await expectAccessible(page, `The import without a file ${where}`);
      await page.getByLabel('CSV file').setInputFiles(readableFile);
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText('If a line is wrong');
      await expectAccessible(page, `The preview ${where}`);
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.route('**/api/clients/import', (route) =>
        route.fulfill({
          status: 422,
          json: { code: 'IMPORT_INVALID', message: '200 lines are wrong.', details: { errors } },
        }),
      );
      await page.getByLabel('CSV file').setInputFiles(file);
      await expect(page.getByText(file.name)).toBeVisible();
      await expectAccessible(page, `A chosen file ${where}`);
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await expect(page.getByRole('rowheader')).toHaveCount(200);
      await expectAccessible(page, `200 wrong lines ${where}`);
      await page.unroute('**/api/clients/import');
    }
  }
});

test('the clients of a trader are accessible at both widths', async ({ page, signIn }) => {
  await signIn(page, 'user-sami');
  await page.goto('/clients');
  // The South has clients with and without valid consent.
  await expect(page.getByRole('link', { name: /^New request for/ })).not.toHaveCount(0);
  await expect(page.getByText('No new request possible')).not.toHaveCount(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await expectAccessible(page, `The clients of a trader at ${width} px in ${colorScheme}`);
    }
  }
});
