import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/app.js';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const signInHeading = (page: Page) => heading(page, 'Sign in');
const navigation = (page: Page) => page.getByRole('navigation', { name: 'Main' });

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(signInHeading(page)).toBeVisible();
}

test('a link opened before signing in is reached after it', async ({ page, signIn }) => {
  await page.goto('/cases/case-0007?x=1');
  await expect(signInHeading(page)).toBeVisible();
  await signIn(page, 'user-nora');
  await expect(page).toHaveURL('/cases/case-0007?x=1');
  await expect(heading(page, 'case-0007')).toBeVisible();
});

test('only places in the application are returned to', async ({ page, signIn }) => {
  for (const returnTo of [
    '//evil.example',
    'https://evil.example',
    String.raw`/\evil.example`,
    '/\t/evil.example',
    '/.//evil.example',
    'javascript:alert(1)',
    '/sign-in',
  ]) {
    await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
    await signIn(page, 'user-nora');
    await expect(page, returnTo).toHaveURL('/cases');
    await signOut(page);
  }
});

test('a page of another role is explained', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  for (const [path, who] of [
    ['/import', 'Only administrators'],
    ['/approvals', 'Only approvers'],
  ] as const) {
    await page.goto(path);
    await expect(heading(page, 'This page is not for your role')).toBeVisible();
    await expect(page.getByRole('main')).toContainText(who);
    await page.getByRole('main').getByRole('link', { name: 'Go to the cases' }).click();
    await expect(page).toHaveURL('/cases');
  }
});

test('an administrator is told who may create and approve', async ({ page, signIn }) => {
  await signIn(page, 'user-adam');
  await page.goto('/cases/new');
  await expect(page.getByRole('main')).toContainText('Only traders and approvers');
  await page.goto('/approvals');
  await expect(page.getByRole('main')).toContainText('Only approvers');

  await signOut(page);
  await signIn(page, 'user-nora');
  await page.goto('/cases/new');
  await expect(heading(page, 'New request')).toBeVisible();
});

test('an ended session leads back to the same place', async ({ asOf, page, signIn }) => {
  await signIn(page, 'user-nora');
  // What the first page still loads would find the session over before the click does.
  await expect(page.getByRole('main')).toContainText(/\d+ cases?/);
  await expect(page.getByRole('option', { name: 'Tidewater Exchange' })).toBeAttached();
  await asOf('2027-03-10T17:00:00Z');
  await navigation(page).getByRole('link', { name: 'Clients' }).click();
  await expect(signInHeading(page)).toBeVisible();
  await expect(page.getByRole('main').getByText('Your session has ended')).toBeVisible();
  await signIn(page, 'user-nora');
  await expect(page).toHaveURL('/clients');
});

test('nothing of the last person is left', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  for (const place of ['Clients', 'New request']) {
    await navigation(page).getByRole('link', { name: place }).click();
    await expect(heading(page, place)).toBeVisible();
  }
  await signOut(page);
  await page.goBack(); // to the address of the clients
  await expect(signInHeading(page)).toBeVisible();
  await signIn(page, 'user-sami');
  await expect(page).toHaveURL('/cases');
  await expect(page.getByText('Nora Lind')).toHaveCount(0);
  await page.goBack(); // to the address where Nora began
  await expect(page).toHaveURL('/cases');
  await expect(page.getByRole('banner').getByText('Sami Okoye')).toBeVisible();
  await expect(page.getByText('Nora Lind')).toHaveCount(0);
});

test('a tab follows the person of the session', async ({ context, page, signIn }) => {
  await signIn(page, 'user-nadia');
  await expect(navigation(page).getByRole('link', { name: 'Approvals' })).toBeVisible();

  const otherTab = await context.newPage();
  await otherTab.goto('/cases');
  await signOut(otherTab);
  await signIn(otherTab, 'user-sami');

  await page.bringToFront();
  // Every page of a headless browser counts as focused, so it reports no change of its own.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('banner').getByText('Sami Okoye')).toBeVisible();
  await expect(navigation(page).getByRole('link', { name: 'Approvals' })).toHaveCount(0);
  await expect(page.getByText('Nadia Berg')).toHaveCount(0);
});

/** Lets the requests for the session wait, as with a server that hangs, until it is called. */
async function holdSession(page: Page): Promise<() => void> {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/session', async (route) => {
    if (route.request().method() === 'GET') await released;
    await route.continue();
  });
  return release;
}

test('signing out reaches every tab', async ({ context, page, signIn }) => {
  await signIn(page, 'user-nora');
  const otherTab = await context.newPage();
  await otherTab.goto('/clients?x=1');
  await expect(heading(otherTab, 'Clients')).toBeVisible();

  const release = await holdSession(otherTab);
  await signOut(page);
  await expect(otherTab.getByRole('main').getByText('You are signed out.')).toBeVisible();
  await expect(otherTab).toHaveURL('/sign-in');
  await expect(otherTab.getByText('Nora Lind')).toHaveCount(0);

  await signIn(page, 'user-sami');
  await expect(otherTab.getByText('Opening OTC Rescue')).toBeAttached();
  await expect(signInHeading(otherTab)).toHaveCount(0);
  await expect(otherTab.getByRole('banner')).toHaveCount(0);
  release();
  await expect(otherTab.getByRole('banner').getByText('Sami Okoye')).toBeVisible();
  await expect(otherTab).toHaveURL('/cases');

  await signOut(page);
  await expect(signInHeading(otherTab)).toBeVisible();
  await signIn(otherTab, 'user-nora');
  await expect(otherTab).toHaveURL('/cases');
});

test('an address without a page leads on', async ({ page, signIn }) => {
  await signIn(page, 'user-nora');
  await page.goto('/nothing/here');
  await expect(heading(page, 'There is no page at this address')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Go to the cases' }).click();
  await expect(page).toHaveURL('/cases');
  await page.goto('/sign-in?returnTo=%2Fclients');
  await expect(page).toHaveURL('/clients');
  await page.goto('/sign-in');
  await expect(page).toHaveURL('/cases');
});

test('the keyboard reaches the content and each page starts at its heading', async ({
  page,
  signIn,
}) => {
  await signIn(page, 'user-nora');
  await navigation(page).getByRole('link', { name: 'Clients' }).click();
  await expect(heading(page, 'Clients')).toBeFocused();
  await expect(page).toHaveTitle('Clients · OTC Rescue');

  await page.reload();
  await expect(heading(page, 'Clients')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

async function expectAccessible(page: Page, where: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${where} scrolls sideways`).toBe(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(', ')}`),
    where,
  ).toEqual([]);
}

test('sign-in and frame are accessible at both widths', async ({ page, signIn }) => {
  test.slow(); // eighteen screens, each with a whole axe run
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 390, 1280]) {
      const where = `at ${width} px in ${colorScheme}`;
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByText('Enter your password.')).toBeVisible();
      await expectAccessible(page, `Signing in ${where}`);

      await signIn(page, 'user-nadia'); // an approver has the longest navigation
      await expect(heading(page, 'Cases')).toBeVisible();
      await expectAccessible(page, `The frame ${where}`);
      await page.goto('/import');
      await expect(heading(page, 'This page is not for your role')).toBeVisible();
      await expectAccessible(page, `A page of another role ${where}`);
      await signOut(page);
    }
  }
});
