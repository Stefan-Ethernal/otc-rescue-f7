# Task 14 — Acceptance

**Goal:** Evidence that the whole product works, not only its parts: every sentence of the two spec files is
matched to a proof, every role is walked through the finished application, and the three commands work in a fresh
clone. What does not hold is fixed here.

**Estimate:** 0.6 h. **Branch:** `test/14-acceptance`.
**PR title:** `test: prove the release for every role in a fresh clone`.

**Touches:**

- Create: `docs/acceptance.md` (the matrix), `scripts/contract-check.mjs`, `scripts/fresh-clone.sh`,
  `e2e/tests/roles.spec.ts`, `e2e/tests/journey.spec.ts`
- Modify: `package.json` (scripts `check:contract` and `check:clone`), `apps/api/vitest.config.ts` and
  `apps/web/vite.config.ts` (coverage thresholds), `.github/workflows/ci.yml` (the `static` job collects coverage;
  the `api` job runs `check:contract`)
- Modify: any file under `apps/**`, `e2e/**` or `packages/**` that a found defect needs, each with a test that
  failed before

**Interfaces:**

- Consumes: the whole application (01–13).
- Produces: `docs/acceptance.md` and the two scripts, which task 15 cites.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a fresh clone, an empty database and only `DATABASE_URL`, when `pnpm install`, `pnpm db:reset`, `pnpm start` run, then the page and the API answer on port 3000 within two minutes | live: `pnpm check:clone` → `fresh clone: ok` with the seconds |
| S2 | happy | Given a running server and a client that knows only `spec/api.md`, when every route is called, then status, fields, types and formats match, with no field missing or added | live: `pnpm check:contract` → `contract: ok` |
| S3 | negative | Given every error code of the contract, when provoked over HTTP, then its status and shape | live: `pnpm check:contract` → each code listed once with its status |
| S4 | happy | Given a trade above the limit of approval, when Nora requests it, Nadia approves it and Niels settles it on the screen, and Nora saves the list, then the file has the case with the reference | test `a rescued trade from request to file` (red at Step 2) |
| S5 | interaction | Given all nine people, when each signs in and opens every address, then each sees their own pages, clients and cases, and nothing of the other team | test `everybody sees what the product gives them` (red at Step 2) |
| S6 | negative | Given a scratch change that drops one field of a case, when `check:contract` runs, then it fails and names the field (the change is reverted) | live: `pnpm check:contract; echo $?` → not 0 |
| S7 | interaction | Given a start with a database that has cases, when `pnpm start` runs again, then the cases are still there | live: `pnpm check:clone` → `restart keeps data: ok` |

## Steps

- [ ] **Step 1: Write the matrix.** Go through `spec/product.md` and `spec/api.md` sentence by sentence. For each
  requirement one row in `docs/acceptance.md`: the requirement in short, the test or command that proves it, the
  result. A row without a proof gets a test in this task.
  Command: `grep -c '| missing |' docs/acceptance.md`. Expected: a number that later becomes 0.

- [ ] **Step 2: Write the two journeys.** `journey.spec.ts` and `roles.spec.ts`, against the application as built.
  Check that they can fail: break one expectation, see it fail, restore it.
  Command: `pnpm build && pnpm test:e2e journey roles`. Expected: fails with the broken expectation, passes without.

- [ ] **Step 3: Write the contract check.** `contract-check.mjs` uses only `fetch` and what `spec/api.md` says, no code
  of the project. It creates a database of its own, starts the built server with `TEST_CLOCK=1` on a free port and
  compares every answer with the shapes strictly. Run S6 with a scratch change.
  Command: `pnpm check:contract`. Expected: `contract: ok`, every route and every code listed.

- [ ] **Step 4: Write the fresh-clone check.** `fresh-clone.sh` clones the current commit into a `mktemp -d` directory,
  creates an empty database, runs the three commands with an environment of only `PATH`, `HOME` and `DATABASE_URL`,
  measures the time to the first answer, checks the seed over the API, restarts, and cleans up. It stops with a clear
  message when port 3000 is taken.
  Command: `pnpm check:clone`. Expected: `fresh clone: ok`, under 120 seconds, `restart keeps data: ok`.

- [ ] **Step 5: Set the coverage thresholds.** Measure unit coverage of both applications, set each threshold to the
  value rounded down, and let the `static` job in CI collect it.
  Command: `pnpm test:unit --coverage`. Expected: pass at the thresholds.

- [ ] **Step 6: Walk through as a person.** With the application of the index's Workflow section: as Nora, Nadia and Adam,
  at both widths, without the tests' help; also once with the real clock. Write down everything that is unclear,
  slow or ugly, fix it here with a test, and update the matrix.
  Command: `grep -c '| missing |' docs/acceptance.md; pnpm check`. Expected: `0` and exit 0.

- [ ] **Step 7: Review the whole.** Run `core:security-reviewer` on the whole of `apps/` and `core:ux-review` over the
  flow of the journey; fix blockers and majors.
  Command: `pnpm check && pnpm check:contract && pnpm check:clone`. Expected: exit 0.

- [ ] **Step 8: Commit.**

  ```bash
  git add -A
  git commit -m "test: prove the release for every role in a fresh clone"
  ```

## Verify

```bash
pnpm check
pnpm check:contract
pnpm check:clone
pnpm test:e2e journey roles --reporter=list
grep -c '| missing |' docs/acceptance.md; test $? -eq 1
```

Expected: exit 0 each; `contract: ok` (S2, S3); `fresh clone: ok` and `restart keeps data: ok` (S1, S7); the two
journeys passed (S4, S5); no missing row. S6 is proven at Step 3.

## Done when

- Every requirement of the spec has a proof that ran (matrix), for every role (S4, S5).
- A program that knows only the contract finds no difference, and the check can fail (S2, S3, S6).
- The three commands work in a fresh clone, twice (S1, S7).
