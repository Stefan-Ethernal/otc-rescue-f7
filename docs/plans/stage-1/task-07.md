# Task 07 — Eligibility and creation API

**Goal:** `POST /api/eligibility`, `POST /api/cases` and `GET /api/cases/{id}`. The desk's limit holds and no
case is created twice, whatever happens at the same moment. The case store it builds is what the list and
the actions use.

**Estimate:** 0.6 h. **Branch:** `feat/07-case-creation`.
**PR title:** `feat(api): add eligibility and the creation of cases`.

**Touches:**

- Modify: `apps/api/src/cases/cases.module.ts`
- Create, in `apps/api/src/cases/`: `case-schemas.ts`, `case-schemas.spec.ts`, `case-store.ts`,
  `trade-check.service.ts`, `eligibility.controller.ts`, `cases.controller.ts`, `case-creation.service.ts`, and the
  slots `case-list.controller.ts`, `case-list.service.ts`, `case-actions.controller.ts` and
  `case-actions.service.ts` (empty classes, registered in the module)
- Create: `apps/api/test/eligibility.e2e-spec.ts`, `apps/api/test/case-creation.e2e-spec.ts`,
  `apps/api/test/case-concurrency.e2e-spec.ts`, `apps/api/test/support/cases.ts`

**Interfaces:**

- Consumes: `assessDesk`, `needsApproval`, `parseAmount`, `toHundredths`, `formatHundredths`, `isConsentValid`,
  `byName` (03), the request decorators, `ApiError`, `text`, `startTestApp` (04), `DbService`, `Tx` (02).
- Produces: the case slots, `CaseListController` first in the module so that `/cases/export` is not
  taken for an id; `createCase(agent, overrides?)` of `test/support/cases.ts`, which creates a case over HTTP; and:

  ```ts
  // case-store.ts; teamId null means every team
  export class CaseStore {
    find(on: Db | Tx, id: string, teamId: string | null): Promise<StoredCase | null>;
    lock(tx: Tx, id: string, teamId: string | null): Promise<StoredCase | null>;
    append(tx: Tx, stored: StoredCase, change: CaseChange): Promise<StoredCase>; // new status and one event
  }
  export interface CaseChange {
    readonly status: CaseStatus; readonly type: CaseEventType; readonly at: Date;
    readonly by: { readonly id: string; readonly name: string }; readonly note: string | null;
  }
  export function toCase(stored: StoredCase): Case;
  export function toCaseSummary(stored: Omit<StoredCase, 'events'>): CaseSummary;
  // trade-check.service.ts; the first locks the desk, then the client, and answers NOT_FOUND for an unknown id
  // (the caller has already looked the client up for their team; a client never changes team);
  // the second throws CONSENT_EXPIRED or DESK_INELIGIBLE
  export class TradeCheckService {
    lockForTrade(tx: Tx, trade: CheckedTrade): Promise<LockedTrade>;
    requirePossible(tx: Tx, locked: LockedTrade, now: Date, exceptCaseId?: string): Promise<{ feePct: bigint; feeAmount: bigint }>;
  }
  export interface CheckedTrade { readonly clientId: string; readonly deskId: string; readonly currency: string; readonly amount: bigint }
  ```

  `LockedTrade` is the trade with its locked desk and client. `StoredCase` has the joined names, money as `bigint` and `events` in order.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Copperfield (FR), 600,000 EUR, when eligibility is asked, then Quarry Lane 0.40 / 2400.00, then Tidewater 0.45 / 2700.00; Ironwood, Larkspur and Saltmarsh with their reasons, by name; `asOf` is the request's time; status 200 | test `the desks that can take the trade come first, the cheapest on top` (red at Step 2) |
| S2 | negative | Given a client without consent, when eligibility or a case is asked for, then 422 `CONSENT_EXPIRED`, also when the desk could not take it either | test `without consent nothing can be requested` (red at Step 2) |
| S3 | happy | Given 500,000.00 and 500,000.01, when created, then `APPROVED` and `PENDING`, 201, exactly the shape of the contract, one `CREATED` event, ids `case-0001`, `case-0002` | test `more than 500,000.00 needs an approval` (red at Step 2) |
| S4 | negative | Given a desk that became impossible since the search (past cutoff, limit, no agreement), when created, then 422 `DESK_INELIGIBLE` with every reason in order, and nothing is stored | test `everything is checked again when the case is created` (red at Step 2) |
| S5 | interaction | Given open cases of both teams in one currency, when a trade reaches exactly the limit and one is a cent above, then the first is created and the second refused; rejected, settled and cancelled cases and other currencies do not count | test `the limit counts the open cases of both teams` (red at Step 2) |
| S6 | interaction | Given room for three trades, when ten arrive at once from both teams, then exactly three are created | test `the limit holds when trades arrive together` (red at Step 2) |
| S7 | interaction | Given one `requestId` sent ten times at once and once more later, when answered, then one 201, ten 200, one case, the same body; also when that trade brings the desk exactly to its limit | test `a request creates one case, however often it is sent` (red at Step 2) |
| S8 | interaction | Given the same `requestId`, in capitals, with a version digit no standard knows, with another desk, or after the consent ran out, when the same person sends it, then 200 with the first case; when a colleague sends it, 201 with a new one (D6) | test `a repeated request id answers the first case, for its sender only` (red at Step 2) |
| S9 | negative | Given wrong amounts, sides, assets, currencies, ids and request ids, missing fields and numbers for texts, when sent, then 400 naming the field | test `a request that is not valid is refused` (red at Step 2) |
| S10 | negative | Given an unknown client, a client of the other team and an unknown desk, when asked, then 404 with the same words for the first two; an expired consent with an unknown desk is 404, a wrong amount with an unknown client 400 | test `clients of the other team do not exist` (red at Step 2) |
| S11 | negative | Given a case of South and an id that was never given, when Nora reads both, then the same 404; Adam reads both teams; an id with `%00`, quotes or a line break is 404 | test `cases of the other team do not exist` (red at Step 2) |
| S12 | negative | Given an administrator, when asking for eligibility or creating, even with a wrong body, then 403 | test `an administrator requests nothing` (red at Step 2) |
| S13 | interaction | Given an import that takes away the consent at the moment a case is created, when both end, then the case exists only if the consent was still valid when it was stored | test `a case never outruns an import` (red at Step 2) |
| S14 (round 0) | interaction | Given one `requestId`, when the same person sends it ten times at once, alternating between Quarry Lane and Tidewater, then one 201, nine 200 with that same case, one row stored, no 500 | test `one request id sent for two desks at once creates one case` (red at Step 2) |
| S15 (round 0) | interaction | Given open cases of both teams at Tidewater in EUR, when eligibility is asked for an amount that reaches the limit exactly and for one a cent above, then the desk is eligible, then ineligible with `OPEN_LIMIT_REACHED`. Closed cases and cases in USD do not count | test `the search counts the open cases of both teams` (red at Step 2) |
| S16 (round 0) | happy | Given Alder Quay (DE), 600,000 EUR, when eligibility is asked, then Saltmarsh 0.35, Ironwood 0.40, Quarry Lane 0.40, Tidewater 0.45, in this order | test `desks with the same fee are sorted by name` (red at Step 2) |
| S17 (round 0) | negative | Given Jessamine (JP), 10 in `JPY`, on a Saturday, when eligibility is asked, then 200 with `eligible: []` and all five desks by name, each with all its reasons in the order of the product | test `when no desk can take the trade, every reason is given` (red at Step 2) |
| S18 (round 0) | interaction | Given a case of Nora, when its client is renamed and the desk's fee tiers change, then her colleague Niels reads it with the new name and the stored fee, otherwise equal to the body of the 201 | test `a colleague reads the case with the current name and the kept fee` (red at Step 2) |
| S19 (round 0) | happy | Given an approver, when she creates cases of 500,000.00 and 500,000.01, then 201 with `APPROVED` and `PENDING`, `createdBy` is she, and the only event is `CREATED` | test `an approver creates cases under the same rule` (red at Step 2) |
| S20 (round 0) | interaction | Given the sequence `case_seq_seq` at 9999, when two cases are created, then they are `case-10000` and `case-10001`, and both can be read | test `case numbers go on after 9999` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests.** The wrong values of S9 are a table in `case-schemas.spec.ts`; one 400 per
  field goes over HTTP. S6 and S7 send real parallel HTTP requests and compare the stored
  sum and rows, not only the statuses. S13 changes the consent in an open transaction of the test, starts the
  creation, waits until `pg_blocking_pids` shows the creation blocked by it (and fails when that never happens),
  commits, and expects 422; it is also seen red once with the lock on the client taken out.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:api eligibility case-creation case-concurrency` and
  `pnpm --filter @otc/api run test:unit case-schemas`.
  Expected: 404 instead of the answers.

- [ ] **Step 3: Implement the trade check and eligibility.** Eligibility reads one sum per desk for the
  currency in one query and takes no locks. `lockForTrade` locks the desk `FOR UPDATE`, then the client
  `FOR SHARE`; `requirePossible` reads the sum of pending and approved cases without `exceptCaseId`. Both turn rows into
  `DeskRules` in one place. `POST /api/eligibility` answers 200, not Nest's 201.
  Command: `pnpm test:api eligibility`. Expected: pass.

- [ ] **Step 4: Implement creation and reading.** Order inside: validated body (`z.guid()` for the
  request id), replay (D6), ids (the client looked up with the caller's team, as in eligibility), then one transaction: `lockForTrade`, the replay once more, `requirePossible`,
  the counter and the rows. A violation of the
  unique request id (by the name of its constraint; any other is thrown on) is caught outside the transaction and
  answered as a replay. Transactions have a timeout
  of 10 seconds. The message of a refusal names the desk and says why in words.
  Command: `pnpm test:api case-creation case-concurrency` and `pnpm --filter @otc/api run test:unit case-schemas`.
  Expected: pass.

- [ ] **Step 5: Add the slots, run the full gate.** `pnpm check`. Expected: exit 0.

- [ ] **Step 6: Commit.**

  ```bash
  git add apps/api
  git commit -m "feat(api): add eligibility and the creation of cases"
  ```

## Verify

```bash
pnpm check
pnpm test:api eligibility case-creation
ok=0; for i in 1 2 3 4 5; do pnpm test:api case-concurrency || { ok=1; break; }; done; echo "last $ok"; test "$ok" -eq 0
```

Expected: exit 0, every test S1 to S20 passed; five runs of the concurrency tests in a row pass, `last 0`.

## Done when

- The answers equal the contract's shapes and order (S1, S3, S15–S20), and every refusal has its code and reasons
  (S2, S4, S9, S12).
- The limit and the single creation hold under parallel requests (S5–S8, S13, S14).
- Nothing tells one team about the other (S10, S11).
