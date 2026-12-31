# Stage 3 — implementation plan

> **For agentic workers:** run this plan with `/core:execute docs/plans/stage-3`. Implementers and
> reviewers receive this index plus their own `task-NN.md` only. Steps use checkbox (`- [ ]`)
> syntax; only the executing session ticks them.

**Goal:** Files with semicolons import, the search finds names without their accents, a refusal for the open limit says whose
cases count, and a case has an owner who can hand it over. The three reports are answered in `ANSWERS.md`; `spec/`,
`DECISIONS.md` and `REPORT.md` on `main` say what changed.

**Architecture:** The structure stays: rules as pure functions in `apps/api/src/domain/`, one transaction per action that locks
the case first, a React page that reads the API. The owner is a column of the case. A handover is an event `HANDED_OVER` that
also stores who received the case, so the events tell everybody who has ever owned it, beginning with the creator. One Prisma
migration adds both columns and makes the creator the owner of every older case.

**Tech stack:** as in stage 2; no new dependency and no PostgreSQL extension. Node 24, pnpm 12.31, TypeScript 7.1, NestJS 12.8,
Prisma 8.0.1, PostgreSQL 18, Zod 4, React 19.3, Vite 8, React Router 8, TanStack Query 5, Tailwind CSS 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/brief-3.md` in full. What it does not change stays as `spec/product.md` and `spec/api.md` say, and as D1 to D30 of
`DECISIONS.md` settle. Every task reads the brief and both spec files before it starts.

## Global constraints

Every task's requirements implicitly include this section.

- `spec/product.md` and `spec/api.md` change only in tasks 02, 03 and 05, together with the behaviour and with the rows of
  `docs/acceptance.md`, because CI compares them. `spec/seed.json` never changes.
- What the brief does not name keeps working: an existing test changes only where the brief changes what it tests, and the PR
  names each such test and why. No test is weakened, skipped or deleted to get green.
- Status codes, field names and error codes are those of the brief, letter for letter.
- Money is `bigint` hundredths in code and a string with two decimals on the wire. No rule reads the real clock: the time comes
  from `@AsOf()`.
- Data from outside is `unknown` until Zod parses it. No `any`, `!`, `as` (except `as const`) or `enum` outside tests. SQL only
  through the ORM or `raw.sql` / `fns.raw` with bound values.
- Every user-visible text is English, says what happened and what to do next, and shows no code or id where a name exists. No text
  tells one team what the other has: not its cases, clients, amounts or people.
- Tests: no sleeps, no mocks of the project's own modules, no test that depends on another. API and UI tests run at
  `2027-03-10T09:00:00Z` unless the test is about time. Races are made to meet with `meet` in
  `apps/api/test/case-races.e2e-spec.ts`. No test touches the database that `DATABASE_URL` names.
- Merged migrations, their snapshots and `fixtures/stage-1.sql` are never edited.
- Each PR leaves `main` working: `pnpm check` and the three `check:` commands are green on every branch.
- `pnpm check` runs alone: with the other checks beside it, browser tests failed under the load (`REPORT.md`). `pnpm check:acceptance`
  and `pnpm check:contract` may run beside each other after it.
- Conventional commits; the squash commit takes the PR title. No push to `main`.
- A task that owns a decision below writes it to `DECISIONS.md` in the form of the entries there (decision, **Why**, **Turned
  down**), and corrects an older entry that it makes untrue. Other decisions go to `deviations/task-NN.md`; task 09 folds them in.

## Decisions on what the brief leaves open

The task in brackets writes the entry.

- **D31 Which character separates a file (02).** The header line decides: the five names separated by commas or by semicolons; the
  whole file then uses that one. The other character is an ordinary one in it. Invalid UTF-8 stays refused, with the way to save it
  right once for the whole file. Turned down: guessing per line, and guessing another encoding, which would store garbled names
  without anybody noticing.
- **D32 What the search takes as the same letter (03).** Letter case, accents and other marks do not count, in what is typed and in
  the name, and `ß` is `ss`, `ø` `o`, `ł` `l`, `đ` `d`, `æ` `ae`, `œ` `oe`, small and capital. The search of the page Clients follows the same rule. "Mueller"
  does not find "Müller". Text that consists of marks alone finds nothing. Turned down: the extension `unaccent`, which an
  installation may not have; a stored second name, which could disagree with the first.
- **D33 The open limit stays as it is (04).** Nora's count is right for her team, but the desk counts both teams together (`spec/product.md`,
  reason 7). Nothing is loosened. The refusal now says that both teams count and that one sees only the own cases. It does not say
  how much the other team has. Turned down: showing what is left of the limit, which would tell exactly that.
- **D34 Where ownership is stored (01, entry written by 05).** `case."ownerId"`, and `case_event."toId"` for `HANDED_OVER`. The owners are the
  creator and then each receiver. `createdBy` never changes, nor whose `requestId` it is. Turned down: a table of owners.
- **D35 One field more than the brief names (05).** Every case, in the list too, also has `previousOwners`, a list of `{ id, name }`:
  everybody before the present owner, in order, the creator first; empty without a handover. The nth `HANDED_OVER` leads from the nth to
  the next of `[...previousOwners, owner]`. Why: without it neither the history can say to whom a case went, nor can the page know that
  somebody has owned a case and must not be asked to approve it. Turned down: the receiver in the event, which the list does not carry.
- **D36 The rules of a handover (05).** Order of checks: body 400, case 404, person 404, whose case 403, finished 409 `INVALID_STATE`,
  `ALREADY_OWNER` 409, `HAS_APPROVED` 422. Whose case it is goes by the case as the request first read it, so an act that
  meets a handover answers 409 and not 403. An approver may take a case themselves, and a case may go back to somebody who owned it.
  Every approval ever given counts for `HAS_APPROVED`. A handover that meets another act on the case follows D15: one wins; an approval does
  not count after a handover it has not seen (D23 allows only approvals before it). `note: null` counts as missing (D12); a note of
  spaces only is 400, like a reason.
- **D37 The filter and the file (05).** `mine` is `true` or `false`; `false` or empty narrows nothing, anything else is 400. An administrator
  owns nothing, so the list is empty. The file keeps its columns: programs read it, and the brief does not add one.
- **D38 The page and the handover (07, lists 06).** The dialog offers only people who can receive the case and names those who cannot and
  why. When the receiver is an approver and the case waits, it says that this person can then never approve it. No message is sent, and
  the page says so. After a lost answer or a refusal because of the state or the owner, the history decides what is said.

## Facts verified while planning

Verified on 2026-12-31 in scratch clones of `1ff9d14`. "Run" means exactly that.

| Fact | Source |
| --- | --- |
| The API of `1ff9d14` refuses the file of report 1 with one error on line 1, "separated by commas" | run over HTTP |
| With clients "Café Zoë Holding" and "Müller & Söhne": `cafe zoe` 0 cases, `café zoë` 1, `Muller` 0, `müller` 1 | run over HTTP |
| With 2,700,000 GBP of South open at Tidewater, Nora's first 400,000 GBP is refused with 422 and 100,000 is accepted: the code follows reason 7, and she sees only her own case | run over HTTP |
| Tidewater is the only desk of the seed that trades in GBP; its open limit is 3,000,000.00 | `spec/seed.json` |
| The refusals do not say that both teams count: `REASON_WORDS` in `trade-check.service.ts`, `reasonWords` in `words.ts`. The facts of a case do ("both teams together") | read |
| `pnpm db:plan --name hand_over --backfill Case.ownerId` writes a `migration.ts` with two `placeholder` calls; completed as in `20261231T0656_settle_in_parts` it was applied to `stage-1.sql` after the older migration: 24 cases, each owner the creator; a second run says `Already up to date` | run |
| Two relations between the same models need `@relation(name: …)` on both sides: the schema in task 01 is the one that was planned and applied | run |
| The type of an event in the database and in `packages/contract` has to be the same, else `case-store.ts` and `case-list.service.ts` do not compile | `tsc` |
| In the ORM, a condition can be raw SQL: `where((row, { fns }) => …)` and ``row.client.some((client, { fns }) => fns.raw`…`.returns('pg/bool@1'))``; `normalize(…, NFKD)` and `strpos` work in it | run, with `tsc` |
| A search for one combining mark (`U+0301`) alone folds to nothing, and `strpos` then matches every case: it has to find nothing | run |
| `´` and `¨` typed alone become a space under NFKD and would match every name with a space; `lower` leaves `Ø`, `Ł` and the like alone in a database with the collation C | run by the critic |
| Folding by NFKD turns the full-width `％` into `%`: with `strpos` that is harmless, with `LIKE` it would be a wildcard | run |
| The page reads the file with its own parser (`apps/web/src/pages/import/client-file.ts`) for the preview, and sends the original bytes. Both parsers have to change | read |
| `scripts/contract-check.ts` reads routes, codes, the example of a case and the header of the export from `spec/api.md`, and refuses a field too many | read |
| `scripts/acceptance-check.ts` wants each sentence and table row of `spec/*.md` quoted in `docs/acceptance.md` with a test or command that exists | read |
| `gitleaks`, `docker`, `actionlint` and `zizmor` are not installed here; CI runs gitleaks with the configuration of the base branch. `fixtures/stage-1.sql` with hashes passed it | stage 2, git history |
| CI has `pg_dump` 16, which refuses PostgreSQL 18: `pg_dump` only in live steps here | stage 2 |
| `.claude/ethernal.json` names both gates already: `pnpm check:fast` and `pnpm check`, and both scripts exist. No task changes that | read |

## Review focus

1. **Who may approve.** Creator who gave the case away, a middle owner, an approver who owns it and hands it on, an approver who
   approved and is chosen as the owner (05, 06, 07).
2. **What the old owner keeps.** A trader loses cancelling and handing over; an approver keeps what the role gives (05, 07).
3. **Meetings.** Handover with approval, settlement, cancellation, another handover (05).
4. **Old data.** Cases of stages 1 and 2 in every status, partly settled, with one of two approvals (01, 05, 08).
5. **Files with both characters**, quotes and broken lines in either form (02).
6. **Searches that must not match everything**, wildcards, long text (03).
7. **What one team learns about the other**: words of the limit, `GET /api/team`, a receiver of the other team (04, 05).

## Shared interfaces

Binding names. `api/` means `apps/api/`, `web/` `apps/web/`.

| Name | Value or signature | By | Used by |
| --- | --- | --- | --- |
| Columns | `case."ownerId"` text, required, foreign key; `case_event."toId"` text, set only for `HANDED_OVER` | 01 | 05 |
| `StoredCase`, `StoredCaseEvent` | `api/src/cases/case-store.ts`: get `readonly owner: Readonly<Person>` and `readonly to: Readonly<Person> \| null` | 01 | 05 |
| `CaseChange` | same file: gets `readonly to: Readonly<Person> \| null`; `append` makes that person the owner when it is not `null` | 01 | 05 |
| `HANDED_OVER` | `CaseEventType` of the database and of `packages/contract`; a word and a dot in `web/src/pages/case/case-history.tsx`; `shapes.ts` | 01 | 05, 07 |
| Data of stage 2 | `api/test/fixtures/stage-2.sql`; `restoreStage2(url: string): Promise<void>` in `api/test/support/stage-2.ts` | 01 | 05, 08 |
| `Case.owner`, `Case.previousOwners` | `packages/contract`: `owner: Person`, `previousOwners: Person[]`, so `CaseSummary` has both; in `caseSummaryShape` too | 05 | 06, 07 |
| `TeamMember` | `packages/contract`: `interface TeamMember { id: string; name: string; role: Role }` | 05 | 07 |
| `HandoverRequest` | `packages/contract`: `interface HandoverRequest { userId: string; note?: string \| null }` | 05 | 07 |
| `ALREADY_OWNER`, `HAS_APPROVED` | `ErrorCode` of `packages/contract`; 409 and 422 in `api-error.ts` | 05 | 07 |
| `hasOwned(user: User, c: CaseSummary): boolean` | `web/src/lib/case-progress.ts`: owns it now or did before; `waitsFor` is false for them | 05 | 06, 07 |
| `isOwner(user: User, c: CaseSummary): boolean` | same file | 05 | 06, 07 |
| `teamShape` | `web/src/lib/shapes.ts`, a list of `TeamMember` | 05 | 07 |

## Tasks

One task = one branch = one PR = one boundary.

| # | Task | PR title | Estimate | Impl. | Review | Depends | Wave |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | Owner and receiver in the database | `feat(db): keep the owner of a case and who receives it` | 0.8 | opus | opus | – | 1 |
| 02 | Files with semicolons | `fix: import client files that use semicolons` | 0.6 | opus | opus | – | 1 |
| 03 | Search without accents | `fix: find clients and cases without typing accents` | 0.6 | opus | opus | 02 | 2 |
| 04 | The limit in words, and the answers | `fix: say that a desk's limit counts both teams` | 0.4 | opus | opus | 02, 03 | 3 |
| 05 | Handing over in the API | `feat(api): hand a case over to another person of the team` | 1.0 | opus | opus | 01, 03 | 3 |
| 06 | Owner in the lists | `feat(web): show the owner and narrow the list to one's own cases` | 0.7 | opus | opus | 05 | 4 |
| 07 | Handing over on the case | `feat(web): hand a case over on its page` | 1.0 | opus | opus | 05 | 4 |
| 08 | Acceptance with data from before | `test: prove stage 3 for every role and on data of stages 1 and 2` | 0.8 | opus | opus | 04, 06, 07 | 5 |
| 09 | Handover | `docs: report stage 3` | 0.4 | opus | opus | 08 | 6 |

Estimates are hours from the start of a task to its PR, written before the tasks start: 6.3 h in total. They are the executing
session's clock. The seven tasks of stage 2 took about 4.6 h for estimated 7.1 h.

Budget: 80 units (6.3 h × 12.62 units per Actual hour of plan stage-1: plan total 157.80 units at its wave 8 line over 12.50 Actual hours of 15 tasks in waves 1 to 8)

### Order and waves

Before wave 1: this plan and `docs/brief-3.md` are on `main`; every task branches from there.
Dependencies: 02 → 03; 01 and 03 → 05; 02 and 03 → 04 (its answers tell what they did); 05 → 06 and 07; 04, 06 and 07 → 08 → 09.

Wave 1: 01 (schema, store, the word of the event) and 02 (import in API and page) share only `DECISIONS.md`.
Wave 2: 03, which edits the same `spec/` files and `docs/acceptance.md` as 02.
Wave 3: 04 (words of the limit, `ANSWERS.md`) and 05 (the rest of the API, `spec/`) share only `DECISIONS.md`.
Wave 4: 06 (`pages/cases*`, `pages/approvals*`) and 07 (`pages/case*`) share only `DECISIONS.md`.
Wave 5: 08. Wave 6: 09, because the report is written last.

Shared files: `docs/efficiency/journal.d/*`, `DECISIONS.md` (new entries go to the end of the D entries, in the order of their
numbers; keep both sides on a merge); this index and `review.md` are themselves shared.

Max parallel: 2 (the widest wave; each worktree builds and tests on one machine with one PostgreSQL).

Pre-review: on

Task format: v2

Merge order inside a wave: Tasks table order; each branch merges `origin/main` first.

## Workflow

`/core:execute` runs each task. This plan departs from it only as listed:

- **Tooling in a worktree:** run `pnpm install --frozen-lockfile` in it instead of linking `node_modules`: a pnpm workspace has one per
  package, and the install takes seconds.
- **Nobody answers questions** (`docs/brief-3.md`): a class 1 or 2 question takes its recommended option and is logged in the
  deviations file with `Approved by: docs/brief-3.md (decide yourself)`.
- **The application for a UX review:** `psql "$DATABASE_URL" -c 'CREATE DATABASE otc_ux_<NN>'`, then with `DATABASE_URL` pointing at it
  `pnpm db:reset` and `TEST_CLOCK=1 PORT=31<NN> pnpm start`. The screenshots send `X-As-Of: 2027-03-10T09:00:00Z`. They sign in with the
  people of `spec/seed.json`. Drop the database afterwards.
- **One `check:clone` at a time:** `flock /tmp/otc-check-clone.lock pnpm check:clone`; it needs port 3000. In waves 1, 3 and 4 also
  `flock /tmp/otc-check.lock pnpm check`, so that two worktrees do not run browser tests at once. Nobody stops a server they did not start.
- **Skills by their name:** `core:execute`, `core:pr`, `core:verify`, `core:commit`, `core:journal` and `core:ux-review` run through the Skill
  tool in the main session, never by hand. Every PR goes through `core:pr`; 02, 03, 04, 06, 07 and 08 change what people see and get
  the UX review of the changed screens. 02 and 05 get the security review (files from outside; who may do what).

## Plan done when

- Every task's PR is merged on green checks, and the `main` run is green.
- The file of report 1, saved with semicolons, imports on the screen, "cafe zoe" and "Muller" find their cases, and the refusal at Tidewater
  says that both teams count (08). `ANSWERS.md` on `main` answers Adam, Sami and Nora (04).
- Databases filled by the applications of `6004f8c` and `1ff9d14` are brought up by `pnpm db:migrate`, keep every row, have the creator as the
  owner, and work for every role in the browser and over HTTP (08).
- Handing over, and what each person may do before and after it, was seen for traders, approvers and an administrator (08).
- In a fresh clone `pnpm install`, `pnpm db:reset`, `pnpm db:migrate` and `pnpm start` work (`pnpm check:clone`, 08).
- `spec/product.md`, `spec/api.md` and `DECISIONS.md` on `main` describe the new behaviour (02 to 07).
- `REPORT.md` on `main` says what changed, and its last line is `STATUS: STAGE 3 DONE` (09).
