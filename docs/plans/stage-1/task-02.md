# Task 02 — Database and seed

**Goal:** The PostgreSQL schema of the product, its first migration, and `pnpm db:reset`, which works
on an empty database and on a used one. Tests get databases of their own, so suites and worktrees can
run at the same time.

**Estimate:** 0.4 h. **Branch:** `feat/02-database`.
**PR title:** `feat(db): add the schema, the seed and db:reset`.

**Touches:**

- Create: `apps/api/prisma.config.ts`, `apps/api/src/prisma/contract.prisma`,
  `apps/api/src/prisma/contract.json`, `apps/api/src/prisma/contract.d.ts` (both emitted),
  `apps/api/migrations/**` (planned)
- Create: `apps/api/src/db/db.ts`, `apps/api/src/db/db.service.ts`, `apps/api/src/db/db.module.ts`,
  `apps/api/src/db/seed-file.ts`, `apps/api/src/db/seed.ts`, `apps/api/src/db/reset.ts`,
  `apps/api/src/db/passwords.ts`, `apps/api/src/db/passwords.spec.ts`
- Create: `apps/api/test/support/test-database.ts`, `apps/api/test/support/global-setup.ts`,
  `apps/api/test/database.e2e-spec.ts`
- Modify: `apps/api/vitest.config.e2e.ts` (global setup), `apps/api/package.json` and
  `package.json` (scripts `db:reset`, `db:migrate`, `db:plan`, `start` with the migration),
  `apps/api/src/app.module.ts` (imports `DbModule`), `apps/api/tsconfig.json` (includes `prisma.config.ts`), `README.md` and `CLAUDE.md` (the commands)

**Interfaces:**

- Consumes: the root scripts and `readConfig` (01).
- Produces: `DbService`, `Db`, `Tx`, `seedDatabase`, the test databases, the passwords (argon2id, 19 MiB, 2 passes,
  1 lane) and the models, as in the index.

Models; tables are the snake-case names, money is `Decimal(as: string, precision: 14, scale: 2)`:

| Model | Fields |
| --- | --- |
| `Team` | `id` key, `name` |
| `User` | `id` key, `name`, `email` unique (lower case), `role`, `teamId?`, `passwordHash` |
| `Session` | `tokenHash` key, `userId`, `signedInAt` |
| `SignInAttempt` | `seq` key, `address`, `at`, `succeeded`; index on `address, at` |
| `Desk` | `id` key, `name`, `min`, `max`, `currencies` and `perimeter` text lists, `feeTiers` JSON as in the seed, `hasAgreement`, `timezone`, `cutoff` text, `openLimit` |
| `Client` | `id` key, `name`, `jurisdiction`, `consentExpiresOn` date, `teamId`; index on `teamId` |
| `Case` | `seq` counter key, `id` unique, `requestId` uuid, `status`, `teamId`, `clientId`, `deskId`, `side`, `asset`, `currency`, `amount`, `feePct` (5, 2), `feeAmount`, `createdAt`, `createdById`; unique `createdById, requestId`; indexes `deskId, currency, status` and `teamId, createdAt, seq` |
| `CaseEvent` | `seq` counter key, `caseSeq`, `type`, `at`, `byId`, `note?`; index on `caseSeq, seq` |

`role`, `status`, `type`, `side` and `asset` are text enums with check constraints. Every reference is a
foreign key.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given an empty database, when it is migrated and seeded, then teams, people, desks and clients equal `spec/seed.json` field by field, and no password is stored readable | test `the seed is loaded exactly` (red at Step 3) |
| S2 | happy | Given a database with cases, sessions and extra clients, when it is reset, then only the seed is left and the next case counter is 1 | test `a reset empties every table and restarts the counters` (red at Step 3) |
| S3 | negative | Given a case with a status, side or team that does not exist, when it is written, then the database refuses it | test `the database refuses values outside the lists` (red at Step 3) |
| S4 | negative | Given two cases with one `requestId` of one person, when both are written, then the second fails with `sqlState` 23505; for two people both are stored | test `a request id is unique per person` (red at Step 3) |
| S5 | negative | Given a wrong password or a damaged hash, when it is verified, then the answer is false, not an exception | test `a wrong password and a damaged hash are refused` (red at Step 3) |
| S6 | interaction | Given a table added later without the reset knowing it, when the test compares the database's tables with those the reset empties, then it fails | test `the reset knows every table` (red at Step 3) |
| S7 | interaction | Given two checkouts, or the suites `api` and `e2e` of one, on one server, when one prepares its databases, then those of the other still exist and the database of `DATABASE_URL` is untouched | test `a suite drops only its own databases` (red at Step 3) |
| S8 | negative | Given a changed `contract.prisma` without `contract emit`, or an emitted contract without its migration, when `pnpm check` runs, then the drift is found: the test emits into a temporary directory, compares with the committed files, and verifies a migrated database | test `source, emitted contract and migrations agree` (red at Step 3) |
| S9 (round 0) | interaction | Given a migrated database with cases, clients and sessions, when the migrations are applied again as `pnpm start` does, then it succeeds and every row is still there | test `migrating a used database keeps its data` (red at Step 3) |
| S10 (round 0) | negative | Given a database with cases, when the seed fails halfway (the test adds a constraint that refuses one seed client), then `seedDatabase` rejects and all earlier rows are still there | test `a failed seed changes nothing` (red at Step 3) |
| S11 (round 0) | negative | Given a seed with a missing field, an unknown field or an unknown role, when it is parsed, then the error names the place and nothing is written | test `a surprising seed file is refused` in `database.e2e-spec.ts` (red at Step 3) |
| S12 (round 0) | happy | Given a case of `999999999999.99` and one of `600000`, when they are read back, then the amounts are the strings `999999999999.99` and `600000.00` | test `money is stored to the cent` (red at Step 3) |
| S13 (round 0) | interaction | Given two resets at the same moment on one database, when both end, then both succeed and exactly the seed is left | test `two resets at once leave one seed` (red at Step 3) |
| S14 (round 0) | negative | Given a `DATABASE_URL` with a password and an unreachable server, when the migration command runs (the CLI, not `pnpm db:reset`, which rebuilds `dist`), then it exits non-zero and its output does not contain the password | test `a failed migration does not print the password` (red at Step 3) |
| S15 (round 0) | happy | Given one password hashed twice, when the hashes are compared, then they differ, both verify, and both name argon2id with `m=19456,t=2,p=1` | test `a hash is salted and has the agreed cost` (red at Step 3) |

## Steps

- [x] **Step 1: Check the tools.** Confirm the index's Prisma facts on the installed version.
  Command: `PRISMA_DISABLE_TELEMETRY=1 pnpm --filter api exec prisma --version`. Expected: `8.0.1` or a newer 8.

- [x] **Step 2: Write the contract.** `contract.prisma` as in the table; `prisma.config.ts` with
  `parent: false` and `db.connection` from `DATABASE_URL`. Load `sql:migration-author` and
  `sql:schema-review` first; where they describe another tool, the index's facts win.
  Command: `pnpm --filter api exec prisma contract emit`. Expected: `Emitted contract.json and contract.d.ts`.

- [x] **Step 3: Write the failing tests and see them fail.** `test-database.ts` connects with `pg`
  and works as the index says: one template per suite, clean-up of its own suite only (`FORCE`).
  `global-setup.ts` prepares the suite `api`; task 05 does it for `e2e`. Suites run with `DB_POOL_MAX=5`.
  Command: `pnpm --filter @otc/api run test:unit passwords; pnpm test:api database`. Expected: both fail, the modules are missing.

- [x] **Step 4: Plan the migration.** On a scratch database, `prisma migration plan --name init`; read the
  SQL it prints against the table above; commit the migration directory, snapshots and refs.
  Command: `pnpm --filter api exec prisma db migrate --db <scratch url> --no-advance-ref && pnpm --filter api exec prisma db verify --db <scratch url>`.
  Expected: `The database's contract signature and schema match the contract`.

- [x] **Step 5: Implement the client, the seed and the reset.** `db.ts` builds the client from the emitted
  contract with `poolOptions.max` from `DB_POOL_MAX`; `DbService` closes it on shutdown and does not connect before its first use. `seed-file.ts` parses `spec/seed.json` with Zod and fails
  loudly on a surprise. `seedDatabase` runs `TRUNCATE … RESTART IDENTITY` and the inserts in one
  transaction and hashes each password once per process. `reset.ts` is the command.
  Command: `pnpm --filter @otc/api run test:unit passwords && pnpm test:api database`. Expected: all pass.

- [x] **Step 6: Add the scripts.** `db:reset` compiles the API, applies the migrations with
  `--no-advance-ref`, seeds, and prints what it loaded; `db:migrate` only migrates; `db:plan` emits the
  contract and plans a migration; `start` is build, `db:migrate`, serve. Telemetry and the skills reminder
  of the CLI are off in these scripts. The working tree stays clean after each.
  Command: `pnpm db:reset && pnpm db:reset && git status --short`. Expected: both succeed, no changed file.

- [x] **Step 7: Document and commit.** The commands, and how to change the schema, in `CLAUDE.md` (Stack and Layout too) and `README.md`.

  ```bash
  git add -A
  git commit -m "feat(db): add the schema, the seed and db:reset"
  ```

## Verify

```bash
pnpm check
pnpm db:reset && psql "$DATABASE_URL" -Atc 'select (select count(*) from desk), (select count(*) from client), (select count(*) from "user")'
psql "$DATABASE_URL" -Atc "select count(*) from \"user\" where \"passwordHash\" not like '\$argon2id\$%'"
git status --short
```

Expected: the gate exits 0 (S1–S8); `5|12|9`; `0`; no output from git. A run on the real
`DATABASE_URL` is allowed: it is the application's own database. No rollback is run: the tool has no down path.

## Done when

- `pnpm db:reset` gives exactly the seed on an empty and on a used database (S1, S2, S6).
- The database itself refuses unknown values and double requests (S3, S4); passwords are hashes (S5).
- Suites of several checkouts can run together (S7), and a contract without its migration fails the gate (S8).

## Plan revision

**Problem** (review finding 1): Step 5 asks that `DbService` connects with its first use and closes at shutdown, but no
scenario proves it, so either could be lost unnoticed and later suites would leave connections open.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S16 | interaction | Given the application on a test database, when it has started, then that database has no connection; when it has queried, then at least one; when it is closed, then none again | test `the application connects with its first query and lets go at the end` in `database.e2e-spec.ts` (red at Step 8) |

- [ ] **Step 8: Prove the life of the connection.** Write S16, see it fail with the shutdown hook removed, then pass.
  Command: `pnpm test:api database`. Expected: pass.
