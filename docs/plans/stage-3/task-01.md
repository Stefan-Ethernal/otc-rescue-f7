# Task 01 — Owner and receiver in the database

**Goal:** Every case has an owner and every handover can store who receives the case. An installation of stage 1 or 2 is migrated without
losing anything, and each older case then belongs to its creator. The answers of the API do not change yet.

**Estimate:** 0.8 h. **Branch:** `feat/01-owner-schema`.
**PR title:** `feat(db): keep the owner of a case and who receives it`.

**Touches:**

- Create: `apps/api/test/fixtures/stage-2.sql`, `apps/api/test/support/stage-2.ts`, `apps/api/migrations/app/<time>_hand_over/`,
  `apps/api/migrations/snapshots/<hash>/`
- Modify: `apps/api/src/prisma/contract.prisma`, `apps/api/src/prisma/contract.json`, `apps/api/src/prisma/contract.d.ts`,
  `apps/api/migrations/app/refs/db.json`
- Modify: `apps/api/src/cases/case-store.ts`, `apps/api/src/cases/case-creation.service.ts`, `apps/api/src/cases/case-list.service.ts`,
  `apps/api/src/cases/case-actions.service.ts`
- Modify: `packages/contract/index.d.ts` (`CaseEventType`), `apps/web/src/lib/shapes.ts`, `apps/web/src/pages/case/case-history.tsx`
- Modify: `apps/api/test/migration.e2e-spec.ts`, `apps/api/test/database.e2e-spec.ts`, `README.md`, `DECISIONS.md` (D29)
- Modify: `apps/api/test/case-export.e2e-spec.ts` (its helper `settle` passes `to: null`), `apps/web/src/pages/case/case.test.tsx` (S12)

**Interfaces:**

- Consumes: nothing of this plan.
- Produces: the columns; `StoredCase.owner`, `StoredCaseEvent.to`, `CaseChange.to`; `HANDED_OVER` in `CaseEventType`;
  `restoreStage2(url: string): Promise<void>`.

The schema, as tried while planning:

```prisma
// enum CaseEventType gets HANDED_OVER = "HANDED_OVER" at its end
// model User, instead of cases and events
created  Case[]      @relation(name: "creator")
owned    Case[]      @relation(name: "owner")
events   CaseEvent[] @relation(name: "actor")
received CaseEvent[] @relation(name: "receiver")
// model Case
ownerId   String
createdBy User @relation(name: "creator", fields: [createdById], references: [id], index: false)
owner     User @relation(name: "owner", fields: [ownerId], references: [id])
// model CaseEvent
toId String?
by   User  @relation(name: "actor", fields: [byId], references: [id])
to   User? @relation(name: "receiver", fields: [toId], references: [id], index: false)
@@check(expression: sql`(type = 'HANDED_OVER') = ("toId" IS NOT NULL)`, name: "case_event_receiver_of_handover")
```

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given the data of stage 2, when `db:migrate` runs, then the owner of every case is its creator and no event has a receiver | test `every older case belongs to its creator` for stage 1 and stage 2 (red at Step 4) |
| S2 | happy | Given the same, when compared with the fixture in the columns it has, then no row of any table is missing, added or changed, counters included | test `the migration to owners loses nothing` (red at Step 4) |
| S3 | interaction | Given a database of stage 1, when `db:migrate` runs once, then both pending migrations apply, and a second run changes nothing | tests `every older case belongs to its creator` and `migrating again changes nothing`, extended (red at Step 4) |
| S4 | negative | Given a database of stage 2 with an added constraint that refuses the update of the cases, when `db:migrate` runs, then it exits non-zero and every row and column is as before; without the constraint it then succeeds | test `a failed migration to owners changes nothing` (red at Step 4) |
| S5 | negative | Given a migrated database, when a case has no owner or an unknown one, a `HANDED_OVER` has no receiver, or another event has one, then PostgreSQL refuses each (`23502`, `23503`, `23514`) | test `the database refuses owners that cannot be` (red at Step 4) |
| S6 | interaction | Given migrated data of stage 2, when Adam reads the list, each case and the export, then every answer is the one that `1ff9d14` gave for it | test `cases of stage 2 are read as before`, made from the rows in the way of `answersOfStage1`, but with `case."settledAmount"` and `case_event.amount` as stage 2 stored them (red at Step 4) |
| S7 | happy | Given a new case, when stored, then its owner is its creator, and approving, settling and cancelling leave the owner alone | test `a new case belongs to its creator` in `database.e2e-spec.ts` (red at Step 4) |
| S8 | negative | Given the server of `1ff9d14` on the migrated database, when it creates a case, then it answers 500 and stores nothing; it still approves and settles, and it lets an approver approve a case that they own by now. That is why the README says to stop it first | live: Step 7 → 500 and no new row; 200; 200 |
| S9 (round 0) | happy | Given Nora's pending case, when `CaseStore.append` gets `type: 'HANDED_OVER'`, the unchanged status, `amount: null` and `to` Niels, then the returned `StoredCase` equals a fresh `find`: `owner` and the last event's `to` are Niels; `createdBy`, status and `settledAmount` are unchanged | test `a stored handover changes the owner` in `database.e2e-spec.ts` (red at Step 4) |
| S10 (round 0) | negative | Given a migrated database, when a `HANDED_OVER` names an unknown receiver, then PostgreSQL refuses it with `23503`; the `23514` refusals of S5 come from `case_event_receiver_of_handover` | test `the database refuses owners that cannot be`, checking the constraint name as `the database refuses sums that cannot be` does (red at Step 4) |
| S11 (round 0) | negative | Given a database of stage 1 where only the second migration fails (a trigger on `case` that raises only when `to_jsonb(NEW)` has `ownerId`), when `db:migrate` runs, then it exits non-zero and has neither `settledAmount` nor `ownerId`; without the trigger both migrations apply | test `a failure in the second migration undoes the first` in `migration.e2e-spec.ts` (red at Step 4) |
| S12 (round 0) | interaction | Given an answer whose history has a `HANDED_OVER` event, when the page reads it, then `caseShape` accepts it and the history shows its word | test `a handover in the history can be read` in `case.test.tsx` (red at Step 4) |

## Steps

- [x] **Step 1: Let stage 2 write its data.** Clone the repository at `1ff9d14` into a new directory outside the workspace,
  `pnpm install --frozen-lockfile`, create a database, `pnpm db:reset`, start it with `TEST_CLOCK=1` on a free port and fill it over HTTP
  with a script that is not committed. For both teams: pending cases of 600,000 and of 2,000,000, one of the latter with one approval,
  created by traders and by approvers; approved ones of 100,000, 600,000 and 2,000,000 (two approvals); one partly settled in two parts by
  two people; one settled at once and one in three parts; one rejected after an approval; one cancelled with and one without a
  reason. Adam imports `Café Zoë Holding` and `Müller & Söhne` for South, each with a case. One failed sign-in, one signed-in person.
  Expected: `GET /api/cases?pageSize=100` as Adam lists all of them with all six statuses.

- [x] **Step 2: Make the fixture** as `stage-1.sql` was made: `pg_dump --inserts --no-owner --no-privileges`, without the lines `\restrict` and
  `\unrestrict`, with a comment on top that names the commit and how it was made. Look through it: only demonstration data, the hashes
  those of public passwords and of sessions of the test clock. `restoreStage2` loads it with `pg` alone.
  Command: `grep -c PARTIALLY_SETTLED apps/api/test/fixtures/stage-2.sql`. Expected: more than 0.

- [x] **Step 3: Write the failing tests** of S1 to S7. S1 to S3 first assert that the new columns are there: without that they could pass
  although nothing was migrated. No test calls `pg_dump`. The existing test `a failed migration can be repeated` starts from
  stage 1, where two migrations are pending now: it expects `Applied 2 migration(s)`, and the PR names it.

- [x] **Step 4: Run them and see them fail.** `pnpm test:api test/migration.e2e-spec.ts test/database.e2e-spec.ts`. Expected: the new and
  extended tests fail because the columns are missing; the others pass, except
  those that share `caseRow`: it gets `ownerId` in Step 3, so they are red here for the same reason and green after Step 6, unchanged otherwise.

- [x] **Step 5: Change the schema and plan the migration.** `pnpm db:plan --name hand_over --backfill Case.ownerId`. Complete `migration.ts`
  like `20261231T0656_settle_in_parts`: `check` returns cases whose `"ownerId"` is null, `run` sets it to `"createdById"`. Run the file with `node`.
  Expected: `Wrote ops.json + migration.json`. Read the SQL in `ops.json`.

- [x] **Step 6: Write the columns.** Creating stores the creator as the owner. `find` and the list read the owner and the receiver; `append` stores
  `to` and then changes the owner; every present action passes `to: null`. `toCase` and `toCaseSummary` stay as they are: the JSON changes
  in task 05. The new type joins every exhaustive list; nothing writes it yet.
  Command: `pnpm test:api && pnpm check:fast`. Expected: all pass.

- [x] **Step 7: Try it from outside.** On a scratch database with `stage-2.sql`: `pnpm db:migrate` twice, then start the built server of the clone of
  Step 1 on it (`node apps/api/dist/main.js`, because `pnpm start` would migrate first) and create, approve and settle a case. Then set the `"ownerId"` of a pending case to an approver with SQL and let that
  person approve it on the old server. Expected: `Applied 1 migration(s)`, `Already up to date`; creating answers 500 without a new row in `case` or
  `case_event`; approving and settling answer 200, also for the owner. Write into "Update an installation" of the README and into D29 what an old
  server of each stage does on the new database. Drop the databases, remove the clone.

- [x] **Step 8: Commit.**

  ```bash
  git add apps packages README.md DECISIONS.md
  git commit -m "feat(db): keep the owner of a case and who receives it"
  ```

## Verify

```bash
flock /tmp/otc-check.lock pnpm check
pnpm check:acceptance & pnpm check:contract & wait
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green, `contract: ok` without a change of `spec/`; proves S1 to S7 and S9 to S12. Step 7 proves S8.

## Done when

- Databases of stages 1 and 2 are migrated without a loss, and each case belongs to its creator (S1 to S4, S11).
- The database refuses owners and receivers that do not fit (S5, S10); the API answers as before (S6, S7), and a handover can be stored and read (S9, S12).
- The README says why the old server has to be stopped first (S8).
