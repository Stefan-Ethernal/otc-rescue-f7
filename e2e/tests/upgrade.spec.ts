import type { Page } from '@playwright/test';
import { expect, testOnStage1 as test, testOnStage2 } from '../support/app.js';

/*
 * The cases are those of `apps/api/test/fixtures/stage-1.sql`: case-0001 to case-0012 belong to North,
 * case-0013 to case-0024 to South. Those of `stage-2.sql` are case-0001 to case-0015 of North and
 * case-0016 to case-0032 of South. No two tests of a stage act on the same case.
 */

const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const actions = (page: Page) => main(page).getByRole('button');
const status = (page: Page, words: string) => main(page).getByText(words, { exact: true }).first();
const settledShare = (page: Page, name: 'Settled' | 'Settled so far' = 'Settled so far') =>
  main(page).getByRole('region', { name, exact: true });
const itemsOf = (page: Page, list: 'Approvals' | 'History' | 'Settlements') =>
  main(page).getByRole('list', { name: list, exact: true }).getByRole('listitem');

async function openCase(page: Page, id: string): Promise<void> {
  await page.goto(`/cases/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: id })).toBeVisible();
  await expect(itemsOf(page, 'History').first()).toBeVisible();
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
}

async function approve(page: Page): Promise<void> {
  await button(page, 'Approve').click();
  await dialog(page).getByRole('button', { name: 'Approve the case' }).click();
  await expect(main(page)).toContainText('You approved the case');
}

/** Hands the case that is open to this person, after checking whom the dialog offers. */
async function handOver(page: Page, name: string, offered: readonly string[]): Promise<void> {
  await actions(page)
    .filter({ hasText: /^Hand over/ })
    .click();
  const newOwner = dialog(page).getByLabel('New owner');
  await expect(newOwner.getByRole('option')).toHaveText(['Choose a person', ...offered]);
  await newOwner.selectOption(offered.find((option) => option.startsWith(name))!);
  await dialog(page)
    .getByRole('button', { name: `Hand over to ${name}` })
    .click();
  await expect(main(page)).toContainText(`You handed the case over to ${name}`);
  await expect(main(page)).toContainText(`Owner: ${name}`);
}

/** Settles this much, or, without an amount, what the dialog proposes. */
async function settle(page: Page, reference: string, amount?: string): Promise<void> {
  await button(page, 'Settle').click();
  if (amount !== undefined)
    await dialog(page)
      .getByLabel(/^Amount in/)
      .fill(amount);
  await dialog(page).getByLabel('Reference of the settlement').fill(reference);
  await dialog(page)
    .getByRole('button', { name: /^Settle/ })
    .click();
  await expect(main(page)).toContainText(/You settled (?:.* of this|the) case/);
}

async function expectNotFound(page: Page, id: string): Promise<void> {
  await page.goto(`/cases/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Case not found' })).toBeVisible();
}

/** `case-0001` and so on, the newest first, as the list has them. */
const caseIds = (first: number, last: number) =>
  Array.from(
    { length: last - first + 1 },
    (_, index) => `case-${String(last - index).padStart(4, '0')}`,
  );

test.describe('an installation of stage 1 goes on', () => {
  test('a settled case has one settlement', async ({ page, signIn }) => {
    await signIn(page, 'user-nora');
    await openCase(page, 'case-0009');
    await expect(status(page, 'Settled')).toBeVisible();
    await expect(itemsOf(page, 'Settlements')).toHaveText([
      /^2,000,000\.00 EUR.*=SUM\(A1:A2\).*Nora Lind/,
    ]);
    await expect(itemsOf(page, 'Settlements').locator('time')).toHaveAttribute(
      'datetime',
      '2027-03-09T08:38:00.273Z',
    );
    await expect(settledShare(page, 'Settled')).toContainText(/Settled2,000,000\.00 EUR/);
    await expect(settledShare(page, 'Settled')).toContainText(/Left to settle0\.00 EUR/);
    await expect(itemsOf(page, 'Approvals')).toHaveText([/^Nadia Berg/]);
    await expect(main(page)).not.toContainText('approval is needed');
    await expect(actions(page)).toHaveCount(0);
  });

  test('a case approved by one stays approved and is settled in parts', async ({
    page,
    signIn,
  }) => {
    test.slow(); // four people, one after the other
    await signIn(page, 'user-nadia');
    await openCase(page, 'case-0006');
    await expect(actions(page)).toHaveText(['Settle', 'Cancel the case', 'Hand over or take over']);
    await signOut(page);

    await signIn(page, 'user-nora');
    await openCase(page, 'case-0006');
    await expect(status(page, 'Approved')).toBeVisible();
    await expect(itemsOf(page, 'Approvals')).toHaveText([/^Noah Vance/]);
    await expect(main(page)).toContainText('One approval was enough');
    await expect(main(page)).not.toContainText('1 of 2');
    await settle(page, 'OLD-PART-1', '500,000');
    await expect(status(page, 'Partly settled')).toBeVisible();
    await expect(settledShare(page)).toContainText('1,500,000.00 EUR');
    await signOut(page);

    await signIn(page, 'user-nadia');
    await openCase(page, 'case-0006');
    await expect(actions(page)).toHaveText(['Settle', 'Hand over or take over']);
    await signOut(page);

    await signIn(page, 'user-niels');
    await openCase(page, 'case-0006');
    await settle(page, 'OLD-PART-2');
    await expect(status(page, 'Settled')).toBeVisible();
    await expect(itemsOf(page, 'Settlements')).toHaveText([
      /^500,000\.00 EUR.*OLD-PART-1.*Nora Lind/,
      /^1,500,000\.00 EUR.*OLD-PART-2.*Niels Aro/,
    ]);
    await expect(actions(page)).toHaveCount(0);
  });

  test('a large case that waits needs two approvals', async ({ page, signIn }) => {
    await signIn(page, 'user-nora');
    await openCase(page, 'case-0002');
    await expect(status(page, 'Waiting for approval')).toBeVisible();
    await expect(main(page)).toContainText('Two approvals are needed');
    await expect(itemsOf(page, 'Approvals')).toHaveCount(0);
    await signOut(page);

    await signIn(page, 'user-nadia');
    await openCase(page, 'case-0002');
    await approve(page);
    await expect(status(page, 'Waiting for approval')).toBeVisible();
    await expect(status(page, '1 of 2')).toBeVisible();
    await signOut(page);

    await signIn(page, 'user-noah');
    await openCase(page, 'case-0002');
    await approve(page);
    await expect(status(page, 'Approved')).toBeVisible();
    await expect(itemsOf(page, 'Approvals')).toHaveText([/^Nadia Berg/, /^Noah Vance/]);
  });

  test('a smaller case that waits needs one approval', async ({ page, signIn }) => {
    await signIn(page, 'user-nora');
    await openCase(page, 'case-0001');
    await handOver(page, 'Niels Aro', [
      'Nadia Berg (Approver)',
      'Niels Aro (Trader)',
      'Noah Vance (Approver)',
    ]);
    await signOut(page);

    await signIn(page, 'user-nadia');
    await openCase(page, 'case-0001');
    await expect(main(page)).toContainText('One approval is needed.');
    await approve(page);
    await expect(status(page, 'Approved')).toBeVisible();
    await expect(main(page)).toContainText('The trade can go ahead');
    await expect(itemsOf(page, 'Approvals')).toHaveText([/^Nadia Berg/]);
  });

  test('a large case of an approver waits for a third one', async ({ page, signIn }) => {
    await signIn(page, 'user-noah');
    await openCase(page, 'case-0003');
    await approve(page);
    for (const [again, others] of [
      ['user-noah', ['Reject', 'Cancel the case', 'Hand over']],
      ['user-nadia', ['Cancel the case', 'Hand over']],
    ] as const) {
      await signOut(page);
      await signIn(page, again);
      await openCase(page, 'case-0003');
      await expect(status(page, 'Waiting for approval')).toBeVisible();
      await expect(status(page, '1 of 2')).toBeVisible();
      await expect(itemsOf(page, 'Approvals')).toHaveText([/^Noah Vance/]);
      await expect(actions(page)).toHaveText(others);
      await expect(main(page)).toContainText(
        'If the team has no other approver, the case waits until it has one.',
      );
    }
  });

  test('rejected and cancelled cases stay as they ended', async ({ page, signIn }) => {
    await signIn(page, 'user-nora');
    for (const [id, words, history, approvals] of [
      [
        'case-0010',
        'Rejected',
        [/^Nora Lind created/, /^Nadia Berg rejected.*Reason: The client asked "why\?"/],
        'Nobody approved it.',
      ],
      [
        'case-0011',
        'Cancelled',
        [/^Nora Lind created/, /^Nora Lind cancelled(?!.*Reason)/],
        'Nobody approved it.',
      ],
      [
        'case-0012',
        'Cancelled',
        [
          /^Niels Aro created/,
          /^Nadia Berg approved/,
          /^Noah Vance cancelled.*Reason: The client changed their mind/,
        ],
        'Nadia Berg',
      ],
    ] as const) {
      await openCase(page, id);
      await expect(status(page, words), id).toBeVisible();
      await expect(itemsOf(page, 'History'), id).toHaveText([...history]);
      await expect(
        main(page).getByRole('region', { name: 'Approval', exact: true }),
        id,
      ).toContainText(approvals);
      await expect(main(page), id).not.toContainText(/approvals? (?:is|are) needed|\d of \d/);
      await expect(settledShare(page), id).toHaveCount(0);
      await expect(settledShare(page, 'Settled'), id).toHaveCount(0);
      await expect(itemsOf(page, 'Settlements'), id).toHaveCount(0);
      await expect(actions(page), id).toHaveCount(0);
    }
  });

  test('South approves and settles its own cases', async ({ page, signIn }) => {
    test.slow(); // four people, one after the other
    for (const [approver, words] of [
      ['user-sofia', 'Waiting for approval'],
      ['user-silas', 'Approved'],
    ] as const) {
      await signIn(page, approver);
      await openCase(page, 'case-0014');
      await approve(page);
      await expect(status(page, words)).toBeVisible();
      await signOut(page);
    }

    await signIn(page, 'user-sami');
    await openCase(page, 'case-0018');
    await settle(page, 'OLD-PART-S', '750,000.50');
    await expect(status(page, 'Partly settled')).toBeVisible();
    await expect(settledShare(page)).toContainText('1,249,999.50 USD');
    await signOut(page);

    await signIn(page, 'user-nora');
    await expectNotFound(page, 'case-0014');
    await expectNotFound(page, 'case-0018');
  });

  test('everybody still sees what they saw', async ({ page, signIn }) => {
    const cases = main(page).getByRole('link', { name: /^case-/ });
    const imported = page.getByRole('rowheader', { name: 'Marlowe, Pike & Søn' });
    for (const userId of ['user-sami', 'user-sofia']) {
      await signIn(page, userId);
      await expect(cases).toHaveText(caseIds(13, 24));
      await page.goto('/clients');
      await expect(page.getByRole('rowheader', { name: 'Kestrel Maritime' })).toBeVisible();
      await expect(imported).toHaveCount(0);
      await expectNotFound(page, 'case-0001');
      await signOut(page);
    }

    await signIn(page, 'user-adam');
    await expect(cases).toHaveText(caseIds(5, 24));
    await main(page).getByRole('link', { name: 'Next page' }).click();
    await expect(cases).toHaveText(caseIds(1, 4));
    await page.goto('/clients');
    await expect(imported).toBeVisible();
    await expect(page.getByRole('rowheader', { name: 'Kestrel Maritime' })).toBeVisible();
    // Waiting, approved and settled, of both teams; no other test acts on these.
    for (const id of ['case-0013', 'case-0015', 'case-0004', 'case-0016', 'case-0007']) {
      await openCase(page, id);
      await expect(actions(page), id).toHaveCount(0);
    }
  });
});

testOnStage2.describe('an installation of stage 2 goes on', () => {
  testOnStage2(
    'a case with one approval changes hands and is approved',
    async ({ page, signIn }) => {
      await signIn(page, 'user-nora');
      await openCase(page, 'case-0005');
      await expect(main(page)).toContainText('Owner: you');
      // Nadia has approved it.
      await handOver(page, 'Niels Aro', ['Niels Aro (Trader)', 'Noah Vance (Approver)']);
      await expect(status(page, '1 of 2')).toBeVisible();
      await signOut(page);

      await signIn(page, 'user-noah');
      await openCase(page, 'case-0005');
      await approve(page);
      await expect(status(page, 'Approved')).toBeVisible();
      await expect(itemsOf(page, 'Approvals')).toHaveText([/^Nadia Berg/, /^Noah Vance/]);
    },
  );

  testOnStage2('an approved case changes hands and is settled', async ({ page, signIn }) => {
    await signIn(page, 'user-noah');
    await openCase(page, 'case-0008');
    await expect(main(page)).toContainText('Owner: Niels Aro');
    await handOver(page, 'Nora Lind', ['You (Approver)', 'Nora Lind (Trader)']);
    await signOut(page);

    await signIn(page, 'user-nora');
    await openCase(page, 'case-0008');
    await settle(page, 'NEW-OWNER-N');
    await expect(status(page, 'Settled')).toBeVisible();
    await expect(itemsOf(page, 'Settlements')).toHaveText([
      /^600,000\.00 EUR.*NEW-OWNER-N.*Nora Lind/,
    ]);
  });

  testOnStage2(
    'a partly settled case of South changes hands and is settled',
    async ({ page, signIn }) => {
      await signIn(page, 'user-sami');
      await openCase(page, 'case-0025');
      await expect(main(page)).toContainText('Owner: you');
      // Only people of South, without Silas, who has approved it.
      await handOver(page, 'Selma Ruiz', ['Selma Ruiz (Trader)', 'Sofia Marsh (Approver)']);
      await signOut(page);

      await signIn(page, 'user-selma');
      await openCase(page, 'case-0025');
      await settle(page, 'NEW-OWNER-S');
      await expect(status(page, 'Settled')).toBeVisible();
      await expect(itemsOf(page, 'Settlements')).toHaveText([
        /Sami Okoye/,
        /Sofia Marsh/,
        /^300,000\.25 EUR.*NEW-OWNER-S.*Selma Ruiz/,
      ]);
    },
  );
});
