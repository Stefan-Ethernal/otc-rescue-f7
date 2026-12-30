# Task 14 — Acceptance

**Goal:** Evidence that the whole product works, not only its parts: every sentence of the two spec files is
matched to a proof, every role is walked through the finished application, and the three commands work in a fresh
clone. What does not hold is fixed here.

**Estimate:** 0.6 h. **Branch:** `test/14-acceptance`.
**PR title:** `test: prove the release for every role in a fresh clone`.

**Touches:**

- Create: `docs/acceptance.md` (the matrix), `scripts/contract-check.mjs`, `scripts/fresh-clone.sh`,
  `scripts/acceptance-check.mjs`,
  `e2e/tests/roles.spec.ts`, `e2e/tests/journey.spec.ts`
- Modify: `package.json` (scripts `check:contract`, `check:clone`, `check:acceptance`; `check` collects coverage), `apps/api/vitest.config.ts` and
  `apps/web/vite.config.ts` (coverage thresholds), `.github/workflows/ci.yml` (the `static` job collects coverage;
  the `api` job runs `check:contract`, `check:clone` and `check:acceptance`)
- Modify: any file under `apps/**`, `e2e/**` or `packages/**` that a found defect needs, each with a test that
  failed before

**Interfaces:**

- Consumes: the whole application (01–13).
- Produces: `docs/acceptance.md` and the three scripts, which task 15 cites.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a fresh clone, an empty database and only `DATABASE_URL`, when `pnpm install`, `pnpm db:reset`, `pnpm start` run, then the page and the API answer on port 3000 within two minutes | live: `pnpm check:clone` → `fresh clone: ok` with the seconds |
| S2 | happy | Given a running server and a client that knows only `spec/api.md`, when every route is called as trader, approver, administrator and nobody, then status (201 and 200 of a repeated request too), fields, types, formats and the header of the export match, with no field missing or added | live: `pnpm check:contract` → `contract: ok` |
| S3 | negative | Given every error code of the contract and a request that breaks several checks at once, when sent, then status, shape and order are right; a code that was not provoked fails the check | live: `pnpm check:contract` → each code listed once with its status |
| S4 | happy | Given a trade above the limit of approval, when Nora requests it, Nadia approves it and Niels settles it on the screen, and Nora saves the list, then the file has the case with the reference | test `a rescued trade from request to file` (red at Step 2) |
| S5 | interaction | Given all nine people, when each signs in and opens every address, then each sees their own pages, clients and cases, and nothing of the other team; for cases of every status, own and a colleague's, the actions offered on the screen are exactly those the API answers with 200, each tried on a case of its own | test `everybody sees what the product gives them` (red at Step 2) |
| S6 | negative | Given five scratch changes, one at a time and reverted (a field dropped, a field added, approving answers 201, money without decimals, a role let in), when `check:contract` runs, then it fails each time and names the place | live: `pnpm check:contract; echo $?` → not 0, five times |
| S7 | interaction | Given a clone in which Adam imported `client-99`, when `pnpm start` runs again, then there are 13 clients; when `pnpm db:reset` runs again, then the 12 of the seed | live: `pnpm check:clone` → `restart keeps data: ok`, `second reset: ok` |
| S8 | negative | Given the application broken in scratch (the team left out of a query; an approver may decide their own case), one at a time and reverted, when `roles.spec.ts` runs, then it fails | live: `pnpm build && pnpm test:e2e roles; echo $?` → not 0, twice |
| S9 | negative | Given a matrix that is empty, lacks a bullet or a sentence in a paragraph of the spec, cites a test that does not exist or has a result other than `passed`, when checked, then it fails and names the row | live: `pnpm check:acceptance; echo $?` → not 0 for each |
| S10 (round 0) | interaction | Given Adam imports a new client for South on the screen, when Sami requests a trade for it and Sofia opens the case, then both see the new name, and Nora sees neither client nor case | test `an imported client can be traded` in `journey.spec.ts` (red at Step 2) |
| S11 (round 0) | interaction | Given a 390 px screen, when the journey of S4 runs, then every step can be done | test `a rescued trade from request to file`, once per width (red at Step 2) |
| S12 (round 0) | negative | Given uncommitted changes, port 3000 taken, or a failure midway, when `check:clone` runs, then it exits non-zero with the reason and leaves no server, database or directory of its own | live: `pnpm check:clone; echo $?` (Step 4), three times |
| S13 (round 0) | negative | Given the clone's server without `TEST_CLOCK`, when `X-As-Of: nonsense` is sent, then the answer is as without the header | live: `pnpm check:clone` → `test clock off: ok` (Step 4) |
| S14 (round 0) | negative | Given a source file without any test, when coverage is collected, then it counts as uncovered; below a threshold the command fails | live: `pnpm test:unit --coverage; echo $?` (Step 5), threshold raised in scratch |

## Steps

- [ ] **Step 1: Write the matrix.** Go through `spec/product.md` and `spec/api.md` sentence by sentence. For each
  requirement one row in `docs/acceptance.md`: a quoted fragment of the spec, the exact title of the test or the
  command that proves it, the result. A row without a proof gets a test in this task. `acceptance-check.mjs` reads
  bullets, numbered rules, table rows, routes and the sentences of the paragraphs of both files. Each must be matched
  by a quoted fragment or be listed in the matrix as `no requirement`; it fails as S9 says.
  Command: `pnpm check:acceptance`. Expected: it fails and lists what is still missing.

- [ ] **Step 2: Write the two journeys.** `journey.spec.ts` and `roles.spec.ts`, against the application as built.
  See that they can fail as S8 says.
  Command: `pnpm build && pnpm test:e2e journey roles`. Expected: fails with the application broken, passes without.

- [ ] **Step 3: Write the contract check.** The script builds first, so that no old build is checked. Its checks use only
  `fetch` and what `spec/api.md` says, no code of the project; the set-up creates a database with `psql`, fills it with
  `pnpm db:reset`, starts the server with `TEST_CLOCK=1` on a free port and
  compares every answer with the shapes strictly. Run S6.
  Command: `pnpm check:contract`. Expected: `contract: ok`, every route and every code listed.

- [ ] **Step 4: Write the fresh-clone check.** Commit first: `fresh-clone.sh` stops when `git status --porcelain` is not empty
  and prints the commit it tests. It clones that commit into a `mktemp -d` directory,
  creates an empty database, runs the three commands with an environment of only `PATH`, `HOME` and `DATABASE_URL`,
  measures the time to the first answer, checks the seed over the API, does what S7 says, and cleans up. It stops with a clear
  message when port 3000 is taken.
  Command: `pnpm check:clone`. Expected: `fresh clone: ok`, under 120 seconds, `restart keeps data: ok`, `second reset: ok`.

- [ ] **Step 5: Set the coverage thresholds.** Measure unit coverage of both applications, set each threshold three
  points below it, so that a small change does not turn CI red, and let `pnpm check` and the `static` job collect it.
  Command: `pnpm test:unit --coverage`. Expected: pass at the thresholds.

- [ ] **Step 6: Walk through as a person.** With the application of the index's Workflow section: as Nora, Nadia, Sami, Sofia and Adam,
  at both widths, without the tests' help; also once with the real clock. Write down everything that is unclear,
  slow or ugly, fix it here with a test, and update the matrix.
  Command: `pnpm check:acceptance && pnpm check`. Expected: exit 0.

- [ ] **Step 7: Review the whole.** Run `core:security-reviewer` on the whole of `apps/` and `core:ux-review` over the
  flow of the journey; fix blockers and majors and commit.
  Command: `pnpm check && pnpm check:contract && pnpm check:clone`. Expected: exit 0.

- [ ] **Step 8: Commit what is left.**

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
pnpm check:acceptance
```

Expected: exit 0 each; `contract: ok` (S2, S3); `fresh clone: ok` and `restart keeps data: ok` (S1, S7); the two
journeys passed (S4, S5); the matrix is complete (S9). S6 is proven at Step 3, S8 at Step 2, the failures of S9 at Step 1.

## Done when

- Every requirement of the spec has a proof that ran (S9), for every role (S4, S5, S8).
- A program that knows only the contract finds no difference, and the check can fail (S2, S3, S6).
- The three commands work in a fresh clone, twice (S1, S7).
