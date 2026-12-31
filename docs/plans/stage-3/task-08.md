# Task 08 — Acceptance with data from before

**Goal:** Evidence that the whole works: the three reports as their writers told them, and handing over for every role, on new data and on
installations of stages 1 and 2, in the browser and over HTTP. What does not hold is fixed here.

**Estimate:** 0.8 h. **Branch:** `test/08-acceptance`.
**PR title:** `test: prove stage 3 for every role and on data of stages 1 and 2`.

**Touches:**

- Create: `e2e/tests/reports.spec.ts`
- Modify: `e2e/tests/journey.spec.ts`, `e2e/tests/roles.spec.ts`, `e2e/tests/upgrade.spec.ts`, `e2e/support/app.ts` (a server on migrated data of
  stage 2), `apps/api/test/migration.e2e-spec.ts`, `docs/acceptance.md`
- Modify: any file under `apps/**`, `packages/**`, `e2e/**`, `ANSWERS.md` or `spec/**` that a found defect needs, each with a test that
  failed before

**Interfaces:**

- Consumes: the whole application (01 to 07), `restoreStage2`, `ANSWERS.md` (04).
- Produces: `testOnStage2` in `e2e/support/app.ts`; the results that task 09 reports.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a file of 400 clients with semicolons that begins with the two lines of report 1, when Adam imports it on the screen, then all 400 are there; the same content with commas then shows "Nothing will change" and leaves equal clients | test `Adam imports the file from Zurich` in `reports.spec.ts` (new; may be green at once: break it for a moment) |
| S2 | happy | Given five cases of Müller & Söhne and one of Café Zoë Holding, both imported first, when Sami types "Muller" and "cafe zoe" on the page Cases, then he sees five and one | test `Sami finds his cases` in `reports.spec.ts` (new; may be green at once: break it for a moment) |
| S3 | negative | Given one case of 400,000 GBP of North and at most 2,550,000 GBP of South at Tidewater, when Nora asks for more than fits, but no more than 1,000,000, then she reads that both teams count and nothing about South; a smaller amount of at least 50,000 goes through, as `ANSWERS.md` says | test `Nora learns why Tidewater is full` in `reports.spec.ts` (new; may be green at once: break it for a moment) |
| S4 | happy | Given Nora's request of 2,000,000, when Nadia approves, Nora hands it to Niels, Noah approves, Niels settles a part, Nora finds it no longer under "Only my cases" and Niels does, and he saves that list, all on the screen at 1280 and 390 px, then every step says where the case stands, and the file has its status, reference and settled amount (it has no owner, D37) | test `a case changes hands from request to file` in `journey.spec.ts` (new; may be green at once: break it for a moment) |
| S5 | interaction | Given cases that were given away, received and passed through a middle owner, one chain each beside the cases that are there, in every open status, when Nora, Nadia, Niels or Noah opens them, then the offered actions are exactly those that the API answers with 200; the receiver in `ACTIONS` depends on the owner | test `the actions offered are those the API accepts`, extended (red at Step 2: the receiver is fixed) |
| S6 | interaction | Given a migrated installation of stage 2, when people open older cases in the browser, then each names its creator as the owner; a pending one with one approval (`case-0005` or `case-0020`, given to a trader), an approved and a partly settled one are handed over, one of them in South with only people of South to choose, and the first is then approved, the others settled to the end | `testOnStage2.describe('an installation of stage 2 goes on')` in `upgrade.spec.ts` (red at Step 2) |
| S7 | interaction | Given the same of stage 1, when a pending case (`case-0001`) is handed over and approved, then it works | test `a smaller case that waits needs one approval` in `upgrade.spec.ts`, extended (new; may be green at once: break it for a moment) |
| S8 | negative | Given Sami, when he asks for the team, a case or a handover of North over HTTP, then he gets only his team and 404, and the page shows nothing of North | exists: `each team sees only its own people`, `cases of the other team cannot be acted on`, `every page as user-sami`, `a case of the other team is not found` |
| S9 | interaction | Given an installation filled by the application of `1ff9d14`, when every answer for every person is compared before and after the update, then nothing differs but the two new fields | live: Step 4 → `0 differences` |
| S10 | happy | Given a fresh clone with only `DATABASE_URL`, when the commands of the README run, then they work and migrating again changes nothing | live: `pnpm check:clone` → `ok` on every line |
| S11 (round 0) | negative | Given a migrated installation of stage 2 and the pending `case-0002` that Nadia created before the update, when she hands it to Nora and then approves or rejects it, then she gets 403 `OWN_CASE` and the case stays as it was; Noah's approval gives 200 | test `nobody decides on an older case they have owned` in `migration.e2e-spec.ts` (new; break `ownersOf` for a moment) |
| S12 (round 0) | negative | Given the same installation and `case-0005`, which Nadia approved before the update, when Nora hands it to Nadia, then 422 `HAS_APPROVED` and nothing changes; handing it to Niels gives 200 and keeps Nadia's approval | test `an approval from before the update still bars its approver` in `migration.e2e-spec.ts` (new; break the check in `requireNewOwner` for a moment) |

## Steps

- [x] **Step 1: Write the failing tests** of S1 to S8. A test that is green at once is broken for a moment to see that it can fail.

- [x] **Step 2: Run them and see them fail.** `pnpm build && pnpm test:e2e tests/reports.spec.ts tests/journey.spec.ts tests/roles.spec.ts tests/upgrade.spec.ts`.
  Expected: they fail for what the tests still miss (`testOnStage2`, helpers) or for a defect, which Step 3 fixes.

- [x] **Step 3: Complete the support and fix what does not hold.** Each defect gets a test in the layer where it belongs.
  Command: that of Step 2. Expected: all pass.

- [x] **Step 4: Update an installation from outside.** Start the application of `1ff9d14` from a scratch clone on a scratch database with
  `fixtures/stage-2.sql`, save the answers of every reading route for all nine people, stop it, follow "Update an installation" of the README with this branch, and
  compare. Then hand over, approve, settle and export over HTTP as each role. Expected: `0 differences` beside `owner` and `previousOwners`,
  each new answer as in `spec/api.md`. Drop the database, remove the clone.

- [x] **Step 5: Check the answers.** Do what `ANSWERS.md` tells Adam, Sami and Nora on the running application, word for word. Expected: every quoted
  text is there. Correct the answer or the application where not.

- [ ] **Step 6: Run the verify skill** (`core:verify`) for the whole stage: a Scenario, Layer, Outcome table from real output.

- [ ] **Step 7: Bring `docs/acceptance.md` up to date**, commit, then the UX review of the whole walk of S4 through `core:pr`; fix blockers and majors.

  ```bash
  git add e2e apps packages spec docs/acceptance.md ANSWERS.md
  git commit -m "test: prove stage 3 for every role and on data of stages 1 and 2"
  ```

## Verify

```bash
pnpm check
pnpm check:acceptance & pnpm check:contract & wait
pnpm check:clone
```

Expected: all green; proves S1 to S8, S10 to S12. Step 4 proves S9.

## Done when

- The three writers get what `ANSWERS.md` promises (S1 to S3).
- A case changes hands from the request to the file, for every role, and nobody is offered what the API refuses (S4, S5, S8).
- Installations of both earlier stages go on without a loss (S6, S7, S9, S11, S12), and a fresh clone works (S10).
