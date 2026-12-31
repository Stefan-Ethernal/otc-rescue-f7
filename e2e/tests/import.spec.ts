import type { Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectAccessible } from '../support/accessibility.js';
import { expect, test } from '../support/app.js';

const HEADER = 'id,name,jurisdiction,consentExpiresOn,teamId';

const main = (page: Page) => page.getByRole('main');
const field = (page: Page) => page.getByLabel('CSV file');
const importButton = (page: Page) => page.getByRole('button', { name: 'Import', exact: true });
const confirmButton = (page: Page) => page.getByRole('button', { name: 'Import these clients' });
const csv = (...lines: string[]) => ({
  name: 'clients.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from([HEADER, ...lines, ''].join('\n')),
});

test.beforeEach(async ({ page, signIn }) => {
  await signIn(page, 'user-adam');
  await page.goto('/import');
});

// The other tests of this worker count on the clients of the seed.
test.afterEach(({ resetData }) => resetData());

test('a file is imported', async ({ page }) => {
  await field(page).setInputFiles(
    csv(
      'client-90,"Marlow, Reed & Söhne",DE,2028-12-31,team-north',
      'client-06,Foxglove Industries,GB,2029-06-30,team-south',
    ),
  );
  await importButton(page).click();
  await confirmButton(page).click();
  await expect(main(page)).toContainText('1 new client was added. 1 existing client was updated.');
  await main(page).getByRole('link', { name: 'See the clients' }).click();
  await expect(page.getByRole('row', { name: /Marlow, Reed & Söhne/ })).toContainText('North');
  await expect(page.getByRole('row', { name: /Foxglove/ })).toContainText('30 Jun 2029');
});

test('a file from another spreadsheet is imported', async ({ page }) => {
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/clients/import')) sent += 1;
  });
  await field(page).setInputFiles({
    name: 'zurich.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'id;name;jurisdiction;consentExpiresOn;teamId\r\n' +
        'client-41;"Zürich Partner; Söhne AG";CH;2028-12-31;team-south\r\n',
    ),
  });
  await importButton(page).click();
  const added = page.getByRole('dialog').getByRole('listitem');
  await expect(added).toContainText('Zürich Partner; Söhne AG (client-41)');
  await expect(added).toContainText('South');
  await expect(added).toContainText('31 Dec 2028');
  expect(sent).toBe(0);

  await confirmButton(page).click();
  await expect(main(page)).toContainText('1 new client was added.');
  await main(page).getByRole('link', { name: 'See the clients' }).click();
  const row = page.getByRole('row', { name: /Zürich Partner; Söhne AG/ });
  await expect(row).toContainText('South');
  await expect(row).toContainText('31 Dec 2028');
});

test('a file with unreadable letters is stopped before it is sent', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/clients/import')) sent += 1;
  });
  await field(page).setInputFiles({
    name: 'zurich.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`${HEADER}\nclient-41,Zürich Partner,CH,2028-12-31,team-south\n`, 'latin1'),
  });
  await importButton(page).click();
  const refusal = main(page).getByRole('alert');
  await expect(refusal).toBeFocused();
  await expect(refusal).toContainText('Nothing was imported');
  await expect(refusal).toContainText('CSV UTF-8');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectAccessible(page, 'Unreadable letters at 390 px');
  expect(sent).toBe(0);
});

test('a wrong header is explained on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await field(page).setInputFiles({
    name: 'tabs.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(HEADER.replaceAll(',', '\t')),
  });
  await importButton(page).click();
  const message = page.getByRole('row', { name: /^1/ }).getByRole('cell');
  await expect(message).toContainText(HEADER);
  await expect(message).toContainText('semicolons');
  await expect(message).toContainText('separated by tabs');
  await expectAccessible(page, 'A wrong header at 390 px');
  // Text that is cut off, or pushed out of a part that hides it, does not make the page scroll.
  const right = await message.evaluate((cell) => {
    const text = document.createRange();
    text.selectNodeContents(cell);
    return Math.max(...Array.from(text.getClientRects(), (box) => box.right));
  });
  expect(right).toBeLessThanOrEqual(390);
});

test('every wrong line is shown', async ({ page }) => {
  const folder = await mkdtemp(join(tmpdir(), 'otc-import-'));
  try {
    const path = join(folder, 'clients.csv');
    await writeFile(
      path,
      csv(
        'client-90,Marlow Trading,Germany,2028-12-31,team-north',
        'client-91,Penrose Capital,DE,2028-12-31,team-north',
        'client-05,Eastmoor Foundation,GB,2028-02-30,team-north',
      ).buffer,
    );
    await field(page).setInputFiles(path);
    await importButton(page).click();
    await confirmButton(page).click();

    const summary = main(page).getByRole('alert');
    await expect(summary).toBeFocused();
    await expect(summary).toContainText('2 lines are wrong, so nothing was imported.');
    await expect(page.getByRole('rowheader')).toHaveText(['2', '4']);
    await expect(page.getByRole('row', { name: /^2/ })).toContainText(
      '"Germany" is not two capital',
    );
    const last = page.getByRole('row', { name: /^4/ });
    await expect(last).toContainText('"2028-02-30" is not a date');
    await expect(last).toContainText('cannot change teams');

    // The same file, repaired: a browser does not report the choice of an unchanged name by itself.
    await writeFile(path, csv('client-90,Marlow Trading,DE,2028-12-31,team-north').buffer);
    await field(page).setInputFiles(path);
    await importButton(page).click();
    await confirmButton(page).click();
    await expect(main(page)).toContainText('1 new client was added.');
    await expect(page.getByRole('rowheader')).toHaveCount(0);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('a hostile file is only text on the page', async ({ page }) => {
  const hostile = '<img src=x onerror=alert(1)>';
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await field(page).setInputFiles(csv(`client-90,Marlow Trading,${hostile},2028-12-31,team-north`));
  await importButton(page).click();
  await expect(page.getByRole('dialog')).toContainText(hostile);
  await confirmButton(page).click();
  await expect(page.getByRole('row', { name: /^2/ })).toContainText(hostile);
  await expect(main(page).locator('img')).toHaveCount(0);
  expect(dialogs).toEqual([]);
});

test('the saved template is the header line', async ({ page }) => {
  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save an empty template' }).click();
  const template = await saving;
  expect(template.suggestedFilename()).toBe('clients-template.csv');
  expect(await readFile(await template.path(), 'utf8')).toBe(`${HEADER}\n`);
});

test('a file edited on disk after it was chosen is chosen again', async ({ page }) => {
  const folder = await mkdtemp(join(tmpdir(), 'otc-import-'));
  try {
    const path = join(folder, 'clients.csv');
    await writeFile(path, csv('client-90,Marlow Trading,DE,2028-12-31,team-north').buffer);
    await field(page).setInputFiles(path);
    await writeFile(path, csv('client-90,Marlow Trading Limited,DE,2028-12-31,team-north').buffer);
    await importButton(page).click();
    await expect(field(page)).toHaveAccessibleDescription(/not sent.*Choose it again/);
    await expect(field(page)).toBeFocused();
    await expect(main(page)).not.toContainText('not known');
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('an import is previewed and confirmed', async ({ page }) => {
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/clients/import')) sent += 1;
  });
  await field(page).setInputFiles(
    csv(
      'client-90,Marlow Trading,DE,2028-12-31,team-north',
      'client-06,Foxglove Industries,GB,2029-06-30,team-south',
    ),
  );
  const dialog = page.getByRole('dialog', { name: 'Check what will change' });
  const hasFocusInside = () => dialog.evaluate((open) => open.contains(document.activeElement));

  await importButton(page).click();
  await expect(dialog).toContainText('Marlow Trading (client-90)');
  await expect(dialog).toContainText('Foxglove Industries (client-06)');
  await expect(dialog).toContainText('→ 30 Jun 2029');
  await expect(dialog).toContainText('An added client cannot be deleted');
  await expect(dialog).toContainText('at once, for both teams');
  await expect(
    dialog.getByRole('link', { name: 'Save the current clients as a file' }),
  ).toBeVisible();
  expect(await hasFocusInside()).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(importButton(page)).toBeFocused();
  await expect(main(page).getByText('clients.csv')).toBeVisible();

  await importButton(page).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(importButton(page)).toBeFocused();
  expect(sent).toBe(0);

  await importButton(page).click();
  await confirmButton(page).click();
  await expect(main(page)).toContainText('1 new client was added. 1 existing client was updated.');
  await expect(main(page).getByRole('listitem')).toHaveText([
    /Marlow Trading \(client-90\)/,
    /Foxglove Industries \(client-06\)/,
  ]);
  expect(sent).toBe(1);
});

test('the saved clients are imported without a change', async ({ page, apiAs }) => {
  const adam = await apiAs('user-adam');
  const clients = async (): Promise<unknown> => (await adam.get('/api/clients')).json();
  await field(page).setInputFiles(
    csv('client-90,"Marlow, ""M"" & Söhne",DE,2028-12-31,team-north'),
  );
  await importButton(page).click();
  await confirmButton(page).click();
  await expect(main(page)).toContainText('1 new client was added.');
  const before = await clients();

  await page.goto('/import');
  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save the current clients as a file' }).click();
  const saved = await saving;
  await field(page).setInputFiles({
    name: saved.suggestedFilename(),
    mimeType: 'text/csv',
    buffer: await readFile(await saved.path()),
  });
  await importButton(page).click();
  await expect(page.getByRole('dialog')).toContainText('Nothing will change');
  await confirmButton(page).click();
  await expect(main(page)).toContainText('No new client was added.');
  expect(await clients()).toEqual(before);
});
