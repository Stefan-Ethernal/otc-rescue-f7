# Task 04 — Lists, approvals and new request screens

**Goal:** Wherever cases are listed, people see at a glance which approvals are missing and how much is settled and left. The page
Approvals and the number in the navigation count only what this approver can still decide. Whoever requests a trade learns
beforehand how many approvals it takes.

**Estimate:** 1.0 h. **Branch:** `feat/04-lists-ui`.
**PR title:** `feat(web): show what waits and what is settled in the lists`.

**Touches:**

- Modify: `apps/web/src/frame.tsx`, `apps/web/src/frame.test.tsx`, `apps/web/src/pages/approvals.tsx`,
  `apps/web/src/pages/approvals.test.tsx`, `apps/web/src/pages/cases.tsx`, `apps/web/src/pages/cases/case-table.tsx`,
  `apps/web/src/pages/cases/case-filters.tsx`, `apps/web/src/pages/cases/cases.test.tsx`,
  `apps/web/src/pages/cases/list-address.test.ts`, `apps/web/src/pages/new-request/words.ts`,
  `apps/web/src/pages/new-request/words.test.ts`, `apps/web/src/pages/new-request/confirmation.tsx`,
  `apps/web/src/pages/new-request/same-trades.tsx`, `apps/web/src/pages/new-request/new-request.test.tsx`,
  `apps/web/src/lib/amount.ts`, `apps/web/src/lib/amount.test.ts`
- Modify: `e2e/tests/approvals.spec.ts`, `e2e/tests/cases.spec.ts`, `e2e/tests/new-request.spec.ts`

**Interfaces:**

- Consumes: `PARTIALLY_SETTLED` with its words and badge (01), `waitsFor`, `approvalsMissing` (02), `amountLeft`, `lib/amount.ts` (03).
- Produces: nothing that a later task uses. `pages/case.tsx` and `pages/case/**` belong to task 05, which runs beside this one.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a case of 2,000,000 with Nadia's approval, a case of 600,000 without one, and a partly settled one, when Nora opens the list, then the first says that one of two approvals is there and by whom, the second that an approval is missing, the third how much is settled and how much is left with the currency, on a desktop and a phone | test `the list shows approvals and settlements at a glance` in `cases.spec.ts` (red at Step 2) |
| S2 | negative | Given an approved case above 1,500,000.00 with one approval, as stage 1 left it, when listed, then nothing is said to be missing | test `an older approved case misses nothing` in `cases.test.tsx` (a guard: green from the start, seen red at Step 4 by a scratch break after the implementation: count what is missing without looking at the status) |
| S3 | happy | Given the filter, when opened, then "Partly settled" is among the open statuses, narrows the list, stays in the address and in the saved file | test `the partly settled cases can be narrowed` in `cases.spec.ts` (red at Step 2) |
| S4 | happy | Given a case that Nadia approved first, when she and Noah open Approvals, then it is under Noah's decisions, with who approved and that his is the last approval needed; for Nadia it is in a section of its own, where another approver has to decide | test `a case leaves the decisions of whoever approved it` in `approvals.spec.ts` (red at Step 2) |
| S5 | interaction | Given S4, when both look at the navigation, then Noah's number counts the case and Nadia's does not | same test as S4 (red at Step 2) |
| S6 | negative | Given Nadia's own case of 2,000,000, when she opens Approvals, then it says that two other approvers have to agree and that the case waits until the team has them | test `an approver is told about their own case`, its part about `/approvals` extended; its part about the page of the case stays (red at Step 2) |
| S7 | happy | Given amounts of 500,000.00, 500,000.01, 1,500,000.00 and 1,500,000.01, when a trader or an approver enters one, then the entry and the confirmation say none, one, one and two approvals, to an approver "other approvers", and what happens when the team has too few | test `the page says how many approvals an amount needs` in `words.test.ts` (red at Step 2) |
| S8 | interaction | Given a partly settled case for the same trade, when Nora requests it once more, then the page warns that an open case exists | test `a partly settled case is still open` in `new-request.test.tsx` (red at Step 2) |
| S9 | negative | Given a client name of 200 characters, an amount of 12 digits and names of two approvers, when the list is shown at 390, 820 and 1280 px, then nothing is cut off or overlaps, and the accessibility check finds nothing in both schemes | tests `the list fits between phone and desk`, `the list is accessible at both widths`, extended (red at Step 2) |
| S10 | interaction | Given the confirmation of a request, when read, then it says that the case can be settled at once or in parts, and cancelled until something is settled | test `the confirmation says how a case is settled and until when it can be cancelled` in `new-request.test.tsx` (red at Step 2) |
| S11 (round 0) | happy | Given a case of 2,000,000 approved by Nadia and Noah, when listed as approved or partly settled, then both names are shown | test `the list names everybody who has approved` in `cases.test.tsx` (red at Step 2) |
| S12 (round 0) | negative | Given cases of 2,000,000 that were rejected or cancelled after one approval, and one settled in full, when listed, then no approval is said to be missing and no amount is said to be left | test `a finished case misses nothing and has nothing left` in `cases.test.tsx` (guard: scratch break at Step 4) |
| S13 (round 0) | negative | Given a case of 2,000,000 without an approval, when Noah opens Approvals, then it says that two approvals are needed and does not call his the last; for a case of 600,000 it says that his is enough | test `only the last approval is called the last` in `approvals.test.tsx` (red at Step 2) |
| S14 (round 0) | interaction | Given Nadia's only pending case is one she has approved, when she opens Approvals, then "Nothing waits for your decision" stands above the section of its own, its link does not say "Decide on", and the navigation shows no number | tests `an approved case is no longer hers to decide` in `approvals.test.tsx` and `no number after one's own approval` in `frame.test.tsx` (red at Step 2) |
| S15 (round 0) | interaction | Given Nadia's own cases of 600,000, of 2,000,000, and of 2,000,000 with Noah's approval, when she opens Approvals, then each says how many other approvers are still missing, and the last names Noah | test `each of her own cases says who is missing` in `approvals.test.tsx` (red at Step 2) |
| S16 (round 0) | happy | Given 1,500,000.01, when the confirmation is read, then both approvals must come before the cutoff of the desk, or wait until it is open again; for 600,000 the sentence stays as it is | test `both approvals have the deadline of the desk` in `new-request.test.tsx` (red at Step 2) |
| S17 (round 0) | happy | Given a list with cases, when the hint of the save button is read, then it names the fee, the settled amount and the last note; for an administrator also that the team is missing | test `the hint names what the file has` in `cases.test.tsx` (red at Step 2) |
| S18 (round 0) | negative | Given Approvals with all three sections, a client name of 200 characters and a long name of an approver, when shown at 390 and 1280 px in both schemes, then the accessibility check finds nothing and nothing scrolls sideways | test `approvals with every section is accessible at both widths` in `approvals.spec.ts` (red at Step 2) |
| S19 (round 0) | negative | Given the large cases of S9, when the table is shown at 1024 and 1280 px, then the table is no wider than the box around it | test `the list fits between phone and desk`, with an assertion on the widths of table and box (guard: scratch break at Step 4) |

## Steps

- [ ] **Step 1: Write the failing tests** of the table. Component tests build cases with the new fields; Playwright creates them over
  the API with `apiAs`.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit` and `pnpm build && pnpm test:e2e tests/approvals.spec.ts tests/cases.spec.ts
  tests/new-request.spec.ts`. Expected: only the new and extended tests fail, except the guard.

- [ ] **Step 3: Implement.** Words first, numbers with them: "1 of 2 approvals: Nadia Berg", "250,000.00 of 2,000,000.00 EUR settled, 1,750,000.00 EUR
  left". Colour never says something alone. The status column of the table holds it, so that no column is added. `waitsFor` decides in
  the navigation and on Approvals; no page compares names or amounts itself. `lib/amount.ts` says 0, 1 or 2 approvals from the two
  limits; `needsApproval` goes.

- [ ] **Step 4: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [ ] **Step 5: UX review.** `/core:ux-review` of the list, Approvals as Nadia and Noah, and the new request with 2,000,000, at both widths and in
  both schemes, with the accounts of the seed. Fix what it finds at major or above; write the decision on each other finding down.

- [ ] **Step 6: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): show what waits and what is settled in the lists"
  ```

## Corrections of round 0

They win over the lines above.

- S3: "(red at Step 2)": make it a guard, seen red at Step 4 by a scratch break (take the status out of `OPEN`). Settled by `deviations/task-03.md:4`.
- Touches: `case-filters.tsx`, `list-address.test.ts`: leave them unchanged unless the UX review asks for other words.
- S9: "names of two approvers": S11, and extend `largeCase` with both.
- S9: "at 390, 820 and 1280 px … in both schemes": add 820 in both schemes and keep every existing width.
- S9: "a client name of 200 characters", "(red at Step 2)": use 200 characters and assert the new words (approvals, settled, left) before each check.
- S6: "Nadia's own case of 2,000,000 … its part about the page of the case stays": keep the 600,000 case for the page of the case and create a second one of 2,000,000 for `/approvals`.
- S7: to an approver "other approvers": plural only for two approvals; the words for one stay. Settled by the index: an existing test changes only where the brief changes what it tests.
- Lines 51-52: "`lib/amount.ts` says 0, 1 or 2 approvals … `needsApproval` goes": keep that signature; replace the test by one of the new function with the same amounts plus 1,500,000.00 and 1,500,000.01.
- Consumes: `waitsFor`, `approvalsMissing`, `amountLeft`: also consume `hasApproved(user, c)`, which is exported already; "Created by you" keeps comparing the id of the creator.
- Line 24: "`pages/case/**` belong to task 05": task 04 only imports them; tell task 05 to keep both names and signatures.
- Step 3: the words in the status column: replace the first by the words about approvals; keep the second in its own element beside the amounts.
- Lines 33 and 35, S4 and S6: two approvals on Approvals: a lead without a number, and the number per case (S15). `e2e/tests/approvals.spec.ts:51` still wants "Another approver of your team" for the case of 600,000.
- S10: new words of the confirmation: keep both in one paragraph, for example "Until something is settled, you can cancel it.".

## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S10.

## Done when

- Every list says what is missing, settled and left (S1 to S3, S9), and claims nothing wrong about older cases (S2).
- Approvals and its number show each approver what waits for them (S4 to S6).
- A request says beforehand what it takes (S7, S8, S10).
