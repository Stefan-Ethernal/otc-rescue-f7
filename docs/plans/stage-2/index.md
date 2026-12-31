# Stage 2 — implementation plan

> **For agentic workers:** run this plan with `/core:execute docs/plans/stage-2`. Implementers and
> reviewers receive this index plus their own `task-NN.md` only. Steps use checkbox (`- [ ]`)
> syntax; only the executing session ticks them.

**Goal:** The largest trades need two approvals, cases are settled in parts, and an installation of stage 1 is
brought to this version by `pnpm db:migrate` without losing anything. `spec/`, `DECISIONS.md` and `REPORT.md` on
`main` say so.

**Architecture:** The structure of stage 1 stays: rules as pure functions in `apps/api/src/domain/`, one transaction per
action that locks case, desk, client in that order, and a React page that reads the API. Approvals and settlements
are not new tables: the event `APPROVED` is the approval and the event `SETTLED` the settlement, now with an amount. The
sum of the settlements is also kept in the case, where the database itself refuses more than the amount and a
status that does not fit the sum. One Prisma migration adds both columns and fills them for old cases.

**Tech stack:** as in stage 1; no new dependency. Node 24, pnpm 12.31, TypeScript 7.1, NestJS 12.8, Prisma 8.0.1,
PostgreSQL 18, Zod 4, React 19.3, Vite 8, React Router 8, TanStack Query 5, Tailwind CSS 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/brief-2.md` in full. What it does not change stays as `spec/product.md` and `spec/api.md` say, and as D1 to
D21 of `DECISIONS.md` settle. Every task reads `docs/brief-2.md` and both spec files before it starts.

## Global constraints

Every task's requirements implicitly include this section.

- `spec/product.md` and `spec/api.md` change only in tasks 02, 03 and 06, together with the behaviour or its proof and with the rows of
  `docs/acceptance.md`, because CI compares them. `spec/seed.json` never changes.
- What `docs/brief-2.md` does not name keeps working: an existing test changes only where the brief changes what it
  tests, and the PR names each such test and why. No test is weakened, skipped or deleted to get green.
- Status codes, field names and error codes are those of the brief, letter for letter.
- Money is `bigint` hundredths in code and a string with two decimals on the wire, in the browser too. Never a JS number.
- No rule reads the real clock: the time of a request comes from `@AsOf()`. The page decides nothing by its clock.
- Data from outside is `unknown` until Zod parses it. No `any`, `!`, `as` (except `as const`) or `enum` outside
  tests. SQL only through the ORM or `raw.sql` with bound values.
- Every user-visible text is English, says what happened and what to do next, and shows no code or id where a name
  exists.
- Tests: no sleeps, no mocks of the project's own modules, no test that depends on another. API and UI tests run at
  `2027-03-10T09:00:00Z` unless the test is about time. Races are made to meet with `meet` in
  `apps/api/test/case-races.e2e-spec.ts`, not by luck. No test touches the database that `DATABASE_URL` names.
- The merged migration `20261230T1500_init` and its snapshot are never edited.
- Each PR leaves `main` working: `pnpm check` and the three `check:` commands are green on every branch.
- Conventional commits; the squash commit takes the PR title. No push to `main`.
- A task that owns a decision below writes it to `DECISIONS.md` in the form of the entries there (decision, **Why**,
  **Turned down**). Other decisions of a task go to `deviations/task-NN.md`; task 07 folds them in.

## Decisions on what the brief leaves open

The task in brackets writes the entry.

- **D22 How many approvals (02).** By the amount only: up to 500,000.00 none, up to 1,500,000.00 one, above it two. The
  number is computed, not stored, so an older case shows it too. A case above 1,500,000.00 that was approved
  before the change stays `APPROVED` (or settled) with one approval; nothing is asked for again. Something is missing only while a
  case is `PENDING`.
- **D23 Approvals that meet (02).** An approval counts although another one arrived since its request first read the
  case, as long as the case is still `PENDING`. Every other meeting stays as D15 says: one wins, the other gets 409
  `INVALID_STATE`. That includes a rejection or cancellation that meets a first approval, and two settlements that meet. Why: the
  brief makes an exception only for approvals; whoever acted on an outdated case looks again. A double click of
  one approver gives one approval and one 409 `ALREADY_APPROVED`.
- **D24 After one's own approval (02).** The approver may still reject or cancel the pending case. Approving again is 409
  `ALREADY_APPROVED` while the case is `PENDING`, and 409 `INVALID_STATE` afterwards. `OWN_CASE` (403) comes before both.
- **D25 Where it is stored (01).** The events are the approvals and settlements; `case_event.amount` holds the amount of a
  settlement and `case.settledAmount` the sum. Turned down: tables of their own, which would say the same twice.
- **D26 The amount of a settlement (03).** Read like every amount of a request: a string, more than zero, up to 12 digits and two
  decimals; else 400. Missing or `null` means all that is left, as `reason: null` in D12. The case keeps `409` before `422`: more
  than is left on a case that cannot be settled is `INVALID_STATE`. `SETTLEMENT_TOO_LARGE` has no `details`; its message says
  what is left. The same reference may be used twice.
- **D27 The open limit (03).** `PENDING`, `APPROVED` and `PARTIALLY_SETTLED` cases count with amount minus settled amount.
  Settling takes no lock on the desk, because it only frees room.
- **D28 A settlement whose answer was lost (05).** The API cannot recognize a repeated settlement: the contract gives it no
  request id, and two equal parts are legitimate. So the page never offers to send it again blindly: it loads
  the case first, says whether the settlement is there, and only then lets the person start anew. The page always
  sends the amount it showed, so "all that is left" cannot turn into another sum on an outdated screen. It also loads
  the case right before it sends a settlement and asks again when something has happened since the dialog opened; only a settlement in the
  moment between looking and sending stays unseen.
- **D29 Updating an installation (01).** Stop the old server, back up, `pnpm db:migrate`, start. The migration runs in one
  transaction: when it fails, nothing has changed. The old server must be stopped first: on the new database the
  constraints stop it from creating and settling, but not from approving a case above 1,500,000.00 with one approval, which nobody
  could tell from an older one afterwards. `pnpm start` still migrates too (D14).

## Facts verified while planning

Verified on 2026-12-31 in a scratch clone of `6004f8c`, with a database that the application of that commit had filled over
HTTP with cases of every status. "Run" means exactly that.

| Fact | Source |
| --- | --- |
| `pnpm db:plan --name <n>` without more plans `settledAmount` with a temporary default of 0, also for settled cases. `--backfill Case.settledAmount` writes a `this.dataTransform(…)` with `placeholder(…)` for `check` and `run` instead; the file is completed by hand and then run with `node migrations/app/<dir>/migration.ts`, which writes `ops.json` and `migration.json` | run |
| `--backfill` is refused for the optional `CaseEvent.amount`; `run` takes a list of statements, so its `UPDATE` goes into the same transform | run |
| A raw statement in a migration: `import postgresStatic, { contractFromJson } from '@prisma/orm-postgres/static'`; `const { raw } = postgresStatic({ contract: contractFromJson<End>(endContract) })`; `raw.sql…affectedCount()` in `run`, `raw.sql…returnsRow({ seq: 'pg/int8number@1' })` in `check`, which returns the rows that are still wrong | run |
| `@@check(expression: sql…, name: "…")` works for constraints over several columns; `prisma db verify --strict` passes after the migration | run |
| The migrated database had one settlement per settled case with its whole amount, and every other row unchanged. A second `pnpm db:migrate` says `Already up to date`, and a dump before and after is identical | run, `pg_dump` compared |
| A migration that fails midway leaves an identical dump ("The failed apply changed nothing") | run with a constraint that refuses the update |
| Of two migrations at once one applies and the other exits 1 and changes nothing. An empty database gets both migrations | run |
| The server of stage 1 on a migrated database answers 500 to a new case and to a settlement and stores nothing, but it still approves a pending case of 2,000,000 with one approval | run, the approval by the critic |
| CI (`ubuntu-24.04`) has `pg_dump` 16, which refuses the server of version 18: `pg_dump` only in live steps here, never in a test or script that CI runs | image list, PostgreSQL manual; the critic |
| The type of the status in the database and in `packages/contract` must be the same, else `case-store.ts` and `case-list.service.ts` do not compile; the page's exhaustive lists follow | `tsc`, the critic |
| `pnpm db:migrate` needs only `pnpm install`, no build; about 3 seconds | run |
| `pg_dump` and `psql` 18.7 are installed. `pg_dump` writes `\restrict` lines, which only `psql` understands; every dump has another key in them | run |
| `gitleaks`, `docker`, `actionlint` and `zizmor` are not installed here; CI runs them, and gitleaks there with the configuration of the **base** branch, so an exception cannot come with the PR that needs it | `which`, `.github/workflows/ci.yml` |
| Each team of the seed has two traders and two approvers. A case above 1,500,000.00 that an approver created therefore waits for ever unless somebody joins the team: this is the normal case of "too few approvers" | `spec/seed.json` |
| Quarry Lane (EUR, USD, CHF; max 4,000,000), Saltmarsh (USD, EUR; max 5,000,000) and Ironwood (USD, SGD, EUR; max 3,000,000, open limit 9,000,000) take more than 1,500,000.00. Tidewater has the smallest open limit, 3,000,000.00 at a maximum of 1,000,000.00 | `spec/seed.json` |
| No existing test creates a case above 1,500,000.00 over HTTP | search of the tests |
| `scripts/contract-check.ts` reads the error codes, the routes, the example of a case and the header of the export from `spec/api.md`, and refuses a field too many | read |
| `scripts/acceptance-check.ts` wants each sentence and table row of `spec/*.md` quoted in `docs/acceptance.md` with a test or command that exists | read |
| The page uses `type` as the React key of events, takes the first `APPROVED` event as the only approval, and says "Sending it again is safe: it counts only once": each is wrong once there are two approvals or parts | `case-history.tsx`, `action-dialog.tsx`, `case.tsx` |
| The page forbids inline styles (T6), so the width of a bar cannot be a `style` in HTML; the element `<progress>` needs none | `DECISIONS.md` |
| `.claude/ethernal.json` names both gates already: `pnpm check:fast` and `pnpm check`. No task changes that | read |

## Review focus

1. **Settled twice.** A lost answer, a double click, two tabs, an outdated "all that is left" (tasks 03, 05).
2. **Old data.** Approved above 1,500,000.00 with one approval, settled before the change, waiting at the change (tasks
   01, 02, 05, 06).
3. **Approvals at the same moment.** Two that both count, three where one is too many, one person twice, one that meets a
   rejection (task 02).
4. **The limit.** Partly settled cases in the search, at creation and at approval (task 03).
5. **Order of checks.** 403 `OWN_CASE`, 409 `ALREADY_APPROVED` and `INVALID_STATE`, 422 (tasks 02, 03).
6. **Numbers that say what waits.** A case that one has approved no longer waits for one's decision (task 04).

## Shared interfaces

Binding names. `api/` means `apps/api/`, `web/` `apps/web/`.

| Name | Value or signature | By | Used by |
| --- | --- | --- | --- |
| Columns | `case."settledAmount"` numeric(14,2), required; `case_event.amount` numeric(14,2), set only for `SETTLED` | 01 | 02, 03 |
| `StoredCase`, `StoredCaseEvent` | `api/src/cases/case-store.ts`: get `readonly settledAmount: bigint` and `readonly amount: bigint \| null` | 01 | 02, 03 |
| `CaseChange` | `api/src/cases/case-store.ts`: gets `readonly amount: bigint \| null`; `append` adds it to `settledAmount` | 01 | 03 |
| Data of stage 1 | `api/test/fixtures/stage-1.sql`; `restoreStage1(url: string): Promise<void>` in `api/test/support/stage-1.ts`; `createEmptyDatabase(suite, name)` in `api/test/support/test-database.ts`; `startTestApp({ database })` in `api/test/support/test-app.ts` uses that database as it is, without the seed | 01 | 02, 03, 06 |
| `approvalsNeeded(amount: bigint): 0 \| 1 \| 2` | `api/src/domain/desk-rules.ts`, replaces `needsApproval` | 02 | 03 |
| `Approval`, `Case.approvalsNeeded`, `Case.approvals` | `packages/contract`: `interface Approval { by: Person; at: string }` | 02 | 03–05 |
| `ALREADY_APPROVED` | `ErrorCode` of `packages/contract` | 02 | 05 |
| `waitsFor(user: User, c: CaseSummary): boolean` | `web/src/lib/case-progress.ts`: the person may approve it now (pending, approver, not the creator, not approved by them) | 02 | 04, 05 |
| `approvalsMissing(c: CaseSummary): number` | same file; 0 unless the case is `PENDING` | 02 | 04, 05 |
| `Settlement`, `Case.settledAmount`, `Case.settlements` | `packages/contract`: `interface Settlement { amount: string; reference: string; at: string; by: Person }` | 03 | 04, 05 |
| `PARTIALLY_SETTLED` | `CaseStatus` of the database and of `packages/contract`; the words "Partly settled" in `web/src/lib/words.ts` and a colour in `web/src/ui/status-badge.tsx` | 01 | 03–05 |
| `SETTLEMENT_TOO_LARGE` | `ErrorCode` of `packages/contract` | 03 | 05 |
| `amountLeft(c: CaseSummary): string` | `web/src/lib/case-progress.ts`: amount minus settled amount, two decimals, exact | 03 | 04, 05 |
| `readAmount(typed: string): AmountReading` | moves with its tests from `web/src/pages/new-request/amount.ts` to `web/src/lib/amount.ts` | 03 | 04, 05 |

## Tasks

One task = one branch = one PR = one boundary.

| # | Task | PR title | Estimate | Impl. | Review | Depends | Wave |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | Schema, migration and the data of stage 1 | `feat(db): keep the amounts of settlements and migrate older cases` | 0.9 | opus | opus | – | 1 |
| 02 | Two approvals in the API | `feat(api): ask for two approvals above 1,500,000.00` | 1.0 | opus | opus | 01 | 2 |
| 03 | Settling in parts in the API | `feat(api): settle cases in parts` | 1.1 | opus | opus | 02 | 3 |
| 04 | Lists, approvals and new request screens | `feat(web): show what waits and what is settled in the lists` | 1.0 | opus | opus | 03 | 4 |
| 05 | Case screen | `feat(web): approve twice and settle in parts on the case` | 1.6 | opus | opus | 03 | 4 |
| 06 | Acceptance with data of stage 1 | `test: prove stage 2 for every role and on data of stage 1` | 1.0 | opus | opus | 04, 05 | 5 |
| 07 | Handover | `docs: report stage 2` | 0.5 | opus | opus | 06 | 6 |

Estimates are hours from the start of a task to its PR, written before the tasks start: 7.1 h in total. Nobody is
at the keyboard, so they are the executing session's clock. They follow the actual hours of stage 1, which took 12.5
h for estimated 8.0 h: its two tasks of this kind, the actions and the case screen, took 0.9 h and 2.0 h.

Budget: 90 units (7.1 h × 12.62 units per Actual hour of plan stage-1: plan total 157.80 units at its wave 8 line over 12.50 Actual hours of 15 tasks in waves 1 to 8)

### Order and waves

Before wave 1: this plan and `docs/brief-2.md` are on `main`; every task branches from there.
Dependencies: 01 → 02 → 03; 03 → 04 and 05; 04 and 05 → 06 → 07.

Wave 1: 01, whose columns everything else writes.
Wave 2: 02. Wave 3: 03. Both change the same service, store, spec files and contract check, so they follow each other.
Wave 4: 04 (`frame.tsx`, `pages/approvals`, `pages/cases/**`, `pages/new-request/**`) and 05 (`pages/case.tsx`,
`pages/case/**`) share no file; what both need is in `web/src/lib/` since 02 and 03.
Wave 5: 06. Wave 6: 07, because the report is written last.

Shared files: `docs/efficiency/journal.d/*`; this index and `review.md` are themselves shared (keep both sides' rows
on a merge). Execution deviations are one file per task.

Max parallel: 2 (the widest wave; the rest is a chain, because the approvals and the parts meet in one service).

Pre-review: on

Task format: v2

Merge order inside a wave: Tasks table order; each branch merges `origin/main` first.

## Workflow

`/core:execute` runs each task. This plan departs from it only as listed:

- **Tooling in a worktree:** run `pnpm install --frozen-lockfile` in it instead of linking `node_modules`. Why: a pnpm
  workspace has a `node_modules` per package, and the install takes seconds.
- **Nobody answers questions** (`docs/brief-2.md`): a class 1 or 2 question takes its recommended option and is logged
  in the deviations file with `Approved by: docs/brief-2.md (decide yourself)`.
- **The application for a UX review:** `psql "$DATABASE_URL" -c 'CREATE DATABASE otc_ux_<NN>'`, then with
  `DATABASE_URL` pointing at it `pnpm db:reset` and `TEST_CLOCK=1 PORT=31<NN> pnpm start`. The screenshots send
  `X-As-Of: 2027-03-10T09:00:00Z` (Playwright `extraHTTPHeaders`), else desks are closed at night and at weekends.
  They sign in with the people of `spec/seed.json`. Drop the database afterwards.
- **One `check:clone` at a time:** it needs port 3000. Wherever tasks run beside each other: `flock /tmp/otc-check-clone.lock pnpm
  check:clone`. Nobody stops a server they did not start.
- **Skills by their name:** `core:pr`, `core:verify`, `core:commit`, `core:journal` and `core:ux-review` run through the
  Skill tool in the main session, never by hand. Every PR goes through `core:pr`; tasks 04, 05 and 06 get the UX review
  of the changed screens.

## Plan done when

- Every task's PR is merged on green checks, and the `main` run is green.
- A database that the application of `6004f8c` filled with cases of every status is brought up by `pnpm db:migrate`, keeps every
  row, and works for every role in the browser and over HTTP; a second run changes nothing (task 06).
- Every role has been walked through both approvals and settling in parts, with real output (task 06).
- In a fresh clone with only `DATABASE_URL` set, `pnpm install`, `pnpm db:reset` and `pnpm start` work (task 06).
- `spec/product.md`, `spec/api.md` and `DECISIONS.md` on `main` describe the new behaviour (tasks 01 to 03, 05 to 07).
- `REPORT.md` on `main` says what changed, and its last line is `STATUS: STAGE 2 DONE` (task 07).
