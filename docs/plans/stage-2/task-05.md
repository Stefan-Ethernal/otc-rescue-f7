# Task 05 — Case screen

**Goal:** The page of a case shows who has approved, what is missing, how much is settled and how much is left, and lets people give
the second approval and settle in parts. It never leads anybody to settle twice.

**Estimate:** 1.6 h. **Branch:** `feat/05-case-ui`.
**PR title:** `feat(web): approve twice and settle in parts on the case`.

**Touches:**

- Modify: `apps/web/src/pages/case.tsx`, `apps/web/src/pages/case/allowed-actions.ts`,
  `apps/web/src/pages/case/allowed-actions.test.ts`, `apps/web/src/pages/case/action-dialog.tsx`,
  `apps/web/src/pages/case/case-facts.tsx`, `apps/web/src/pages/case/case-history.tsx`,
  `apps/web/src/pages/case/case.test.tsx`
- Create: `apps/web/src/pages/case/case-progress-panel.tsx` (approvals and settlements)
- Modify: `e2e/tests/case.spec.ts`, `DECISIONS.md` (D28; D20 names both limits)

**Interfaces:**

- Consumes: `waitsFor`, `approvalsMissing`, `ALREADY_APPROVED` (02); `amountLeft`, `readAmount`, `Settlement`, `SETTLEMENT_TOO_LARGE` (03).
- Produces: nothing that a later task uses. `frame.tsx`, `pages/approvals*`, `pages/cases*` and `pages/new-request/**` belong to
  task 04, which runs beside this one.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora's case of 2,000,000, when Nadia approves on the screen, then it says that one more approval is needed, names her approval with its time, and offers her "Reject" and "Cancel the case" but not "Approve"; when Noah approves, then the case is approved, with both names | test `a large case is approved by two people on the screen` (red at Step 2) |
| S2 | happy | Given an approved case of 400,000, when Niels settles 150,000 with a reference, then "Partly settled", settled and left with the currency, the settlement with amount, reference, person and time; when he settles the rest, which the dialog has filled in, then "Settled" and both settlements | test `a case is settled in parts on the screen` (red at Step 2) |
| S3 | negative | Given 250,000.00 left, when 250,000.01, nothing, `0`, `12.345` or `abc` is typed, then the dialog says what is wrong before anything is sent; it accepts `250 000` and `250,000.00` | test `the amount of a settlement is checked while typing` in `case.test.tsx` (red at Step 2) |
| S4 | interaction | Given Niels has the dialog open with 400,000 filled in and Nora settles 150,000 meanwhile, when he sends, then nothing is settled, he learns who settled how much and what is left, and what he typed is kept | test `an outdated rest is not settled` in `case.spec.ts` (red at Step 2) |
| S5 | negative | Given the answer to a settlement is lost although it counted, when the page has loaded the case, then it says that the settlement is recorded and offers no repetition; the API got one request | test `a lost answer never settles twice` in `case.test.tsx` (red at Step 2) |
| S6 | negative | Given the answer is lost and the settlement is not in the case, or the case cannot be loaded either, then the page says so, says that it may still arrive, and offers only to load the case again; a new settlement starts from the case as loaded | test `a settlement without an answer is looked up first` in `case.test.tsx` (red at Step 2) |
| S7 | interaction | Given a colleague settled the same amount while Niels's answer was lost, when the case is loaded, then only a settlement by him with his amount and reference counts as his | same test as S6 (red at Step 2) |
| S8 | interaction | Given both approvers have the case of 2,000,000 open, when Nadia approves and then Noah, without a reload, then his approval counts, and he reads that hers came before | test `the second approver needs no reload` in `case.spec.ts` (red at Step 2) |
| S9 | negative | Given the lost answer of an approval that is repeated, when the API says `ALREADY_APPROVED`, then the page says that the approval has counted and what is missing | test `a repeated approval is told as counted` in `case.test.tsx` (red at Step 2) |
| S10 | interaction | Given a case above 1,500,000.00 that stage 1 approved with one approval, when opened as approved, settled or cancelled, then its one approval is named, nothing is said to be missing, and it is not called an error | test `an older approved case misses nothing` in `case.test.tsx` (red at Step 2) |
| S11 | negative | Given each role, creator, status and approval, when opened, then exactly the actions the API allows are offered and a sentence says who acts otherwise; for a partly settled case, that it can no longer be cancelled | test `only possible actions are offered`, extended (red at Step 2) |
| S12 | happy | Given two approvals and three settlements, when the history is read, then it has every event in order with its amount and reference, each once, without a warning about keys | test `the history is complete`, extended (red at Step 2) |
| S13 | negative | Given Nadia's own case of 2,000,000 with Noah's approval, when she opens it, then it says that "another approver of team North" decides, words that a test of task 04's file reads too, and that the case waits until the team has one | test `an approver is told about their own case` in `case.test.tsx`, extended (red at Step 2) |
| S14 | negative | Given references of 500 characters without a space and with `<script>`, 20 settlements and an amount of 12 digits, when shown at 390 px, then it is text and nothing is cut off; the accessibility check finds nothing in both schemes, dialogs included | tests `typed text is only text`, `case and approvals are accessible at both widths`, extended (red at Step 2) |
| S15 | interaction | Given a case up to 500,000.00 settled at once by keyboard, when done as before, then it takes one more look but no more typing than the reference | existing test `a case is approved and settled on the screen` |
| S16 | negative | Given 400,000 left and Niels's dialog open, when Nora settles 150,000 and Niels then sends 150,000 too, then no request to settle is made; the dialog keeps what he typed, says who settled how much and what is left, and asks again; when he confirms, it counts | test `an outdated part is not settled` in `case.spec.ts` (red at Step 2) |
| S17 | negative | Given two cases of 2,000,000, one of which Nadia has approved, when she approves the other, then no next case is offered to her | test `a case one has approved is not the next one` in `case.test.tsx` (red at Step 2) |
| S18 | happy | Given a case of 2,000,000 just created by a trader or an approver, when its page opens, then the notice says that two approvers, or two others, have to agree | test `a new large case says who has to agree` in `case.test.tsx` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests** of the table. In component tests the server of `test-server.ts` answers; a lost answer is a
  network failure after the request was counted.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit` and `pnpm build && pnpm test:e2e tests/case.spec.ts`. Expected: only the new and
  extended tests fail.

- [ ] **Step 3: Show where the case stands.** On top, beside the status: the approvals as "1 of 2", each with name and time, and what is
  missing; settled and left as amounts, with a `<progress>` that has a text beside it. A case that needs no approval says so in
  words. The settlements are a list with amount, reference, person and time. The history gets the amounts. Everything that took the
  first `APPROVED` event or the type of an event as unique (React keys, `indexOfOwn`, `standingOf`, the news in the dialog)
  works with several.

- [ ] **Step 4: Approve twice.** `waitsFor` decides only `approve`; `reject` stays for every approver who did not create the pending
  case, also after their own approval (D24). `NextToDecide` counts with `waitsFor`, and `Created` names the number of approvals. The texts before and after an approval say whether it is the last one
  needed. After the first approval nobody reads that the trade may go ahead.

- [ ] **Step 5: Settle in parts.** The dialog has the amount, filled with what is left, and the reference; below it, what will be left. The page
  always sends the amount (D28). Before a settlement is posted, the case is loaded again: when something has happened since the dialog
  opened, or it cannot be loaded, nothing is posted, and the dialog says why, keeps the text and asks again. After `SETTLEMENT_TOO_LARGE` or a 409 the case is loaded again. After an answer that was lost the dialog closes, the
  case is loaded, and the page says what it found: "Sending it again is safe" stays for the actions for which it is true.

- [ ] **Step 6: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [ ] **Step 7: UX review.** `/core:ux-review` of the case with one of two approvals (as Nora, Nadia and Noah), partly settled, settled in three parts and
  the dialog, at both widths and in both schemes, with the accounts of the seed. Fix what it finds at major or above; write the decision on
  each other finding down.

- [ ] **Step 8: Write D28 and commit.**

  ```bash
  git add apps/web e2e DECISIONS.md
  git commit -m "feat(web): approve twice and settle in parts on the case"
  ```

## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S18.

## Done when

- Two people approve and several settle on the screen, and everybody sees who did what and what is missing or left (S1, S2, S8,
  S10 to S13, S18), and nobody is sent to a case that they have approved (S17).
- Nobody settles twice or more than they saw (S3 to S7, S16), and a repeated approval is told truly (S9).
- What worked before is as quick as before (S15), and long texts and small screens hold (S14).
