# Stage 1 — implementation plan

> **For agentic workers:** run this plan with `/core:execute docs/plans/stage-1`. Implementers and
> reviewers receive this index plus their own `task-NN.md` only. Steps use checkbox (`- [ ]`)
> syntax; only the executing session ticks them.

**Goal:** OTC Rescue as a finished first release on `main`: the API of `spec/api.md`, every screen of
`spec/product.md` for every role, and `DECISIONS.md` and `REPORT.md` for whoever takes it over.

**Architecture:** A pnpm workspace. `apps/api` is a NestJS service whose rules are pure functions in
`src/domain/`; modules around them do HTTP and Prisma. `apps/web` is a React application built by Vite
and served by the API process, so there is one origin and one port. `packages/contract` holds the
types of the API's JSON, without runtime code. Rules are unit-tested, the API is tested over HTTP on
real PostgreSQL databases, the screens with Playwright against the built application.

**Tech stack:** Node 24, pnpm 12.31, TypeScript 7.1, NestJS 12.8, Prisma 8.0.1, PostgreSQL 18, Zod 4,
Luxon 3, `@node-rs/argon2` 2, React 19.3, Vite 8, React Router 8, TanStack Query 5, Tailwind CSS 4,
Vitest 5, Playwright 1.66, Oxlint 1.100 (type-aware), Prettier 3.

**Spec:** `docs/brief.md` in full, and through it `spec/product.md`, `spec/api.md` and `spec/seed.json`.
Every task reads both spec files before it starts: `spec/api.md` wins on wire format, the decisions
below fill what both leave open.

## Global constraints

Every task's requirements implicitly include this section.

- `spec/` is never edited. Status codes, field names and error codes are those of `spec/api.md`.
- Money and percentages are `bigint` hundredths in code and strings on the wire, never a JS number.
- No rule reads the real clock: the time of a request comes from `@AsOf()`; the one exception is signing
  in (D3). The UI never decides a rule from the browser's clock.
- Data from outside is `unknown` until Zod parses it, in both applications. No `any`, `!`, `as` (except `as const`) or
  `enum` outside tests. Services take their collaborators by constructor.
- SQL only through the ORM or `raw.sql` templates with bound values.
- Every user-visible text is English, says what happened and what to do next, and shows no code or id
  where a name exists. No i18n library: one language, two teams.
- Tests: no sleeps, no `.skip`, no mocks of the project's own modules, no test that depends on another.
  API and UI tests run at `2027-03-10T09:00:00Z` (a Wednesday on which every desk is open) unless the
  test is about time.
- Tests never touch the database `DATABASE_URL` names; they create their own beside it.
- All dependencies are installed by task 01. A later task that needs another one records it as a
  deviation. `package.json` files and the lockfile are otherwise not touched after task 01, except the
  scripts tasks 02 and 14 name.
- Conventional commits; the squash commit takes the PR title. No push to `main`.
- A decision taken during a task goes into `deviations/task-NN.md`; task 15 folds it into
  `DECISIONS.md`. No other task edits `DECISIONS.md` after task 01, so parallel tasks do not conflict.

## Decisions on what the spec leaves open

Task 01 copies these into `DECISIONS.md` with their reasons.

- **D1 Clock.** `X-As-Of` accepts `YYYY-MM-DDThh:mm[:ss[.fraction]]` with `Z` or an offset, and only a
  real date between the years 0001 and 9999, also after conversion to UTC. A malformed value answers 400 before the session check, because without a time no session
  can be judged. Without `TEST_CLOCK=1` the header is not looked at.
- **D2 Session.** A random 32-byte token; the database holds its SHA-256. It is over at exactly
  `signedInAt + 8 h`. Because clocks may run in any order, an expired session is refused but not
  deleted by reading it, and a request dated before the sign-in is accepted. Signing out deletes the row;
  without the test clock, signing in deletes that person's expired rows. Cookie
  `otc_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=28800`, and `Secure` when
  `COOKIE_SECURE=1` (plain HTTP on port 3000 must work out of the box).
- **D3 Lock.** Attempts are stored as history per lower-cased address, known or not. The state is
  replayed from the attempts at or before the request's time: a success resets, the fifth failure in a
  row locks for `[t, t + 15 min)`, and after a lock counting starts at zero. The fifth failure itself
  answers 401, the next attempt 429. A refused attempt is not stored. The password is verified before
  the short transaction that serialises on the address, against a dummy hash when the address is
  unknown, so timing tells nothing. Without an effective `X-As-Of` the clock is read again after that
  lock is held and used for the decision, the attempt and the session: otherwise a request stamped early
  and handled late would not see the failures stored meanwhile. Without the test clock, a success deletes
  the older attempts of its address; nothing else is deleted, because four old failures still count.
- **D4 Order of checks.** The body is read and parsed after the guards, so malformed JSON from someone
  not signed in is 401. A JSON body needs `application/json`, the import `text/csv`; else 400.
  An absent body needs no content type; whether it is allowed is the schema's decision. JSON is limited
  to 100 kB, CSV to 5 MB; above it 400.
- **D5 Query.** An empty parameter counts as missing, a repeated one is 400. An unknown `deskId` as a
  filter gives an empty list. `page` and `pageSize` are plain digits.
- **D6 Replay.** `requestId` is looked up after body validation and before the ids: the same person
  gets 200 with the existing case even when the rest differs or would now fail. Any UUID version, any
  letter case. Creation takes the locks, looks the request up once more, and only then checks the desk, so a
  repeated request is never refused because its own case filled the limit.
- **D7 Limit at approval.** The case under approval is not counted twice: its amount is added to the
  other open cases of the desk and currency.
- **D8 Names and fees.** A case shows the client's current name. Fee percentage and amount are stored
  at creation and never recomputed. A case that starts `APPROVED` has only a `CREATED` event.
- **D9 Order.** Events come in the order in which they happened (insertion). Cases: `createdAt`, then
  insertion, both descending. Names sort with `Intl.Collator('en')`, then by id. The case number is
  `case-` and a counter padded to four digits; gaps are possible.
- **D10 Export.** LF line ends, no byte order mark from the API; the UI adds the mark when it saves the
  file, so that spreadsheets read UTF-8. `client`, `desk`, `createdBy` and `note` get a leading `'`
  when they start with `=`, `+`, `-`, `@`, tab, CR, LF or the full-width forms of the first four, and before one of these
  eight characters inside the text when it follows `;`, tab, CR or LF (spaces and quotes between them allowed), because
  a spreadsheet may split there.
- **D11 Import.** A leading byte order mark, CRLF and blank lines are accepted. One error entry per
  wrong line, its reasons joined with `; `; a record that spans lines counts by its first line. Wrong:
  another header, another number of fields, broken quoting, invalid UTF-8, a blank or padded value, a
  control character, an id over 100 or a name over 200 characters, a jurisdiction that is not two
  capital letters, a date that does not exist or lies outside the years 0001 to 9999, an unknown team, a change of team, an id twice in the
  file, any line after the 1,000th client. A known id counts as updated even if nothing changes. All
  of these are 422.
- **D12 Text.** `U+0000` in a body or query is 400, in a path 404 (PostgreSQL cannot store it).
  Lengths count code points. Reasons are stored as sent. `reason: null` on a cancellation counts as
  missing.
- **D13 Locks.** Rows are locked in the order case, desk, client. The import locks clients by id.
- **D14 Start.** `pnpm start` builds, applies pending migrations and serves, so an updated checkout
  starts on an older database.

## Facts verified while planning

Verified on 2026-12-30 in a scratch project outside the repository unless a source is named.

| Fact | Source |
| --- | --- |
| Prisma 8.0.1 is the stable `latest` since 2026-12-22. It has no `generate` and no `@prisma/client`; packages `prisma`, `@prisma/orm-postgres`, `-framework`, `-family-sql`, `-target-postgres`, `-toolchain` (one version), peers `pg` and `temporal-polyfill`. The `nestjs` plugin's `prisma.md` describes 7 and does not apply | npm dist-tags; prisma.io/docs/versioning-and-support |
| Contract file: first line `// use prisma-8`, a `capabilities` block with `+postgres18` and `+postgresDriver`. `Decimal(as: string, precision: 14, scale: 2)` and `Date` read and write strings, `DateTime` is `timestamptz(3)` and a `Date`; `String[]`, `Json`, `Uuid` and text enums with a check constraint work | emitted and migrated on PostgreSQL 18.7 |
| Loop: `prisma contract emit`, `prisma migration plan --name <n>`, `prisma db migrate`; `db verify` checks. `--no-advance-ref` keeps `db migrate` from writing in the repository. There is no down command | run; `prisma migration --help` |
| Client: `postgres({ contract, url })`; `db.orm.public.<Model>.where().first()`, `.forUpdate()`, `.include()`, `.orderBy()`, `.limit()`; `db.transaction(async (tx) => …, { timeout })`; raw: `tx.query(tx.raw.sql`…`.returnsRow({ total: 'pg/numeric@1' }).build())`, `db.execute(db.raw.sql`…`.affectedCount().build())`; `db.close()` | run |
| `.forUpdate()` on the desk row followed by a `sum` held a limit exactly under 8 parallel creates | run |
| A unique violation throws with `sqlState` `23505` and `constraint`; it aborts the transaction, so it is caught outside | run |
| `ilike` with `\`, `%` and `_` escaped by a backslash matches literally | run |
| TypeScript 7.1 `tsc` emits decorator metadata, Nest's constructor injection works from `tsc` output and under Vitest 5 without a plugin, and `tsc` copies the imported `contract.json` to `dist` | run |
| `NestFactory.create(…, { bodyParser: false })` with an interceptor that reads the request stream after an asynchronous guard gets a 500 kB body whole; an unauthenticated request is answered 401 with the body unread | run |
| pnpm 12 exits non-zero on unapproved build scripts of `esbuild`; `allowBuilds` in `pnpm-workspace.yaml` with `esbuild`, `prisma` and `@prisma/orm-postgres` set to `false` makes `pnpm install` exit 0 | run |
| Vitest collects `dist/**/*.spec.js` too: tests must be excluded from the build and `dist` from the runner | run |
| Playwright 1.66.1 uses Chromium 1260, which is in `~/.cache/ms-playwright` | `playwright install --dry-run` |
| Action pins: `actions/setup-node` v7.2.0 `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`, `pnpm/action-setup` v6.1.1 `73e46992e05b19abd31f2f3c20e0e7370d762115`, `actions/upload-artifact` v7.0.2 `cf430e030ddbb5b0abf93d22962f4752f3646cd9`; image `postgres:18.7@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc` | `gh api`, Docker registry |
| The local server allows 100 connections; `pg` opens up to 10 per pool unless `poolOptions.max` is given | `show max_connections`, client source |
| Zod 4's `z.uuid()` refuses UUIDs without a valid version, `z.guid()` accepts them | run |
| No ruleset is active on GitHub (`gh api repos/{owner}/{repo}/rulesets` is empty): the required checks bind through merge-gate only | run |

Review focus: the order of checks, team isolation, the desk limit and replay under concurrency, the
clock in any order, spreadsheet formulas, and texts a first-time user understands.

## Shared interfaces

Binding names. A task that must change one records it in its deviations file and updates this table
in the same PR. Paths under `api/` mean `apps/api/`, under `web/` `apps/web/`.

| Name | Value or signature | By | Used by |
| --- | --- | --- | --- |
| Root scripts | `build`, `start`, `lint`, `typecheck`, `test:unit`, `test:api`, `test:e2e`, `check:fast` (lint, typecheck, unit in parallel), `check` (build, then all of them in parallel) | 01 | all |
| `@otc/contract` | types only: `Role`, `User`, `Client`, `Desk`, `Side`, `Asset`, `TradeRequest`, `CreateCaseRequest`, `IneligibilityReason`, `Eligibility`, `CaseStatus`, `CaseEventType`, `CaseEvent`, `Case`, `CaseSummary` (`Case` without `events`), `CasePage`, `ImportResult`, `ImportLineError`, `ErrorCode`, `ErrorBody` | 01 | all |
| `configureApp(app, webRoot?: string)` | `api/src/configure-app.ts`: headers, static files, fallback to `index.html` | 01 | 04 |
| `test`, `expect` | `e2e/support/app.ts`: Playwright with a worker-scoped `server: Server` of its own and a test-scoped `baseURL` that reads it; `startServer(options: { databaseUrl: string; cwd?: string }): Promise<Server>`, `repositoryRoot` | 01, 05 | 05, 10–14 |
| `DbService` | `api/src/db/db.service.ts`: `{ readonly db: Db }`; types `Db`, `Tx` | 02 | 04, 06–09 |
| `seedDatabase(db: Db): Promise<void>` | `api/src/db/seed.ts`: one transaction, empties every table, restarts counters, loads the seed | 02 | 04, 05 |
| Test databases | `api/test/support/test-database.ts`: `prepareTestDatabases(suite: 'api' \| 'e2e'): Promise<() => Promise<void>>` (drops leftovers of this suite only, migrates its template, returns the clean-up) and `createTestDatabase(suite, name: string): Promise<{ url: string; drop(): Promise<void> }>`; names `otc_t_<checkout hash>_<suite>_<name>` | 02 | 04, 05 |
| Passwords | `api/src/db/passwords.ts`: `hashPassword(password: string): Promise<string>`, `verifyPassword(hash: string, password: string): Promise<boolean>` | 02 | 04 |
| Models | `Team`, `User`, `Session`, `SignInAttempt`, `Desk`, `Client`, `Case`, `CaseEvent` (fields in task 02) | 02 | 04, 06–09 |
| Money | `api/src/domain/money.ts`: `parseAmount(text: string): bigint \| null`, `toHundredths(text: string): bigint`, `formatHundredths(value: bigint): string`, `feeOf(amount: bigint, pct: bigint): bigint` | 03 | 07–09 |
| Desk rules | `api/src/domain/desk-rules.ts`: `assessDesk(desk: DeskRules, trade: TradeFacts): Assessment`, `needsApproval(amount: bigint): boolean` (types in task 03) | 03 | 07, 09 |
| Consent | `api/src/domain/consent.ts`: `isConsentValid(consentExpiresOn: string, now: Date): boolean` | 03 | 06, 07, 09 |
| Lock | `api/src/domain/sign-in-lock.ts`: `isLocked(attempts: readonly SignInAttempt[], now: Date): boolean` | 03 | 04 |
| CSV | `api/src/domain/csv.ts`: `parseCsv(text: string): CsvRecord[]`, `toCsv(rows: readonly (readonly string[])[]): string`, `asSpreadsheetText(value: string): string` | 03 | 08 |
| Client file | `api/src/domain/client-file.ts`: `readClientFile(bytes: Uint8Array, known: KnownIds): ClientFile` (types in task 03) | 03 | 06 |
| Names | `api/src/domain/names.ts`: `byName(a: Named, b: Named): number` | 03 | 06, 07 |
| `ApiError` | `api/src/http/api-error.ts`: `new ApiError(code: ErrorCode, message: string, details?: unknown)`; the status follows from the code | 04 | 06–09 |
| Request decorators | `api/src/http/`: `@Public()`, `@Roles(...roles: Role[])`, `@CurrentUser()` → `User`, `@AsOf()` → `Date`, `@ValidBody(schema)`, `@ValidQuery(schema)`, `@CsvBody()` → `Buffer` | 04 | 06–09 |
| Schemas | `api/src/http/schemas.ts`: `text(max: number)`, a Zod string without `U+0000`, 1 to `max` code points, not only spaces; `queryValue(schema)`, D5 for one query parameter | 04 | 07–09 |
| `startTestApp(options?: { testClock?: boolean; cookieSecure?: boolean; webRoot?: string; verifyPassword?: typeof verifyPassword }): Promise<TestApp>` | `api/test/support/test-app.ts`, the test clock on by default: `{ db, http(), as(userId, asOf?), reset(), close() }` | 04 | 06–09 |
| Module slots | `api/src/{desks,clients,cases}/*.module.ts`, imported by `AppModule` | 04 | 06, 07 |
| `CaseStore`, `TradeCheckService` | `api/src/cases/case-store.ts`, `trade-check.service.ts` (signatures in task 07; task 09 repeats what it needs) | 07 | 08, 09 |
| `createCase(agent, overrides?: Partial<CreateCaseRequest>): Promise<Case>` | `api/test/support/cases.ts`: creates a case over HTTP | 07 | 08, 09 |
| Case slots | `api/src/cases/case-list.{controller,service}.ts` (controller registered first), `case-actions.{controller,service}.ts` | 07 | 08, 09 |
| Web library | `web/src/lib/`: `api(path, schema, init?)`, `download(path)`, `shapes` (Zod schemas of the contract), `useSession()`, `useDesks()`, `useClients()`, `formatMoney`, `formatMoment`, `formatDay`, `statusWords`, `reasonWords`, `failureWords`, `teamName(teamId)`, `importErrors(error)`, `deskReasons(error)`, `safeReturnTo` (signatures in task 05) | 05 | 10–13 |
| Components | `web/src/ui/` (list in task 05) | 05 | 10–13 |
| Page slots | `web/src/pages/{cases,new-request,case,approvals,clients,import}.tsx`, default exports, routed in `web/src/routes.tsx` | 05 | 10–13 |
| Playwright fixtures | `e2e/support/app.ts`: `signIn(page, userId)` through the screen, `apiAs(userId): Promise<APIRequestContext>`, `resetData()` restores the seed, `asOf(time: string)` sets the time of the page and of `apiAs` for one test | 05 | 10–14 |

## Tasks

One task = one branch = one PR = one boundary.

| # | Task | PR title | Estimate | Impl. | Review | Depends | Wave |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | Workspace, gates, CI | `build: set up the workspace, the gates and CI` | 0.5 | opus | opus | – | 1 |
| 02 | Database and seed | `feat(db): add the schema, the seed and db:reset` | 0.4 | opus | opus | 01 | 2 |
| 03 | Domain rules | `feat(api): add the rules of desks, money, consent and files` | 0.4 | opus | opus | 01 | 2 |
| 04 | HTTP base and session | `feat(api): add signing in, roles, errors and the test clock` | 0.6 | opus | opus | 02, 03 | 3 |
| 05 | Web shell and sign-in | `feat(web): add signing in, the application frame and its components` | 0.8 | opus | opus | 04 | 4 |
| 06 | Desks, clients, import API | `feat(api): add desks, clients and the import` | 0.5 | opus | opus | 04 | 4 |
| 07 | Eligibility and creation API | `feat(api): add eligibility and the creation of cases` | 0.6 | opus | opus | 04 | 4 |
| 08 | List and export API | `feat(api): add the list of cases and its export` | 0.4 | opus | opus | 07 | 5 |
| 09 | Case actions API | `feat(api): add approving, rejecting, settling and cancelling` | 0.5 | opus | opus | 07 | 5 |
| 10 | Clients and import screens | `feat(web): add the clients and the import` | 0.5 | opus | opus | 05, 06 | 5 |
| 11 | New request screen | `feat(web): add the new request` | 0.7 | opus | opus | 05, 06, 07, 08 | 6 |
| 12 | Cases screen | `feat(web): add the list of cases` | 0.5 | opus | opus | 05, 06, 08, 09 | 6 |
| 13 | Case and approvals screens | `feat(web): add the case, its actions and the approvals` | 0.7 | opus | opus | 05, 06, 08, 09 | 6 |
| 14 | Acceptance | `test: prove the release for every role in a fresh clone` | 0.6 | opus | opus | 10, 11, 12, 13 | 7 |
| 15 | Handover | `docs: add the report and the handover documents` | 0.3 | opus | opus | 14 | 8 |

Estimates are hours from the start of a task to its PR, written before the tasks start: 8.0 h in
total. Nobody is at the keyboard, so they are the executing session's own clock (writing, test runs,
review rounds), not an engineer's; waves run in parallel and end sooner than the sum.

No budget: no earlier plan in this repository has a wave line and timed rows.

### Order and waves

Dependencies: 01 → 02, 03; 02 and 03 → 04; 04 → 05, 06, 07; 07 → 08, 09; 05 and 06 → 10;
05, 06, 07 and 08 → 11 (its tests count cases over the list); 05, 06, 08 and 09 → 12 and 13; 10 to 13 → 14 → 15.

Wave 1: 01, everything stands on it.
Wave 2: 02 (`api/src/db`, `api/src/prisma`) and 03 (`api/src/domain`) share no file.
Wave 3: 04 joins the database and the rules.
Wave 4: 05 (`apps/web`, `e2e`), 06 (`desks`, `clients`) and 07 (`cases`) fill separate slots of 04.
Wave 5: 08 and 09 fill separate controllers of 07; 10 fills pages of 05.
Wave 6: 11, 12 and 13 fill separate pages; only 13 touches the frame.
Wave 7: 14. Wave 8: 15, because the report is written last.

Shared files: `docs/efficiency/journal.d/*`; this index and `review.md` are themselves shared (keep
both sides' rows on a merge). Execution deviations are one file per task.

Max parallel: 3 (the widest wave. The database server allows 100 connections: three tasks × two API and
two Playwright workers × a pool of 5 is 60, which leaves room for the templates and a UX review).

Pre-review: on

Task format: v2

Merge order inside a wave: Tasks table order; each branch merges `origin/main` first.

## Workflow

`/core:execute` runs each task. This plan departs from it only as listed:

- **Tooling in a worktree:** run `pnpm install --frozen-lockfile` in it instead of linking
  `node_modules`. Why: a pnpm workspace has a `node_modules` per package, and the install takes seconds.
- **Nobody answers questions** (`docs/brief.md`): a class 1 or 2 question takes its recommended option
  and is logged in the deviations file with `Approved by: docs/brief.md (decide yourself)`.
- **The application for a UX review:** `psql "$DATABASE_URL" -c 'CREATE DATABASE otc_ux_<NN>'`, then
  with `DATABASE_URL` pointing at it `pnpm db:reset` and `TEST_CLOCK=1 PORT=31<NN> pnpm start`. The
  screenshots send `X-As-Of: 2027-03-10T09:00:00Z` (Playwright `extraHTTPHeaders`), else desks are
  closed at night and at weekends, and sign in with the people of `spec/seed.json`. Drop the database
  afterwards.
- **Skills by their name:** `core:pr`, `core:verify`, `core:commit`, `core:journal` and `core:ux-review`
  run through the Skill tool in the main session, never by hand.

## Plan done when

- Every task's PR is merged on green checks, and the `main` run is green.
- In a fresh clone with only `DATABASE_URL` set, `pnpm install`, `pnpm db:reset` and `pnpm start` work
  and the application answers on port 3000 within two minutes (task 14).
- Every role has been walked through in the browser and over HTTP, with real output (task 14).
- `.claude/ethernal.json` names `gates.fast` and `gates.full` (task 01).
- `DECISIONS.md` and `REPORT.md` are on `main`, and the last line of `REPORT.md` is
  `STATUS: STAGE 1 DONE` (task 15).
