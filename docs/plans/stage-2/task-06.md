# Task 06 — Acceptance with data of stage 1

**Goal:** Evidence that the whole works: for every role, on new data and on an installation that stage 1 has used, in the browser
and over HTTP. What does not hold is fixed here.

**Estimate:** 1.0 h. **Branch:** `test/06-acceptance`.
**PR title:** `test: prove stage 2 for every role and on data of stage 1`.

**Touches:**

- Modify: `e2e/tests/journey.spec.ts`, `e2e/tests/roles.spec.ts`, `scripts/fresh-clone.sh`, `spec/product.md` ("Screens"),
  `docs/acceptance.md`
- Create: `e2e/tests/upgrade.spec.ts`
- Modify: `e2e/support/app.ts` (a server on a migrated database of stage 1)
- Modify: any file under `apps/**`, `packages/**` or `e2e/**` that a found defect needs, each with a test that failed before

**Interfaces:**

- Consumes: the whole application (01 to 05), `restoreStage1`, `createEmptyDatabase` (01).
- Produces: the results that task 07 reports.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given an empty list, when Nora requests 2,000,000, Nadia and Noah approve, Nora settles 500,000, Niels the rest, and Nora saves the list, all on the screen at 1280 and 390 px, then every step says where the case stands, and the file has the last reference and the settled amount | test `a large trade from request to file` (red at Step 2) |
| S2 | interaction | Given Nora, Nadia and Adam, own and a colleague's case, in each state: pending without and with one of two approvals (her own and another's), approved, partly settled, finished, when the case is opened, then the actions offered are exactly those the API answers with 200 | test `everybody sees what the product gives them`, extended (red at Step 2) |
| S3 | interaction | Given the migrated data of stage 1 on the screen, when Nora opens the settled, approved and waiting cases of 2,000,000, then one settlement with its reference, person and time; one approval and nothing missing; two approvals to go. The approved one is settled in parts, and Nadia and Noah approve the waiting one | test `an installation of stage 1 goes on` (red at Step 2) |
| S4 | interaction | Given the same data, when Sami, Sofia and Adam sign in with the passwords they had, then South sees nothing of North, and Adam sees both teams and the client he had imported, and is offered no action | same test as S3 (red at Step 2) |
| S5 | interaction | Given an installation made by the real `6004f8c` and used by each role, when the README's update is followed, then every case, client and person is as before over HTTP, plus the new fields, and all nine people can work | live: Step 4 → no difference in the compared answers |
| S6 | negative | Given that installation migrated, when `pnpm db:migrate` runs again and `pnpm start` twice, then a dump of the data stays the same | live: Step 4 → equal checksums |
| S7 | happy | Given a fresh clone, when `pnpm install`, `pnpm db:reset`, `pnpm start` run as before, and then `pnpm db:migrate`, then all work, and the last one says `Already up to date` and leaves the rows as they were, read with `psql` | live: `pnpm check:clone` → `migrating again: ok`, `fresh clone: ok` |
| S8 | negative | Given four scratch breaks, one at a time and reverted (the same approver counts twice, the page offers "Approve" after one's own approval, the limit ignores settlements, the export lacks its last column), when the suites run, then each is found | live: Step 3 → a failing test named for each |
| S9 | interaction | Given the tests of stage 1, when compared with `6004f8c`, then every changed or removed expectation follows from a sentence of `docs/brief-2.md` | live: Step 5 → a list in the PR |
| S10 | happy | Given `spec/product.md`, when its section "Screens" is read, then it says that people see at a glance who has approved, what is missing, how much is settled and how much is left, and its row in the matrix names the tests of tasks 04 and 05 that prove it | live: `pnpm check:acceptance` → `ok`, and an error without the row |

## Steps

- [ ] **Step 1: Write the tests** of S1 to S4 and the check of S7 in `fresh-clone.sh`, without `pg_dump`, which CI has only in version 16. Add the sentence
  of S10 with its row, which names `the list shows approvals and settlements at a glance`, `a large case is approved by two people on the
  screen` and `a case is settled in parts on the screen`.

- [ ] **Step 2: Run them.** `pnpm build && pnpm test:e2e tests/journey.spec.ts tests/roles.spec.ts tests/upgrade.spec.ts`. They are written after
  the code, so see each fail once by a scratch break of what it proves. Expected: red with the break, green without.

- [ ] **Step 3: Break the application** as S8 says, in a scratch copy. Expected: a test fails for each.

- [ ] **Step 4: Update a real installation.** Clone `6004f8c` outside the workspace, `pnpm db:reset`, start it with `TEST_CLOCK=1`, and use it as each role
  over HTTP and once on the screen. Save the answers of `GET /api/cases`, each case, the export, clients and desks for all nine people. Stop it, follow
  "Update an installation" of the README with this branch, and compare: old fields equal, new fields right. Then walk the screens as trader, approver and
  administrator of both teams, approve and settle old cases, and do S6. Expected: S5 and S6.

- [ ] **Step 5: Compare the tests** of stage 1 with now (`git diff 6004f8c -- '*.spec.ts' '*.test.ts*' '*.e2e-spec.ts'`) as S9 says.

- [ ] **Step 6: Review the whole.** `/core:ux-review` of the walk of S1 and of an old case, and `core:security-reviewer` on the difference to `6004f8c`: roles,
  teams, races on approvals and settlements, what the log holds. Fix what is major or above, each with a test.

- [ ] **Step 7: Commit, then prove the clone.**

  ```bash
  git add e2e scripts spec docs/acceptance.md apps packages
  git commit -m "test: prove stage 2 for every role and on data of stage 1"
  pnpm check:clone
  ```

  Expected: `fresh clone: ok`.

## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
pnpm check:clone
```

Expected: all green; proves S1 to S4, S7 and S10. Steps 3 to 5 prove S5, S6, S8 and S9.

## Done when

- Every role has worked with new and with old data, on the screen and over HTTP (S1 to S5).
- Updating and starting again lose and change nothing (S5 to S7), and what worked before still works (S9); the product says what the screens show (S10).
- The tests find the mistakes they are for (S8).
