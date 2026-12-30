# Task 09 — Case actions API

**Goal:** Approving, rejecting, settling and cancelling, with who may do what, what is final, and the check
that an approval is still possible. Of two people who act at the same moment, one succeeds.

**Estimate:** 0.5 h. **Branch:** `feat/09-case-actions`.
**PR title:** `feat(api): add approving, rejecting, settling and cancelling`.

**Touches:**

- Modify: `apps/api/src/cases/case-actions.controller.ts`, `apps/api/src/cases/case-actions.service.ts` (the
  empty provider of task 07); for S15 `trade-check.service.ts`, `case-store.ts`, `cases.controller.ts`,
  `eligibility.controller.ts` and `case-creation.service.ts` in the same directory
- Create: `apps/api/src/domain/case-life.ts`, `apps/api/src/domain/case-life.spec.ts`,
  `apps/api/test/case-actions.e2e-spec.ts`, `apps/api/test/case-races.e2e-spec.ts`

**Interfaces:**

- Consumes: `CaseStore` (`lock`, `append`), `TradeCheckService` (`lockForTrade(tx, trade)`, then
  `requirePossible(tx, locked, now, exceptCaseId)`), `toCase`, `createCase`, the action slots (07), the
  request decorators, `ApiError`, `text` (04).
- Produces: the four routes, and in `case-life.ts` `nextStatus(status: CaseStatus, action: CaseAction): Exclude<CaseStatus, 'PENDING'> | null` (it fits `status` and `type` of `CaseChange`)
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
| S12 | interaction | Given one pending case, when approve, reject and cancel arrive at once, ten times over, then exactly one is 200 and the rest 409, and one event is added; an approval and a cancellation that met cannot both succeed either | test `only one of two people succeeds` (red at Step 2) |
| S13 | interaction | Given approvals and creations on one desk at once, when all end, then no deadlock, and the open sum is within the limit | test `approvals and new cases share the limit` (red at Step 2) |
| S14 (round 0) | negative | Given requests with two faults, when sent, then the earlier check answers. A trader cancelling a colleague's settled case gets 403 `FORBIDDEN`, not 409. Approving a colleague's settled case after the cutoff gets 409, not 422. Approving one's own pending case after the cutoff gets 403 `OWN_CASE`, not 422 | test `the first failed check answers` (red at Step 2) |
| S15 (round 0) | negative | Given a case or client of the other team, when a person of this team reads the case, acts on it, or uses the client for eligibility or creation, then the 404 is unchanged and one warning has the user id and the requested id. An id that exists nowhere, or is malformed (`case-0001%00`, `%0A`), gives the same 404 and no such warning | test `a refused look at the other team is logged` (red at Step 2), spying on `Logger.prototype.warn` |
| S16 (round 0) | interaction | Given a pending case whose client an administrator's import has since changed, when approved, then a jurisdiction outside the perimeter gives 422 `DESK_INELIGIBLE` with `JURISDICTION_OUTSIDE_PERIMETER`, and a consent that is now over gives 422 `CONSENT_EXPIRED`. The case stays `PENDING` | test `an approval sees the client as it is now` (red at Step 2) |
| S17 (round 0) | interaction | Given an approved case, when settle and cancel, or two settlements with different references, arrive at once, then exactly one is 200 and the other 409, and the one new event holds the winner's note | test `an approved case ends only once` (red at Step 2) |
| S18 (round 0) | happy | Given a case of 500,000 that started as `APPROVED`, when a trader who did not create it settles it, then 200 and the history is `CREATED`, `SETTLED` | test `a trader settles a case of a colleague` (red at Step 2) |
| S19 (round 0) | happy | Given a pending case, when approved with malformed JSON, another content type or `{"reason":""}`, then 200 `APPROVED` and the note is null | test `approving ignores a body` (red at Step 2) |
| S20 (round 0) | interaction | Given a pending case whose desk has since changed its fee tiers, when approved with an `X-As-Of` earlier than its creation, then the fee is the one confirmed at creation, and `APPROVED` follows `CREATED` in the answer and in a later `GET`, each with its own time | test `an approval keeps the fee and the order of events` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests.** `case-life.spec.ts` covers S4's table without HTTP too. The races send
  real parallel requests and read the stored events. S9 also asserts the message for an unknown case, else it is green before the code.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/api run test:unit case-life; pnpm test:api case-actions case-races`.
  Expected: fail, 404.

- [x] **Step 3: Implement the life of a case.** `nextStatus` as one table with an exhaustive check.
  Command: `pnpm --filter @otc/api run test:unit case-life`. Expected: pass.

- [x] **Step 4: Implement the actions.** One path for all four, in a transaction: lock the case within the team
  (404), whose case it is (403), the state (409), for an approval `lockForTrade` and `requirePossible` without the case itself
  (422), then `append`. All answer 200, not Nest's 201. Approving ignores a body. The fee is not computed again.
  For S15 `requireClient` takes the `User`, and `CaseStore` gets one method that looks an id up without the team and without a
  lock, only after a `null`; `find` and `lock` keep their signatures (task 08 uses them). Both controllers share the 404 of a case.
  Command: `pnpm test:api case-actions case-races`. Expected: pass.

- [x] **Step 5: Commit.**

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

Expected: exit 0, every test S1 to S20 passed; five runs of the races in a row pass, `last 0`.

## Done when

- Every move of the product works and is in the history, and no other does (S1–S4, S18–S20).
- Who may act follows role, creator and team, in the contract's order (S5–S9, S14, S15).
- An approval counts only when the trade is still possible (S10, S11, S16), and simultaneous acts leave one
  winner and a kept limit (S12, S13, S17).

## Plan revision

**Problem** (main session): an approved case can be cancelled, so an approval and a cancellation sent at the same moment both succeed, one
after the other, although `spec/product.md` says that two people who act at the same moment cannot both succeed.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S21 | interaction | Given a pending case whose row the test holds locked, when an approval and a cancellation arrive, wait for it (seen in `pg_blocking_pids`) and the test lets go, then exactly one is 200, the other 409 `INVALID_STATE` saying that somebody else has just acted on the case, and one event is added; when the cancellation is sent after the approval was answered, it is 200 | test `an approval and a cancellation that meet do not both succeed` (red at Step 6) |

- [x] **Step 6: Judge an act by the state its sender could know.** Read the case before the transaction (without a lock), then lock it; when an
  event was added in between, answer 409. S12 becomes strict again for requests that meet; its loop keeps the ten rounds.
  Command: `pnpm check`, then the five runs of `case-races` from Verify. Expected: exit 0, `last 0`.

**Problem** (first round of the code and security reviews). Tests first and seen red.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S22 | negative | Given an approver deciding on a case they created and a trader cancelling a colleague's case, when refused, then the log has exactly one warning each, with the person's id, the action and the case id, and no name or note | extended `nobody decides on a case they created` and `a trader cancels only their own cases` (red at Step 7) |
| S23 | negative | Given a rejection with a reason and a settlement with a reference, when done, then one line each with person and case id, and no line holds the reason or the reference | test `what people typed never reaches the log` (seen red by logging the note on purpose at Step 7) |
| S24 | interaction | Given one person whose two cancellations meet, then one 200, one 409 whose message starts "You have just acted on this case" | test `a double click is told as one` (red at Step 7 with the fixed text) |
| S25 | negative | Given a trader and an approver whose team was taken away in the database, when they read a case or act on it, then 500 and no case, never every team's | test `a person without a team sees no case` (red at Step 7) |

- [x] **Step 7: Close them.** One function turns a `User` into the team that `CaseStore` filters by: an administrator's is every team, anybody
  else without a team is an error (as in `clients.service.ts`); `cases.controller.ts` and `case-actions.service.ts` use it.
  Command: `pnpm check`, then the five runs of `case-races` from Verify. Expected: exit 0, `last 0`.
