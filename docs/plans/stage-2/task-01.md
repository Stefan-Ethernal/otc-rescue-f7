# Task 01 — Schema, migration and the data of stage 1

**Goal:** The database can say how much of a case is settled and refuses sums that cannot be. `pnpm db:migrate` brings
a database of stage 1 there and gives each settled case its one settlement. The application behaves as before; it
only writes the two new columns and knows the new status by name. Data written by the real stage 1 becomes a fixture for every later task.

**Estimate:** 0.9 h. **Branch:** `feat/01-settlement-schema`.
**PR title:** `feat(db): keep the amounts of settlements and migrate older cases`.

**Touches:**

- Create: `apps/api/migrations/app/<time>_settle_in_parts/` and its snapshot (written by `pnpm db:plan`),
  `apps/api/test/fixtures/stage-1.sql`, `apps/api/test/support/stage-1.ts`, `apps/api/test/migration.e2e-spec.ts`
- Modify, because the type of the status must be the same in the database, the contract and the page:
  `packages/contract/index.d.ts` (`CaseStatus`), `apps/api/src/domain/case-life.ts`, `apps/api/src/domain/case-life.spec.ts`,
  `apps/web/src/lib/shapes.ts`, `apps/web/src/lib/words.ts`, `apps/web/src/ui/status-badge.tsx`, `apps/web/src/styles.css` (its
  colour), `apps/web/src/pages/case.tsx`, `apps/web/src/pages/case/allowed-actions.ts`,
  `apps/web/src/pages/case/allowed-actions.test.ts`
- Modify, because they set `SETTLED` in the database without a sum: `apps/api/test/case-actions.e2e-spec.ts` (`caseThatIs`),
  `apps/api/test/case-creation.e2e-spec.ts`, `apps/api/test/eligibility.e2e-spec.ts`
- Modify: `apps/api/src/prisma/contract.prisma` with the emitted `contract.json` and `contract.d.ts`,
  `apps/api/migrations/app/refs/db.json`, `apps/api/src/cases/case-store.ts`,
  `apps/api/src/cases/case-actions.service.ts`, `apps/api/src/cases/case-creation.service.ts`,
  `apps/api/src/cases/case-list.service.ts` (a row now has `settledAmount`),
  `apps/api/test/support/test-database.ts` (`createEmptyDatabase`), `apps/api/test/database.e2e-spec.ts` (rows get the new
  column, the constraints), `README.md` (updating an installation), `DECISIONS.md` (D25, D29)
- Modify (round 0): `apps/api/test/case-export.e2e-spec.ts` (its `settle` helper passes `amount: stored.amount`),
  `apps/web/src/lib/words.test.ts` (six words), `apps/api/test/support/test-app.ts` (option `database?: TestDatabase`: used as it is,
  never seeded), `apps/web/src/pages/cases/list-address.ts` and `apps/web/src/pages/cases/list-address.test.ts` (an address
  drops `PARTIALLY_SETTLED` until task 03)

**Interfaces:**

- Consumes: nothing of this plan.
- Produces: `PARTIALLY_SETTLED` in `CaseStatus`, with the words "Partly settled" and a badge; the columns and constraints below; `StoredCase.settledAmount: bigint`, `StoredCaseEvent.amount: bigint | null`,
  `CaseChange.amount: bigint | null`; `createEmptyDatabase(suite: Suite, name: string): Promise<TestDatabase>`, a database without
  any migration under the suite's prefix; `restoreStage1(url: string): Promise<void>`, which loads the fixture into it.

The schema, as tried while planning:

```prisma
// enum CaseStatus gets PARTIALLY_SETTLED = "PARTIALLY_SETTLED" after APPROVED
// model Case
settledAmount Money
@@check(expression: sql`"settledAmount" >= 0 AND "settledAmount" <= amount`, name: "case_settled_within_amount")
@@check(expression: sql`(status = 'SETTLED') = ("settledAmount" = amount) AND (status = 'PARTIALLY_SETTLED') = ("settledAmount" > 0 AND "settledAmount" < amount)`, name: "case_settled_by_status")
// model CaseEvent
amount Money?
@@check(expression: sql`(type = 'SETTLED') = (amount IS NOT NULL) AND (amount IS NULL OR amount > 0)`, name: "case_event_amount_of_settlement")
```

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given the data of stage 1, when `db:migrate` runs, then each settled case has `settledAmount` equal to its amount and its `SETTLED` event has that amount with the note, time and person it had; every other case has 0.00 and no amount in any event | test `a settled case of stage 1 has one settlement` (red at Step 4) |
| S2 | happy | Given the same, when compared column by column with the fixture, then no row of any table is missing, added or changed in a column that existed before: people, imported clients, changed desks, sessions, attempts, cases, events, counters | test `the migration loses nothing` (red at Step 4) |
| S3 | interaction | Given a migrated database, when `db:migrate` runs again, then every row of every table, those of the schema `prisma` included, and the columns and constraints in the catalogs are the same | test `migrating again changes nothing` (red at Step 4) |
| S4 | negative | Given a database of stage 1 with an added constraint that refuses the update, when `db:migrate` runs, then it exits non-zero and every row and column is as before | test `a failed migration changes nothing` (red at Step 4) |
| S5 | negative | Given a new database, when a row says `SETTLED` with less than its amount, `PARTIALLY_SETTLED` with 0 or all, more than its amount, less than 0, `APPROVED` with a sum, a `SETTLED` event without an amount or with 0, or another event with one, then PostgreSQL refuses each with `23514` | test `the database refuses sums that cannot be` (red at Step 4) |
| S6 | interaction | Given the migrated data, when Nora creates, Nadia approves and Niels settles a case over HTTP, then the answers are those of stage 1 and the row holds the whole amount | the existing tests of `case-actions.e2e-spec.ts` and test `settling keeps the sum in the case` in `migration.e2e-spec.ts` (red at Step 4) |
| S7 | happy | Given an empty database, when `db:migrate` runs, then it gets both migrations, and `db verify --strict` passes | existing test `source, emitted contract and migrations agree` |
| S8 | interaction | Given a database of stage 1, when `pnpm db:reset` runs, then it is migrated and holds the seed | live: Step 7 → `The database holds the seed` |
| S9 (round 0) | negative | Given a database of stage 1 whose migration failed because of an added constraint, when the constraint is dropped and `db:migrate` runs again, then it exits 0 and S1 holds | test `a failed migration can be repeated` (red at Step 4) |
| S10 (round 0) | interaction | Given the migrated data, when Adam reads the list, each case and the export, then every old case has its status, amounts, event times, people and notes of the fixture, in the fields of stage 1 only | test `cases of stage 1 are read as before`, which first asserts the new columns (red at Step 4) |

## Steps

- [ ] **Step 1: Let stage 1 write its data.** Clone the repository at `6004f8c` into a new directory outside the workspace,
  `pnpm install --frozen-lockfile`, create a database, `pnpm db:reset`, start it with `TEST_CLOCK=1` on a free port and fill it over
  HTTP with a script that is not committed. The data must have, for both teams: a pending case of 600,000, one of
  2,000,000 by a trader and one by an approver; an approved one of 100,000, of 600,000 and of 2,000,000; a settled one of each
  of these three amounts, with a quote, a line break, an emoji and a leading `=` among the references, settled at different
  times by different people; a rejected one, and one cancelled before and one after an approval; a client imported by Adam; a
  failed sign-in; and a signed-in person.
  Expected: `GET /api/cases` as Adam lists all of them with the five statuses.

- [ ] **Step 2: Make the fixture.** `pg_dump --inserts --no-owner --no-privileges`, without the `\restrict` and `\unrestrict` lines,
  so that `pg` can run the file in one `query`. A comment on top names the commit and how it was made. Before committing, look
  through it for anything that is not demonstration data: the only hashes are those of the public passwords of the seed and
  of sessions of a test clock.
  Command: `grep -c "INSERT INTO public.\"\?case" apps/api/test/fixtures/stage-1.sql`. Expected: more than 0.

- [ ] **Step 3: Write the failing tests** of S1 to S6 with `createEmptyDatabase` and `restoreStage1`. S2 reads the columns of
  stage 1 from the restored database before the migration, so that no list is kept by hand.
  S2 and S3 first assert that the new columns are there: without that both would pass although nothing was migrated. The fixture must not depend on
  the current code: it is loaded with `pg` alone. No test calls `pg_dump`: CI has version 16, which refuses a server of version 18.

- [ ] **Step 4: Run them and see them fail.** `pnpm test:api test/migration.e2e-spec.ts test/database.e2e-spec.ts`.
  Expected: S1 to S6 fail because the columns are missing; the other tests pass.

- [ ] **Step 5: Change the schema and plan the migration.**
  `pnpm db:plan --name settle_in_parts --backfill Case.settledAmount`. Expected: a migration with a data step and two `placeholder` calls.
  Without `--backfill` the plan gives settled cases a sum of 0: never commit that one. Complete `migration.ts` as the index's Facts
  describe: `check` returns cases whose `settledAmount` is null; `run` first sets it to the amount of `SETTLED` cases and to 0
  otherwise, then gives each `SETTLED` event the amount of its case. Then run the file with `node`.
  Expected: `Wrote ops.json + migration.json`. Read the SQL in `ops.json`.

- [ ] **Step 6: Write the columns.** The new status joins every exhaustive list: nothing brings a case there yet, it allows no action, and the
  filter of the list still refuses it, because `spec/api.md` does not name it before task 03. Creating writes a sum of 0. Settling still settles the whole amount: `append` writes the event with
  the amount and adds it to the sum of the locked case. The answers of the API stay as they are. The three tests that set `SETTLED` by hand write a valid row instead, with
  the sum and the event with its amount; their assertions stay, `caseThatIs`
  returns the case as read back, and the PR names them.
  Command: `pnpm test:api`. Expected: all pass, S1 to S7 among them.

- [ ] **Step 7: Try it from outside.** With a second scratch database of stage 1 and the finished branch: `pnpm db:migrate` twice, then
  `pnpm db:reset`. Expected: `Applied 1 migration(s)`, `Already up to date`, `The database holds the seed`. Drop the databases and
  remove the clone.

- [ ] **Step 8: Write it down.** README, a section "Update an installation": stop the server, back up with `pg_dump`,
  get the new version, `pnpm install`, `pnpm db:migrate`, `pnpm start`; what happens when it fails; reload pages that were open; and why the
  old server must be stopped first: on the new database it would still approve a case above 1,500,000.00 with one approval. `DECISIONS.md`: D25 and D29 of the index.
  Command: `pnpm check:fast`. Expected: green.

- [ ] **Step 9: Commit.**

  ```bash
  git add apps packages README.md DECISIONS.md
  git commit -m "feat(db): keep the amounts of settlements and migrate older cases"
  ```

## Verify

```bash
pnpm check
pnpm check:acceptance
pnpm check:contract
pnpm check:clone
```

Expected: all green, `contract: ok` without a change of the contract; proves S1 to S7. Step 7 proves S8.

## Done when

- A database of stage 1 is migrated without a loss, with one settlement per settled case (S1, S2), a second run changes
  nothing (S3), and a failed one neither (S4).
- The database refuses a sum that does not fit (S5); the API behaves as before (S6, S7, S8).
