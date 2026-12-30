# Task 08 — List and export API

**Goal:** `GET /api/cases` with its filters, search and pages, and `GET /api/cases/export`, which gives the
same list, all of it, as a CSV file that is safe to open in a spreadsheet.

**Estimate:** 0.4 h. **Branch:** `feat/08-case-list`.
**PR title:** `feat(api): add the list of cases and its export`.

**Touches:**

- Modify: `apps/api/src/cases/case-list.controller.ts`, `apps/api/src/cases/case-list.service.ts` (the slots
  of task 07, already registered in the module)
- Create: `apps/api/src/cases/case-list-query.ts`, `apps/api/src/cases/case-list-query.spec.ts`, `apps/api/test/case-list.e2e-spec.ts`,
  `apps/api/test/case-export.e2e-spec.ts`
- Only if Step 5 measures a need: `apps/api/src/prisma/contract.{prisma,json,d.ts}` and a migration of `apps/api/migrations/`

**Interfaces:**

- Consumes: `toCaseSummary`, the list slots, `createCase` (07), `toCsv`, `asSpreadsheetText`,
  `formatHundredths` (03), `queryValue`, `@ValidQuery`, `startTestApp` (04).
- Produces: the two routes.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given cases with equal and different times, created in another order than their times, when listed, then newest first, and of equal times the later created first; no `events` in the items | test `the newest case comes first` (red at Step 2) |
| S2 | happy | Given 25 cases, when pages 1, 2 and 9 are asked for, then 20, 5 and 0 items, `total` 25 each time, `pageSize` 20 | test `a page after the last one is empty` (red at Step 2) |
| S3 | happy | Given filters by status, desk and search together, when listed, then only the cases that meet all; `total` counts them | test `filters narrow together` (red at Step 2) |
| S4 | happy | Given `q` as part of a case number or a client name, in either case, when listed, then found; also after an import renamed the client | test `the search looks into number and client` (red at Step 2) |
| S5 | negative | Given clients named `50%_Off\ Co` and `50 percent`, when searched for `%`, `_`, `\` and `50%_`, then only what contains those characters | test `wildcards are ordinary characters` (red at Step 2) |
| S6 | negative | Given `status=OPEN`, `page=0`, `page=1.5`, `page=abc`, `pageSize=0`, `pageSize=101`, a repeated `status`, `q` with `U+0000`, when asked, then 400; empty parameters and unknown ones are ignored; a page number up to 2^53 - 1 is an empty page, a larger one 400 | test `a query that is not valid is refused` (red at Step 2) |
| S7 | negative | Given cases of both teams, when Nora, Sami and Adam list, search for the other team's client and export, then only what each may see | test `each team sees its own cases` (red at Step 2) |
| S8 | happy | Given 120 cases and a filter, when exported, then the header of the contract and every matching case, in the order of the list, with the note of the last event | test `the export has every page of the narrowed list` (red at Step 2) |
| S9 | negative | Given a client `=1+1`, notes starting with `@SUM`, `-2`, a tab, and one with commas, quotes and a line break, when exported and parsed, then each is one field, and the first ones start with an apostrophe | test `what people typed stays text in a spreadsheet` (red at Step 2) |
| S10 | interaction | Given `GET /api/cases/export`, when called, then it is the file, not a case with the id `export`; `text/csv; charset=utf-8` as an attachment | test `export is not an id` (red at Step 2) |
| S11 | interaction | Given nobody signed in and a wrong query, when listed or exported, then 401 | test `the list needs a session` (red at Step 2) |
| S12 (round 0) | interaction | Given a case created at 10:00 and settled with a reference by a request dated 09:30, when exported, then `note` is the reference | test `the last event is the one that happened last` (red at Step 2) |
| S13 (round 0) | negative | Given a filter that no case meets, or an unknown `deskId`, when listed, then 200 with no items and `total` 0; when exported, then 200 with the header line only | test `nothing found is an empty list and a file with a header` (red at Step 2) |
| S14 (round 0) | interaction | Given 25 cases, when exported with `page=2&pageSize=5`, and with `page=abc&pageSize=0`, then 200 with all 25 both times | test `the export knows no pages` (red at Step 2) |
| S15 (round 0) | happy | Given a client imported as `Österberg Ñandú`, when searched for `öSTERBERG` and `ñANDÚ`, then found | test `letter case does not matter beyond ASCII` (red at Step 2) |
| S16 (round 0) | interaction | Given `X-As-Of: 2027-03-10T23:30:00-05:00`, when exported, then the file name is `otc-cases-2027-03-11.csv` | test `the file is named after the day of the request in UTC` (red at Step 2) |
| S17 (round 0) | negative | Given a desk and a creator whose names start with `=` (set through `app.db`), and a note `paid; =1+1`, when exported, then the names start with `'` and the note reads `paid; '=1+1` | test `every typed column stays text` (red at Step 2) |

## Steps

- [x] **Step 1: Check the slots of task 07.** `grep -n "CaseListService\|CaseActionsService" apps/api/src/cases/cases.module.ts`.
  Expected: both are registered, so this task and task 09 of the same wave leave `cases.module.ts` alone.

- [x] **Step 2: Write the failing tests and see them fail.** Notes and final states are written through
  `CaseStore.append` in the test's setup, because the actions come with task 09.
  Command: `pnpm --filter @otc/api run test:unit case-list-query; pnpm test:api case-list case-export`. Expected: fail, 404 (the export without a session already answers 401, so S11 asks for the list first).

- [x] **Step 3: Implement the query.** One function turns the validated query and the person's team into the
  condition that list, count and export share. The search escapes `\`, `%` and `_`. Items and total come from
  one repeatable-read transaction. The offset is computed without leaving the safe integers; at or past `total` the page is empty without a query.
  Command: `pnpm --filter @otc/api run test:unit case-list-query && pnpm test:api case-list`. Expected: pass.

- [x] **Step 4: Implement the export.** Columns and order of the contract, D10 for line ends and typed text. The
  file name carries the date of the request (`otc-cases-2027-03-10.csv`). The last note comes with the same
  query, not with one query per case.
  Command: `pnpm test:api case-export`. Expected: pass.

- [x] **Step 5: Look at the plan of the queries.** Load `sql:query-review`. Fill a scratch database with 20,000
  cases and read `EXPLAIN (ANALYZE, BUFFERS)` of the first page, a search and a deep page, as a trader and as an administrator.
  Expected: each under 100 ms; a missing index becomes a migration in this PR and a deviation.

- [x] **Step 6: Commit.**

  ```bash
  git add apps/api
  git commit -m "feat(api): add the list of cases and its export"
  ```

## Verify

```bash
pnpm check
pnpm test:api case-list case-export
```

Expected: exit 0, every test S1 to S17 passed; the timings of Step 5 are in the PR.

## Done when

- List, search, filters and pages follow the contract (S1–S6, S11, S13, S15).
- The export equals the narrowed list and cannot start a formula (S8–S10, S12, S14, S16, S17).
- Neither tells one team about the other (S7).

## Plan revision

**Problem** (security review): an export leaves no trace, and `q` is only limited by the size of a request line, although a longer text than
a client's name cannot match anything.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S18 | negative | Given Nora exports a narrowed list, then the log has one line with `user-nora` and the number of cases, and neither `q` nor a client's name | test `an export is logged with its person and size` (red at Step 7) |
| S19 | negative | Given a `q` of 200 and one of 201 code points, when listed and exported, then the first searches, the second answers 200 with nothing (the header line in the file) and sends no search to the database | test `a text longer than any name finds nothing` and a row in `case-list-query.spec.ts` (red at Step 7) |

- [x] **Step 7: Close both gaps.** Tests first.
  Command: `pnpm check`. Expected: exit 0.
