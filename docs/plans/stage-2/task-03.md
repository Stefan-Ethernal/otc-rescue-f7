# Task 03 — Settling in parts in the API

**Goal:** A case is settled by one or several settlements, each with an amount and a reference, which never come to more than its
amount. What is settled frees the desk's limit. Every case and the exported file say how much is settled.

**Estimate:** 1.1 h. **Branch:** `feat/03-settle-in-parts`.
**PR title:** `feat(api): settle cases in parts`.

**Touches:**

- Modify: `apps/api/src/domain/case-life.ts`, `apps/api/src/domain/case-life.spec.ts`,
  `apps/api/src/cases/case-actions.controller.ts`, `apps/api/src/cases/case-actions.service.ts`,
  `apps/api/src/cases/case-schemas.ts`, `apps/api/src/cases/case-schemas.spec.ts`, `apps/api/src/cases/case-store.ts`,
  `apps/api/src/cases/case-list.service.ts`, `apps/api/src/cases/case-list-query.ts`,
  `apps/api/src/cases/case-list-query.spec.ts`, `apps/api/src/cases/trade-check.service.ts` (`openAmounts`),
  `apps/api/src/http/api-error.ts`
- Modify tests: `apps/api/test/case-actions.e2e-spec.ts`, `apps/api/test/case-races.e2e-spec.ts`,
  `apps/api/test/case-list.e2e-spec.ts`, `apps/api/test/case-export.e2e-spec.ts`,
  `apps/api/test/eligibility.e2e-spec.ts`, `apps/api/test/case-creation.e2e-spec.ts`,
  `apps/api/test/order-of-checks.e2e-spec.ts`, `apps/api/test/migration.e2e-spec.ts`
- Modify: `packages/contract/index.d.ts`, `apps/web/src/lib/shapes.ts`, `apps/web/src/lib/case-progress.ts`,
  `apps/web/src/lib/case-progress.test.ts`, `apps/web/src/pages/case/allowed-actions.ts`,
  `apps/web/src/pages/case/allowed-actions.test.ts` and `apps/web/src/pages/case.tsx` (only what makes the page true for a partly
  settled case), web tests that build a case (the new fields only)
- Move: `apps/web/src/pages/new-request/amount.ts` and its test to `apps/web/src/lib/`; the imports in that directory
- Modify: `e2e/tests/journey.spec.ts` (the last column of the file), `e2e/tests/cases.spec.ts` (the new fields of
  `largeCase` only), `spec/product.md`, `spec/api.md`,
  `docs/acceptance.md`, `scripts/contract-check.ts`, `DECISIONS.md` (D26, D27; D12 where it speaks of `null`)

**Interfaces:**

- Consumes: `PARTIALLY_SETTLED`, `CaseChange.amount`, `settledAmount`, `restoreStage1` (01); `approvalsNeeded`, the fields of the approvals (02).
- Produces: in `packages/contract` `Settlement`, `Case.settledAmount`, `Case.settlements`,
  `SETTLEMENT_TOO_LARGE`; `amountLeft` in `apps/web/src/lib/case-progress.ts`; `readAmount` in `apps/web/src/lib/amount.ts`.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given an approved case of 400,000, when Nora settles `"150000.5"` with `SET-1` and Niels later the rest without an amount, then `PARTIALLY_SETTLED` with `settledAmount` `"150000.50"`, then `SETTLED` with `"400000.00"`; two settlements in order with amount, reference, time and person, and two `SETTLED` events with the references as notes | test `a case is settled in parts` (red at Step 2) |
| S2 | happy | Given an approved case, when settled at once without an amount, with `amount: null`, or with exactly its amount, then `SETTLED` with one settlement of the whole amount | test `a settlement without an amount settles all that is left` (red at Step 2) |
| S3 | negative | Given 250,000.00 left, when 250,000.01 is settled, then 422 `SETTLEMENT_TOO_LARGE`, the message says what is left, nothing changes; exactly 250,000.00 works | test `settlements never exceed the amount` (red at Step 2) |
| S4 | negative | Given an amount of `0`, `-1`, `1.001`, `1e3`, an empty string, a number instead of a string, 13 digits, or a missing reference, when sent, then 400 and nothing changes | test `the amount of a settlement is read like every amount` (red at Step 2) |
| S5 | negative | Given a pending, rejected, cancelled or settled case, when settled with too large an amount, then 409 `INVALID_STATE` (409 before 422) | test `each state allows only its own actions`, extended (a guard: green from the start, seen red at Step 4 by a scratch break after the implementation: check the sum before the state) |
| S6 | negative | Given a partly settled case, when its creator or an approver cancels it, or an approver approves or rejects, then 409 `INVALID_STATE`; the message about cancelling says that a part is settled | test `a partly settled case can only be settled` (red at Step 2) |
| S7 | interaction | Given two settlements of 300,000 and 200,000 of a case of 400,000 that meet, then one gets 200 and the other 409, and the sum is that of the winner; ten rounds of parts that meet never exceed the amount | test `settlements that meet never exceed the amount` (red at Step 2) |
| S8 | interaction | Given a settlement that meets a cancellation, then one wins | existing test `an approved case ends only once`, extended by a part (red at Step 2) |
| S9 | interaction | Given Tidewater with 3,000,000 open in EUR, when 400,000.50 of an approved case there is settled, then a new trade of 400,000.50 fits exactly and one cent more is `OPEN_LIMIT_REACHED`, in the search and at creation, for both teams | test `what is settled frees the limit, the rest does not` (red at Step 2) |
| S10 | happy | Given cases of every status, when the list and the export are narrowed by `PARTIALLY_SETTLED`, then exactly those; the header ends with `note,settledAmount`, and each line has the sum with two decimals, `0.00` where nothing is settled | test `the partly settled cases can be listed and exported` (red at Step 2) |
| S11 | negative | Given a reference that starts with `=` in the last settlement, when exported, then it stays text, and `settledAmount` is a plain number | existing tests `what people typed stays text in a spreadsheet`, `every typed column stays text`, extended (red at Step 2) |
| S12 | interaction | Given the data of stage 1, migrated, when read over HTTP, then a settled case has one settlement with its whole amount and the reference, time and person of then | test `a case settled in stage 1 shows its one settlement` (red at Step 2) |
| S13 | interaction | Given the role of a trader of the team who did not create the case, when they settle a part, then 200; an administrator gets 403, the other team 404 | existing tests `a trader settles a case of a colleague`, `the role is checked first`, `cases of the other team cannot be acted on` |
| S14 | interaction | Given a program that reads the exported file by position, when it reads the new file, then the 13 columns of stage 1 are in their old places | test `the export has every page of the narrowed list`, extended (red at Step 2) |
| S15 | interaction | Given a pending case of 600,000 and an approved one of 1,000,000 at Tidewater, of which 400,000.50 is settled, when the test sets `openLimit` to 1,199,999.50, then an approval gets 200; at 1,199,999.49 it gets `OPEN_LIMIT_REACHED` | test `an approval counts what is left of partly settled cases` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests** of the table, the races with `meet`. Unit tests: the life of a case with every pair of
  status and action; `amountLeft` with 12 digits and cents, exact.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:api` and `pnpm check:fast`. Expected: only the new and extended tests fail, except the guard.

- [ ] **Step 3: Implement settling.** The rule lives in `src/domain/case-life.ts` as a pure function of the amount, what is settled and
  what is asked for. The order under the lock: state, then the sum. The amount that counts is worked out from the locked case, never from
  the one that was read first. Two settlements that meet are treated by D23 as every other meeting: the second gets 409. The log
  names the person, the action and the case, never the reference.

- [ ] **Step 4: Implement the limit, the list, the filter and the export.** `openAmounts` sums amount minus settled amount of the three
  open statuses (D27). The export gets its last column. Every case gets `settledAmount` and `settlements`.
  Command: `pnpm test:api`. Expected: all pass.

- [ ] **Step 5: Keep the page true.** The shapes get the new fields. On the case page a partly settled case offers only "Settle", which until task 05 settles the rest, and its
  headline says that a part is settled. The new screens belong to 04 and 05. Move `amount.ts`.
  Command: `pnpm check:fast`. Expected: green.

- [ ] **Step 6: Bring the specification up to date.** `spec/product.md`: settling in "The life of a case", what a partly settled case allows, the open
  limit in rule 7 of "Finding a desk", older settled cases. `spec/api.md`: the body of `settle`, the code, the status, the two fields with their
  comments, the export's column, `amount?` and what a missing one means. `docs/acceptance.md`: its rows. `scripts/contract-check.ts`: the
  fields, the status, a settlement in parts, `SETTLEMENT_TOO_LARGE`, the filter.
  Command: `pnpm check:acceptance && pnpm check:contract`. Expected: `contract: ok`, with `code   422 SETTLEMENT_TOO_LARGE`.

- [ ] **Step 7: Write D26 and D27 and commit.**

  ```bash
  git add apps packages e2e spec docs scripts DECISIONS.md
  git commit -m "feat(api): settle cases in parts"
  ```

## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
pnpm check:clone
```

Expected: all green; proves S1 to S15.

## Done when

- A case is settled in parts up to exactly its amount, never beyond, also at the same moment (S1 to S5, S7, S8, S13).
- A partly settled case can only be settled further (S6) and counts with its rest (S9, S15).
- The list, the filter and the file know the new state (S10, S11, S14), and older settled cases have their settlement (S12).
