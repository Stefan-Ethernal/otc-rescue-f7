# Task 02 — Two approvals in the API

**Goal:** A case above 1,500,000.00 becomes `APPROVED` only with the approvals of two approvers who did not create it. Every case
says how many approvals it needs and who gave them. The specification and its checks say the same.

**Estimate:** 1.0 h. **Branch:** `feat/02-two-approvals`.
**PR title:** `feat(api): ask for two approvals above 1,500,000.00`.

**Touches:**

- Modify: `apps/api/src/domain/desk-rules.ts`, `apps/api/src/domain/desk-rules.spec.ts`,
  `apps/api/src/domain/case-life.ts`, `apps/api/src/domain/case-life.spec.ts`,
  `apps/api/src/cases/case-actions.service.ts`, `apps/api/src/cases/case-creation.service.ts`,
  `apps/api/src/cases/case-store.ts`, `apps/api/src/cases/case-list.service.ts`, `apps/api/src/http/api-error.ts`
- Modify tests: `apps/api/test/case-actions.e2e-spec.ts`, `apps/api/test/case-races.e2e-spec.ts`,
  `apps/api/test/case-list.e2e-spec.ts`, `apps/api/test/case-creation.e2e-spec.ts`,
  `apps/api/test/migration.e2e-spec.ts`
- Modify: `packages/contract/index.d.ts`, `apps/web/src/lib/shapes.ts` and the web tests that build a case (the new
  fields only)
- Modify: `e2e/tests/cases.spec.ts` (the new fields of `largeCase` only)
- Modify: `apps/web/src/pages/case/allowed-actions.ts`, `apps/web/src/pages/case/allowed-actions.test.ts`,
  `apps/web/src/pages/case/case-history.tsx`, `apps/web/src/pages/case/case.test.tsx` (only what keeps the page true)
- Create: `apps/web/src/lib/case-progress.ts`, `apps/web/src/lib/case-progress.test.ts`
- Modify: `spec/product.md`, `spec/api.md`, `docs/acceptance.md`, `scripts/contract-check.ts`, `DECISIONS.md` (D22 to
  D24; D15 gets the exception), `CLAUDE.md` (`spec/` is kept up to date with the behaviour; only `seed.json` is never
  edited)

**Interfaces:**

- Consumes: `restoreStage1`, `createEmptyDatabase` (01).
- Produces: `approvalsNeeded(amount: bigint): 0 | 1 | 2`; in `packages/contract` `Approval`, `Case.approvalsNeeded`, `Case.approvals`,
  `ALREADY_APPROVED`; `waitsFor` and `approvalsMissing` in `apps/web/src/lib/case-progress.ts` (signatures in the index).

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a case of 1,500,000.01 by Nora, when Nadia approves, then 200, `PENDING`, `approvalsNeeded` 2, one approval with her name and time and one `APPROVED` event; when Noah approves, then `APPROVED` with both, in order | test `a case above 1,500,000.00 needs two approvals` (red at Step 2) |
| S2 | happy | Given amounts of 500,000.00, 500,000.01, 1,500,000.00 and 1,500,000.01, when created, then 0, 1, 1 and 2 approvals are needed, and only the first starts `APPROVED` | test `the amount says how many approvals are needed` (red at Step 2) |
| S3 | negative | Given Nadia's approval of S1, when she approves again, then 409 `ALREADY_APPROVED` and nothing changes, also after the desk's cutoff (409 before 422); when the case is `APPROVED`, then 409 `INVALID_STATE` | test `nobody approves a case twice` (red at Step 2) |
| S4 | negative | Given Nadia's own case of 2,000,000, when she approves, then 403 `OWN_CASE`; when Noah approves, then it stays `PENDING` with one approval, and both see it so later | test `a case waits until its team has enough approvers` (red at Step 2) |
| S5 | interaction | Given the case of S4 waiting, when Niels becomes an approver in the database and approves, then it is `APPROVED` | same test as S4 (red at Step 2) |
| S6 | interaction | Given one approval, when the second comes after the cutoff, with an ended consent or a limit that is full, then 422 as for one approval, the case is `PENDING`, and the first approval stays; the case itself does not count twice in the limit | test `both approvals are checked at their own moment` (red at Step 2) |
| S7 | interaction | Given Nadia and Noah approve a case of 2,000,000 at the same moment, then both get 200 and the case is `APPROVED` with two approvals and two events | test `two approvals that meet both count` (red at Step 2) |
| S8 | negative | Given three approvers who meet on it, then two get 200 and one 409 `INVALID_STATE`; on a case that needs one approval, one of two gets 200; one person twice at the same moment gives 200 and 409 `ALREADY_APPROVED` while the case is still pending | test `no approval too many counts` (red at Step 2) |
| S9 | negative | Given an approval that meets a rejection or a cancellation on a case that needs two, then one gets 200 and the other 409 `INVALID_STATE` | test `an approval and a rejection that meet do not both succeed` (a guard: green from the start, seen red at Step 4 by a scratch break after the implementation: let an approval pass any missed event and skip the state) |
| S10 | happy | Given one approval, when Noah rejects, or Nadia, who approved, then `REJECTED`, final, and the approval is still listed; when Nora cancels, then `CANCELLED` | test `one rejection ends a case that has an approval` (red at Step 2) |
| S11 | interaction | Given the data of stage 1, migrated, when read, then an approved case of 2,000,000 is `APPROVED` with `approvalsNeeded` 2 and one approval and can be settled; a waiting one of 2,000,000 needs two approvals from now on | test `cases of stage 1 follow the new rule only while they wait` (red at Step 2) |
| S12 | interaction | Given cases with 0, 1 and 2 approvals, when listed, then each item has both fields and no `events`, equal to those of the single case | test `the list says who has approved` (red at Step 2) |
| S13 | negative | Given a trader, an administrator and an approver of South, when they approve, then 403, 403 and 404 as before | existing tests `the role is checked first`, `cases of the other team cannot be acted on` |
| S14 | interaction | Given 20,000 cases with events, when a page of 100 and the whole export are read, then the time is at most 1.5 times that of `main` on the same data | live: Step 7 → both times in the deviations file |
| S15 (round 0) | negative | Given the migrated case of 2,000,000 that is `APPROVED` with one approval, when its approver or the other approver of the team approves, then 409 `INVALID_STATE` for both and nothing changes; the settled one of 2,000,000 also has `approvalsNeeded` 2 and its one approval | test `cases of stage 1 follow the new rule only while they wait` (red at Step 2) |
| S16 (round 0) | negative | Given a case of 600,000, when one approver approves twice, one after the other or at the same moment, then 200 and 409 `INVALID_STATE`, never `ALREADY_APPROVED` | test `no approval too many counts` (red at Step 2) |
| S17 (round 0) | interaction | Given two approvals and a rejection that meet on a case of 2,000,000, then either both approvals get 200, the rejection 409 and the case is `APPROVED`, or only the rejection gets 200, both approvals 409 `INVALID_STATE` and the case is `REJECTED` | test `two approvals and a rejection that meet leave one outcome` in `case-races.e2e-spec.ts` (red at Step 2) |
| S18 (round 0) | interaction | Given a case of 2,000,000 with the approval of Noah, when Noah becomes a trader or moves to South in the database, then his approval stays listed and the one of Nadia makes the case `APPROVED`; his own next try gets 403 as a trader, 404 as an approver of South | test `an approval stays when its approver changes role` in `case-actions.e2e-spec.ts` (red at Step 2) |
| S19 (round 0) | interaction | Given a second approval whose `X-As-Of` is earlier than that of the first, when the case and the list are read, then `approvals` has the order in which they were given, as the `APPROVED` events | test `the list says who has approved` (red at Step 2) |
| S20 (round 0) | interaction | Given a case of 2,000,000 with one approval, when Nora sends its creation request again, then 200, `PENDING`, `approvalsNeeded` 2 and the one approval | test `a repeated request shows the approvals so far` in `case-creation.e2e-spec.ts` (red at Step 2) |
| S21 (round 0) | negative | Given the approval of Nadia of S1, when she approves again, then the message says that the approval of another approver is missing | test `nobody approves a case twice` (red at Step 2) |
| S22 (round 0) | interaction | Given a pending case of 2,000,000 that Nadia approved, when she opens it, then "Reject" and "Cancel the case" are offered, "Approve" is not, and a sentence says that another approver has to approve | test `only possible actions are offered` in `allowed-actions.test.ts` (red at Step 2) |
| S23 (round 0) | interaction | Given two approvals, when the history is shown, then both are there, each once, without a warning of React about keys | test `the history is complete` in `case.test.tsx` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests** of the table. The races use `meet` and `holdCase` of `case-races.e2e-spec.ts` with
  expectations of their own (`expectOneWinner` stays as strict as it is); the third
  approver is Niels, whose `role` the test sets to `APPROVER` in the database, because only people of the seed can sign in there. The two rules get unit tests in `apps/api/src/domain`, `waitsFor` and
  `approvalsMissing` in `case-progress.test.ts`: the creator, a trader, an administrator, someone who has approved, and an old
  `APPROVED` case with one of two approvals, for which nothing is missing.

- [x] **Step 2: Run them and see them fail.** `pnpm test:api test/case-actions.e2e-spec.ts test/case-races.e2e-spec.ts
  test/case-list.e2e-spec.ts test/case-creation.e2e-spec.ts test/migration.e2e-spec.ts` and `pnpm check:fast`. Expected: the new
  tests fail, except the guard, and the existing ones that compare a whole case and now expect the two fields (the PR names them).

- [x] **Step 3: Implement the rule.** The number of approvals comes from the amount alone (D22). Under the lock of the case an approval
  is refused in this order: `OWN_CASE`, events that the sender has not seen (as today), a state other than `PENDING`,
  `ALREADY_APPROVED`, then consent and desk. The status changes
  with the last approval that is needed. The check for events that the sender has not seen stays for every action, but an approval
  passes it when all missed events are approvals and the case is still `PENDING` (D23). A person's own missed approval is
  `ALREADY_APPROVED` while the case is still `PENDING`, else `INVALID_STATE`; `DECISIONS.md` says D23 with this limit. The message tells an approver that the approval of another person is what is missing.

- [x] **Step 4: Give every case the two fields.** Single case, creation, repeated request, every action and the list. They are derived
  from the events. The list reads the events of the rows of its page only, in the same snapshot.
  The export has no column for them: its lines are built without the approvals and read no more than today.
  Command: as Step 2. Expected: all pass.

- [x] **Step 5: Keep the page true** until task 05: `allowedActions` offers "Approve" only where `waitsFor` is true, and "Reject" as before, `whyNot` says why (S22); two
  approvals in the history have keys of their own. Only what Touches names: the words of the dialog and the news come with task 05, the numbers
  that say what waits with task 04.
  Command: `pnpm check:fast`. Expected: green, with a test for each.

- [x] **Step 6: Bring the specification up to date.** `spec/product.md`, "The life of a case": the three steps of the amount, two
  different approvers who did not create the case, `PENDING` after the first, both checked, one rejection is enough, waiting for enough
  approvers, older cases; the sentence on two people at the same moment gets its exception. `spec/api.md`: the code, the two fields in the example and the
  comments of the shape. `docs/acceptance.md`: a row for each changed sentence; no row keeps quoting old text, and
  the proofs name the new titles of tests.
  `scripts/contract-check.ts`: the two fields everywhere, `ALREADY_APPROVED` provoked, the second approver as a person, and the
  route `approve` for two approvals (status and last event differ after the first one; Noah signs in before his address is locked). Its knowledge comes from `spec/`, not from the project's types.
  Command: `pnpm check:acceptance && pnpm check:contract`. Expected: `contract: ok`, with `code   409 ALREADY_APPROVED`.

- [x] **Step 7: Measure the list.** Fill a scratch database with 20,000 cases by SQL, time `GET /api/cases?pageSize=100` and the export on `main` and
  on the branch, three runs each, and read the plan of the slowest query (`sql:query-review`). Expected: S14.

- [x] **Step 8: Write D22 to D24 and commit.**

  ```bash
  git add apps packages e2e spec docs scripts DECISIONS.md CLAUDE.md
  git commit -m "feat(api): ask for two approvals above 1,500,000.00"
  ```

## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
pnpm check:clone
```

Expected: all green; proves S1 to S13. Step 7 proves S14.

## Done when

- Two different approvers are needed above 1,500,000.00 and nowhere else (S1 to S6, S10, S13), also when they meet (S7 to S9).
- Older cases behave as the brief says (S11), and every case names its approvals (S12) without a slow list (S14).
- `spec/`, the matrix and the contract check agree with the application.
