# Task 05 — Handing over in the API

**Goal:** A case can be handed over, its owner has the rights that came from creating it, and nobody decides on a case they own or have
owned. The list and the file can be narrowed to one's own cases. `spec/` describes it all.

**Estimate:** 1.0 h. **Branch:** `feat/05-handover-api`.
**PR title:** `feat(api): hand a case over to another person of the team`.

**Touches:**

- Create: `apps/api/src/team/team.controller.ts`, `apps/api/src/team/team.service.ts`, `apps/api/src/team/team.module.ts`,
  `apps/api/test/team.e2e-spec.ts`, `apps/api/test/handover.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts`, `apps/api/src/http/api-error.ts`, `apps/api/src/domain/case-life.ts`,
  `apps/api/src/domain/case-life.spec.ts`, `apps/api/src/cases/case-store.ts`,
  `apps/api/src/cases/case-schemas.ts`, `apps/api/src/cases/case-schemas.spec.ts`, `apps/api/src/cases/case-actions.controller.ts`,
  `apps/api/src/cases/case-actions.service.ts`, `apps/api/src/cases/case-list-query.ts`, `apps/api/src/cases/case-list-query.spec.ts`,
  `apps/api/src/cases/case-list.service.ts`
- Modify: `apps/api/test/case-actions.e2e-spec.ts`, `apps/api/test/case-list.e2e-spec.ts`, `apps/api/test/case-export.e2e-spec.ts`,
  `apps/api/test/case-races.e2e-spec.ts`, `apps/api/test/case-creation.e2e-spec.ts`, `apps/api/test/order-of-checks.e2e-spec.ts`,
  `apps/api/test/migration.e2e-spec.ts`
- Modify: `packages/contract/index.d.ts`, `apps/web/src/lib/shapes.ts`, `apps/web/src/lib/case-progress.ts`,
  `apps/web/src/lib/case-progress.test.ts`
- Modify, only to give the cases made by hand `owner` and `previousOwners` (and S19): `apps/web/src/frame.test.tsx`,
  `apps/web/src/pages/approvals.test.tsx`, `apps/web/src/pages/case/allowed-actions.test.ts`, `apps/web/src/pages/case/case.test.tsx`,
  `apps/web/src/pages/cases/cases.test.tsx`, `apps/web/src/pages/new-request/new-request.test.tsx`, `e2e/tests/cases.spec.ts`,
  `e2e/tests/approvals.spec.ts`
- Modify: `spec/product.md`, `spec/api.md`, `docs/acceptance.md`, `scripts/contract-check.ts`, `DECISIONS.md` (D34 to D37; D15 and D23 name handovers among the acts that meet; D20 says that the contract may grow where the page would else say
  something untrue, with a link to D35), `docs/architecture.md`

**Interfaces:**

- Consumes: `StoredCase.owner`, `StoredCaseEvent.to`, `CaseChange.to`, `restoreStage2` (01); `caseFilter`, `matchingCases` (03).
- Produces: `Case.owner`, `Case.previousOwners`, `TeamMember`, `HandoverRequest`, `ALREADY_OWNER`, `HAS_APPROVED`, `teamShape`, `hasOwned`,
  `isOwner`; the two routes and `mine`.

The case in the JSON, after a handover from Nora to Niels:

```json
{ "createdBy": { "id": "user-nora", "name": "Nora Lind" },
  "owner": { "id": "user-niels", "name": "Niels Aro" },
  "previousOwners": [{ "id": "user-nora", "name": "Nora Lind" }],
  "events": [{ "type": "HANDED_OVER", "at": "2027-03-10T09:00:00.000Z",
               "by": { "id": "user-nora", "name": "Nora Lind" }, "note": "On holiday until Monday" }] }
```

## Scenarios

New tests are in `handover.e2e-spec.ts` unless another file is named; all are red at Step 2 unless noted.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora's pending, approved or partly settled case, when she hands it to Niels with a note, then 200 with the owner, `previousOwners`, the status as it was, and a last event `HANDED_OVER` by her with the note; without a note, or with `null`, the note is `null` | test `the owner hands a case over` |
| S2 | happy | Given a case of Nora, when Nadia hands it to Niels, or takes it herself, then 200; Nora on holiday has to do nothing | test `an approver hands over any case of the team` |
| S3 | negative | Given Nora's case, when Niels hands it over, then 403 `FORBIDDEN`; after she gave it away, Nora herself gets 403 too, and Adam always | test `a trader hands over only what they own` |
| S4 | negative | Given a receiver who is unknown, of South, or Adam, when sent, then 404 `NOT_FOUND`, the same answer for each, and nothing is stored | test `only people of the team receive a case` |
| S5 | negative | Given the present owner as the receiver, then 409 `ALREADY_OWNER`; given someone who has approved the pending, approved or partly settled case, then 422 `HAS_APPROVED` | test `who cannot become the owner` |
| S6 | negative | Given a settled, rejected or cancelled case, then 409 `INVALID_STATE`, also when the receiver is the owner or has approved | test `a finished case stays where it is` |
| S7 | interaction | Given Nora's case handed to Niels, when Niels cancels, then 200; when Nora does, then 403, with a message that names Niels; every trader of the team can still settle it | test `the new owner may what the creator may` |
| S8 | negative | Given a case created by Nadia and handed to Nora, or one that went Nora, Nadia, Niels, when Nadia approves or rejects, then 403 `OWN_CASE` for ever; Noah may. Given a case that Nadia owns now, the same | test `nobody decides on a case they have ever owned` |
| S9 | interaction | Given an approver who gave away a case that they created, when they cancel it, then 200, because of the role | test `the new owner may what the creator may` |
| S10 | interaction | Given a handover that meets an approval by the receiver, an approval by another, a settlement, a cancellation or another handover, when both hold the case, then one counts and the other answers 409 `INVALID_STATE`; never has the owner approved. Sent in order with the handover first, three losers would else get 403: the receiver's approval, the former owner's cancellation, and the former owner's second handover. They get 409 too | tests `a handover and an approval that meet do not both succeed` and `two handovers that meet leave one owner` in `case-races.e2e-spec.ts` |
| S11 | negative | Given a body without `userId`, with a number, `U+0000`, a note of 0 or 501 characters, only spaces or a number, then 400; 500 emoji are accepted. Checks run in the order of D36 | tests `a handover is checked before it is looked up`, `the first failed check answers`, extended |
| S12 | happy | Given Nora and Nadia, when they read `GET /api/team`, then the four people of North by name with their roles and nothing else about them (no address); Adam 403, nobody 401 | test `the team is listed by name` in `team.e2e-spec.ts` |
| S13 | happy | Given owned, given and received cases, when the list or the file is asked with `mine=true`, then it has exactly those owned now, with the right total, together with status, desk and `q`; `mine=` and `mine=false` narrow nothing, `mine=yes` and a repeated one are 400; Adam gets none | tests `the list can be narrowed to the own cases`, `the file has the own cases` |
| S14 | interaction | Given a handed-over case, when Nora sends its `requestId` again, then 200 with the case and its present owner, and nothing is created | test `a repeated request finds a case that was handed over` in `case-creation.e2e-spec.ts` |
| S15 | interaction | Given cases of stages 1 and 2 after the migration, when read, then `owner` is `createdBy` and `previousOwners` is empty, and each open one can be handed over once | tests `cases of stage 1 are read as before`, `cases of stage 2 are read as before`, extended; `an older case is handed over` in `migration.e2e-spec.ts` |
| S16 | interaction | Given a handover after settlements and approvals, when the list and the case are read, then `approvals` and `settlements` are unchanged, both show the same owners, and the file has the note of the handover as the last one | tests `the owner hands a case over`, `the last event is the one that happened last`, extended |
| S17 | negative | Given notes with `=1+1`, `<script>` and line breaks, when exported or read, then they are text | test `what people typed stays text in a spreadsheet`, extended |
| S18 | happy | Given only `spec/api.md`, when the contract check runs, then both routes, both codes, the fields and `mine` are as described, for every role | live: `pnpm check:contract` → `contract: ok` |
| S19 | interaction | Given a pending case that an approver has owned or owns, when the page counts what waits for them, then the number in the navigation leaves it out | test `the number leaves out what one has owned` in `frame.test.tsx` and `case-progress.test.ts` |
| S20 (round 0) | negative | Given an open case of North, when Sofia or Sami of South hands it to somebody of North, of South or to themselves, then 404 with the same body as for `case-9999`, nothing changes, and the log names who asked | tests `cases of the other team cannot be acted on` and `a refused look at the other team is logged`, extended, in `case-actions.e2e-spec.ts` |
| S21 (round 0) | interaction | Given a handover to Nadia stored first, when her rejection, sent before she could see it, meets it, then 409 `INVALID_STATE` and not 403; with the rejection first, the handover gets 409 and the owner stays | test `a handover and a rejection that meet do not both succeed` in `case-races.e2e-spec.ts` |
| S22 (round 0) | interaction | Given Nora's case handed to Niels and back, when read alone and in the list, then the owner is Nora and `previousOwners` is Nora, Niels in both; Nora can cancel it or hand it over again, Niels gets 403, `mine=true` lists it for Nora only | test `a case can come back to a former owner` |
| S23 (round 0) | interaction | Given a case of 2,000,000 that Nadia approved, when Nora hands it to Niels and Noah approves, then it is `APPROVED` with both approvals; handed to Noah instead, it stays `PENDING` with Nadia's approval, and Noah gets 403 `OWN_CASE` | test `an approval from before a handover still counts` |
| S24 (round 0) | interaction | Given a pending case whose desk is past its cutoff and full, and whose client's consent has expired, when handed over, then 200; the approval that follows is still refused with 422 | test `a handover does not check the trade` |
| S25 (round 0) | negative | Given Sofia, when she reads `GET /api/team`, then the four people of South only; given a trader whose `teamId` is `null`, then 500 `INTERNAL_ERROR` and no names, for the team and for a handover; a receiver without a team is 404 | tests `each team sees only its own people` and `a person without a team sees no team` in `team.e2e-spec.ts`; `only people of the team receive a case` |
| S26 (round 0) | negative | Given a handover with a note, and one refused for an unknown `userId` with a line break, when the log is read, then it has the ids of giver, receiver and case for the first, never the note, and no line that the sender could forge | test `what people typed never reaches the log`, extended, in `case-actions.e2e-spec.ts` |

## Steps

- [x] **Step 1: Write the failing tests** of the table. In S10 the acts meet with `meet`, not by luck.

- [x] **Step 2: Run them and see them fail.** `pnpm test:api` and `pnpm test:unit`. Expected: only the new and extended tests fail.

- [x] **Step 3: Write the contract**: the types in `packages/contract`, `shapes.ts`, both codes in `api-error.ts`. `hasOwned` and `isOwner` in
  `case-progress.ts`; `waitsFor` asks `hasOwned` instead of the creator. The rest of the page changes in 06 and 07: until then it must only
  keep working, and the tests that make a case by hand get the two fields; where one overrides only `createdBy`, it overrides
  `owner` too, because `waitsFor` goes by ownership.

- [x] **Step 4: Hand over.** The route in `case-actions.controller.ts`; the act goes the way of the others through `actLocked`, with the case
  locked. Whose case it is (403) is judged on the case as the request first read it (`seen`), then what was missed is refused with 409 (D15), and
  only then the locked case decides about the state, `ALREADY_OWNER` and `HAS_APPROVED`. That is safe: only approvals may be missed (D23), and
  they change no owner. `owners` of a stored case are the creator and the receivers of its events. `OWN_CASE` asks for
  any of them, cancelling for the last. The receiver is read by id, team and role in the transaction. The messages name people and say what
  to do; that of `OWN_CASE` is true for present and past owners. The log says who handed what to whom, by id.

- [x] **Step 5: List.** `GET /api/team` in a module of its own, limited to the team as D16 asks. `mine` in `caseFilter`, applied by `matchingCases`, so
  the total, the page and the file agree. The list also loads the events `HANDED_OVER`.

- [x] **Step 6: Run them and see them pass.** `pnpm test:api && pnpm test:unit`. Expected: all pass. Then break three guards for a moment, one at a
  time (`OWN_CASE` for past owners, `HAS_APPROVED`, the team of the receiver): each time a test has to fail.

- [x] **Step 7: Bring `spec/` up to date.** `product.md`: the owner in "People" and "The life of a case", the filter in "Screens", all rules of the
  brief as sentences; "created" stays only where creation is meant. `api.md`: the routes, the codes (also `OWN_CASE`, `FORBIDDEN`, `NOT_FOUND`), `mine`, `note` (1 to 500 characters, not only spaces), the example
  with `owner` and `previousOwners` (a new case of Nora: owner Nora, `[]`, because the check compares it with the first case of a new database), the event. `contract-check.ts` reads the
  examples by their place, so new shapes stand after `Case`; its helper `action` takes the event for the new status, which a handover does not have. Then the rows of `docs/acceptance.md`, `contract-check.ts` (it writes the rules down once more by itself), the decisions, and in
  `architecture.md` ownership beside approvals and settlements.
  Command: `pnpm check:acceptance & pnpm check:contract & wait`. Expected: both `ok`.

- [x] **Step 8: Commit.** The PR asks for the security review.

  ```bash
  git add apps packages e2e scripts spec docs/acceptance.md docs/architecture.md DECISIONS.md
  git commit -m "feat(api): hand a case over to another person of the team"
  ```

## Verify

```bash
flock /tmp/otc-check.lock pnpm check
pnpm check:acceptance & pnpm check:contract & wait
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S26.

## Done when

- Owners and approvers hand open cases over inside the team, and every refusal has the code of the brief (S1 to S6, S11, S12, S20, S24 to S26).
- Rights follow the owner, and nobody ever decides on a case they owned, at the same moment neither (S7 to S10, S21 to S23).
- The list and the file narrow to the own cases (S13), and older cases, repeated requests, approvals and settlements work as before (S14 to S17).
- `spec/` describes it, and a program that knows only the contract agrees (S18); the page already counts by ownership (S19).
