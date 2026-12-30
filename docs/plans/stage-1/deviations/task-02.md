# Task 02 deviations

- `apps/api/tsconfig.json` is in Touches and includes `prisma.config.ts`. Why: otherwise `pnpm typecheck` never sees that file. Approved by: docs/brief.md (decide yourself).
- Decided (class 4): the commands filter the API's package (`pnpm --filter @otc/api run test:unit <filter>`). Evidence: `CLAUDE.md` documents this form, and Vitest fails in a package where nothing matches. Undo: restore the commands.
- Decided (class 4): `DbService` does not connect before its first use. Evidence: the health test and the smoke test start the application with the real `DATABASE_URL`, which tests must not touch. Undo: connect in `onModuleInit`.
- Decided (class 4): Step 7 also updates the Stack and Layout of `CLAUDE.md`. Evidence: its Stack line says that Prisma is not used yet. Undo: none needed.
- Decided (class 4): `db:plan` also sets the `db` ref (`migrations/app/refs/db.json`, committed). Evidence: without it a second plan fails with `PLAN_ORIGIN_UNKNOWN`. Undo: pass `--from` on every plan.
- Decided (class 4): counters are `bigint` read as a number, and `feeTiers` is `jsonb`. Evidence: the reference of the sql skill. Undo: a further migration.
- Decided (class 4): `case.clientId`, `case_event.byId`, `session.userId` and `user.teamId` are indexed too. Evidence: `sql:schema-review` asks for an index on every foreign key. Undo: `index: false` and a migration.
- Decided (class 4): the database checks that an email address is in lower case. Evidence: the table of models says lower case. Undo: drop the check and migrate.
- Decided (class 4): `seedFrom(db, content)` is exported beside `seedDatabase`. Evidence: S11 needs a broken seed on the real path. Undo: make it private.
- Decided (class 4): test databases are migrated through the script `db:migrate`. Evidence: the tests then run the command that `pnpm start` runs. Undo: call the CLI directly.
- For task 04: `DbModule` is global, and `DbService` takes a `Db` in its constructor, so a test application overrides it with `new DbService(createDb(url, 5))`; it closes on shutdown. `createTestDatabase(suite, name)` gives a migrated database without rows, so call `seedDatabase` on it. Why: how task 02 built it. Approved by: main session.
- For task 05: the global setup of Playwright calls `prepareTestDatabases('e2e')` and sets `DB_POOL_MAX=5`; `createTestDatabase` gives a database without rows, so seed it. Why: how task 02 built it. Approved by: main session.
- For task 07: the database does not derive `Case.id` from `seq`; the code that creates a case does, from the sequence `case_seq_seq`. Why: how task 02 built it. Approved by: main session.
