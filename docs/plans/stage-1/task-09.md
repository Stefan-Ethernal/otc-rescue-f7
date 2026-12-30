# Task 09 — Case actions API

**Goal:** Approving, rejecting, settling and cancelling, with who may do what, what is final, and the check
that an approval is still possible. Of two people who act at the same moment, one succeeds.

**Estimate:** 0.5 h. **Branch:** `feat/09-case-actions`.
**PR title:** `feat(api): add approving, rejecting, settling and cancelling`.

**Touches:**

- Modify: `apps/api/src/cases/case-actions.controller.ts`, `apps/api/src/cases/case-actions.service.ts` (the
  empty provider of task 07)
- Create: `apps/api/src/domain/case-life.ts`, `apps/api/src/domain/case-life.spec.ts`,
  `apps/api/test/case-actions.e2e-spec.ts`, `apps/api/test/case-races.e2e-spec.ts`

**Interfaces:**

- Consumes: `CaseStore` (`lock`, `append`), `TradeCheckService` (`lockForTrade(tx, trade)`, then
  `requirePossible(tx, locked, now, exceptCaseId)`), `toCase`, `createCase`, the action slots (07), the
  request decorators, `ApiError`, `text` (04).
- Produces: the four routes, and in `case-life.ts` `nextStatus(status: CaseStatus, action: CaseAction): CaseStatus | null`
  with `CaseAction = 'approve' | 'reject' | 'settle' | 'cancel'`.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a pending case, when another approver of the team approves it and a trader settles it, then `APPROVED`, `SETTLED`, 200 each, and the history has who, when and the reference, oldest first | test `a case is approved and settled` (red at Step 2) |
| S2 | happy | Given a pending case, when rejected with a reason, then `REJECTED` with the reason in the history | test `a rejection keeps its reason` (red at Step 2) |
| S3 | happy | Given a pending and an approved case, when cancelled with a reason, with `reason: null`, with `{}` and without any body, then `CANCELLED`, the note is the reason or null | test `a cancellation may have a reason` (red at Step 2) |
| S4 | negative | Given every status and every action, when tried, then only the moves of the product succeed and the rest are 409 `INVALID_STATE`, whose message names the state | test `each state allows only its own actions` (red at Step 2) |
| S5 | negative | Given a case an approver created, when they approve or reject it, then 403 `OWN_CASE`, in every state; they may cancel and settle it | test `nobody decides on a case they created` (red at Step 2) |
| S6 | negative | Given a case of a colleague, when a trader cancels it, then 403 `FORBIDDEN`; their own works; an approver cancels any of the team | test `a trader cancels only their own cases` (red at Step 2) |
| S7 | negative | Given a trader approving or rejecting, and an administrator doing anything, when tried, even with a wrong body or an unknown id, then 403 `FORBIDDEN` | test `the role is checked first` (red at Step 2) |
| S8 | negative | Given a blank, 501-character or non-text reason or reference, or a missing one when rejecting or settling, when sent for an unknown case, then 400; 500 characters, also of emoji, are accepted | test `reasons and references have one to 500 characters` (red at Step 2) |
| S9 | negative | Given a case of the other team, when any action is tried, then 404 like an unknown id | test `cases of the other team cannot be acted on` (red at Step 2) |
| S10 | negative | Given a pending case, when approved after the consent ended, after the cutoff, or with the limit used up (the test lowers the desk's `openLimit` in the database, because no route can bring this about), then 422 with the code and every reason; the case stays `PENDING` and its history unchanged; approved the next morning it works | test `an approval is checked at its own moment` (red at Step 2) |
| S11 | interaction | Given a pending case that fills the desk's limit exactly, when approved, then it is not counted twice (D7) | test `a case does not stand in its own way` (red at Step 2) |
| S12 | interaction | Given one pending case, when approve, reject and cancel arrive at once, ten times over, then exactly one is 200 and the rest 409, and one event is added | test `only one of two people succeeds` (red at Step 2) |
| S13 | interaction | Given approvals and creations on one desk at once, when all end, then no deadlock, and the open sum is within the limit | test `approvals and new cases share the limit` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests.** `case-life.spec.ts` covers S4's table without HTTP too. The races send
  real parallel requests and read the stored events.

- [ ] **Step 2: Run them and see them fail.** `pnpm --filter @otc/api run test:unit case-life; pnpm test:api case-actions case-races`.
  Expected: fail, 404.

- [ ] **Step 3: Implement the life of a case.** `nextStatus` as one table with an exhaustive check.
  Command: `pnpm --filter @otc/api run test:unit case-life`. Expected: pass.

- [ ] **Step 4: Implement the actions.** One path for all four, in a transaction: lock the case within the team
  (404), whose case it is (403), the state (409), for an approval `lockForTrade` and `requirePossible` without the case itself
  (422), then `append`. All answer 200, not Nest's 201. Approving ignores a body. The fee is not computed again.
  Command: `pnpm test:api case-actions case-races`. Expected: pass.

- [ ] **Step 5: Commit.**

  ```bash
  git add apps/api
  git commit -m "feat(api): add approving, rejecting, settling and cancelling"
  ```

## Verify

```bash
pnpm check
pnpm test:api case-actions
ok=0; for i in 1 2 3 4 5; do pnpm test:api case-races || { ok=1; break; }; done; echo "last $ok"; test "$ok" -eq 0
```

Expected: exit 0, every test S1 to S13 passed; five runs of the races in a row pass, `last 0`.

## Done when

- Every move of the product works and is in the history, and no other does (S1–S4).
- Who may act follows role, creator and team, in the contract's order (S5–S9).
- An approval counts only when the trade is still possible (S10, S11), and simultaneous acts leave one
  winner and a kept limit (S12, S13).
