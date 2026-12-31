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
