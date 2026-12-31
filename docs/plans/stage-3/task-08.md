# Task 08 — Acceptance with data from before

**Goal:** Evidence that the whole works: the three reports as their writers told them, and handing over for every role, on new data and on
installations of stages 1 and 2, in the browser and over HTTP. What does not hold is fixed here.

**Estimate:** 0.8 h. **Branch:** `test/08-acceptance`.
**PR title:** `test: prove stage 3 for every role and on data of stages 1 and 2`.

**Touches:**

- Create: `e2e/tests/reports.spec.ts`
- Modify: `e2e/tests/journey.spec.ts`, `e2e/tests/roles.spec.ts`, `e2e/tests/upgrade.spec.ts`, `e2e/support/app.ts` (a server on migrated data of
  stage 2), `docs/acceptance.md`
- Modify: any file under `apps/**`, `packages/**`, `e2e/**`, `ANSWERS.md` or `spec/**` that a found defect needs, each with a test that
  failed before

**Interfaces:**

- Consumes: the whole application (01 to 07), `restoreStage2`, `ANSWERS.md` (04).
- Produces: `testOnStage2` in `e2e/support/app.ts`; the results that task 09 reports.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a file of 400 clients with semicolons that begins with the two lines of report 1, when Adam imports it on the screen, then all 400 are there; the same content with commas then changes nothing | test `Adam imports the file from Zurich` in `reports.spec.ts` (red at Step 2) |
| S2 | happy | Given five cases of Müller & Söhne and one of Café Zoë Holding, when Sami types "Muller" and "cafe zoe", then he sees five and one | test `Sami finds his cases` in `reports.spec.ts` (red at Step 2) |
| S3 | negative | Given one case of 400,000 GBP of North and enough of South at Tidewater, when Nora asks for more than fits, then she reads that both teams count and nothing about South; a smaller amount that fits goes through, as `ANSWERS.md` says | test `Nora learns why Tidewater is full` in `reports.spec.ts` (red at Step 2) |
| S4 | happy | Given Nora's request of 2,000,000, when Nadia approves, Nora hands it to Niels, Noah approves, Niels settles a part, Nora finds it no longer under "Only my cases" and Niels does, and he saves that list, all on the screen at 1280 and 390 px, then every step says where the case stands and the file has it | test `a case changes hands from request to file` in `journey.spec.ts` (red at Step 2) |
| S5 | interaction | Given Nora, Niels, Nadia, Noah and Adam, and cases created, owned, given away, received and approved by each, in every open status, when opened, then the offered actions are exactly those that the API answers with 200 | tests `everybody sees what the product gives them` and `the actions offered are those the API accepts`, extended (red at Step 2) |
| S6 | interaction | Given a migrated installation of stage 2, when the people of both teams open their older cases, then each names its creator as the owner; a pending one with one approval, an approved and a partly settled one are handed over, and the first is then approved, the others settled to the end | test `an installation of stage 2 goes on` in `upgrade.spec.ts` (red at Step 2) |
| S7 | interaction | Given the same of stage 1, when a pending case is handed over and approved, then it works | test `an installation of stage 1 goes on`, extended (red at Step 2) |
| S8 | negative | Given Sami, when he asks for the team, a case or a handover of North over HTTP, then he gets only his team and 404, and the page shows nothing of North | test `everybody sees what the product gives them`, extended (red at Step 2) |
| S9 | interaction | Given an installation filled by the application of `1ff9d14`, when every answer for every person is compared before and after the update, then nothing differs but the two new fields | live: Step 4 → `0 differences` |
| S10 | happy | Given a fresh clone with only `DATABASE_URL`, when the commands of the README run, then they work and migrating again changes nothing | live: `pnpm check:clone` → `ok` on every line |

## Steps

- [ ] **Step 1: Write the failing tests** of S1 to S8. A test that is green at once is broken for a moment to see that it can fail.

- [ ] **Step 2: Run them and see them fail.** `pnpm build && pnpm test:e2e tests/reports.spec.ts tests/journey.spec.ts tests/roles.spec.ts tests/upgrade.spec.ts`.
  Expected: they fail for what the tests still miss (`testOnStage2`, helpers) or for a defect, which Step 3 fixes.

- [ ] **Step 3: Complete the support and fix what does not hold.** Each defect gets a test in the layer where it belongs.
  Command: that of Step 2. Expected: all pass.

- [ ] **Step 4: Update an installation from outside.** Start the application of `1ff9d14` from a scratch clone on a scratch database with
  `fixtures/stage-2.sql`, save the answers of every reading route for all nine people, stop it, follow "Update an installation" of the README with this branch, and
  compare. Then hand over, approve, settle and export over HTTP as each role. Expected: `0 differences` beside `owner` and `previousOwners`,
  each new answer as in `spec/api.md`. Drop the database, remove the clone.

- [ ] **Step 5: Check the answers.** Do what `ANSWERS.md` tells Adam, Sami and Nora on the running application, word for word. Expected: every quoted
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

Expected: all green; proves S1 to S8 and S10. Step 4 proves S9.

## Done when

- The three writers get what `ANSWERS.md` promises (S1 to S3).
- A case changes hands from the request to the file, for every role, and nobody is offered what the API refuses (S4, S5, S8).
- Installations of both earlier stages go on without a loss (S6, S7, S9), and a fresh clone works (S10).
