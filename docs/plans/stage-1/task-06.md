# Task 06 — Desks, clients, import API

**Goal:** `GET /api/desks`, `GET /api/clients` and `POST /api/clients/import` as in `spec/api.md`: each person
sees the clients they may see, and an administrator's file is taken whole or not at all.

**Estimate:** 0.5 h. **Branch:** `feat/06-desks-clients`.
**PR title:** `feat(api): add desks, clients and the import`.

**Touches:**

- Modify: `apps/api/src/desks/desks.module.ts`, `apps/api/src/clients/clients.module.ts`
- Create: `apps/api/src/desks/desks.controller.ts`, `apps/api/src/desks/desks.service.ts`,
  `apps/api/src/clients/clients.controller.ts`, `apps/api/src/clients/clients.service.ts`,
  `apps/api/src/clients/client-import.service.ts`
- Create: `apps/api/test/desks.e2e-spec.ts`, `apps/api/test/clients.e2e-spec.ts`,
  `apps/api/test/client-import.e2e-spec.ts`
- Modify: `apps/api/src/http/error.filter.ts`, `apps/api/test/session.e2e-spec.ts` (S17)

**Interfaces:**

- Consumes: the request decorators, `ApiError`, `startTestApp` (04), `DbService` (02), `isConsentValid`,
  `readClientFile`, `byName` (03).
- Produces: the three routes. No TypeScript name of this task is used by another task.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given each role, when `GET /api/desks`, then the five desks of the seed, equal field by field, by name | test `the desks are those of the seed` (red at Step 2) |
| S2 | happy | Given Nora, Sami and Adam, when `GET /api/clients`, then the clients of North, of South and of both, by name, with exactly the fields of the contract | test `everybody sees the clients they may see` (red at Step 2) |
| S3 | interaction | Given Bramble & Finch, when asked at the last millisecond of 2027-03-10 UTC and at the next (by somebody who signed in at midnight), also as another offset, then `consentValid` is true and false | test `consentValid follows the time of the request` (red at Step 2) |
| S4 | happy | Given a file with one known and two unknown ids, when Adam imports it, also as `text/csv; charset=utf-8`, then 200 `{ created: 2, updated: 1 }`, and the traders see the new data at once | test `an import adds and updates` (red at Step 2) |
| S5 | negative | Given a file with right lines and several wrong ones, when imported, then 422 `IMPORT_INVALID` with every wrong line and its number, and no client has changed | test `one wrong line and nothing is imported` (red at Step 2) |
| S6 | negative | Given a line that moves a client to the other team, when imported, then 422 with that line | test `a client cannot change teams` (red at Step 2) |
| S7 | negative | Given a trader, an approver and nobody, when they import, even with a broken body, then 403, 403, 401 | test `only an administrator imports` (red at Step 2) |
| S8 | negative | Given names such as `=HYPERLINK("x")`, `<b>`, `'; DROP TABLE client;--` and `Ærø & Søn`, when imported, then they are stored and returned unchanged | test `hostile names are only text` (red at Step 2) |
| S9 | negative | Given JSON, an empty body, only a header, 1,001 clients, and a file above the limit, when sent, then 400, 422, 200 with zeros, 422 and 400 (D4, D11) | test `the limits of a file` (red at Step 2) |
| S10 | interaction | Given two imports with overlapping ids in opposite order at the same moment, when both end, then both succeed, no deadlock, and each client holds one file's line whole | test `two imports at once do not mix` (red at Step 2) |
| S11 | happy | Given 1,000 clients, when imported, then the answer comes in under 5 seconds | test `a full file is imported quickly` (red at Step 2) |
| S12 (round 0) | interaction | Given two imports at the same moment that add the same new id to different teams, when both end, then one is 200 and the other 422 with that line, and the client stays in the team of the 200 | test `two imports at once cannot move a client` (red at Step 2) |
| S13 (round 0) | happy | Given the file of S4 imported once, when it is sent again unchanged, then 200 `{ created: 0, updated: 3 }`, and every client the file does not name is as before | test `the same file again changes nothing` (red at Step 2) |
| S14 (round 0) | negative | Given a file with one wrong line, one with three and one with a wrong header, when imported, then the 422 message names 1, 3 and 1 wrong lines, says that nothing was imported and what to do next, and `details` holds only `errors` | test `the message counts the wrong lines` (red at Step 2) |
| S15 (round 0) | negative | Given a file just under 5 MB whose lines after the header are all `a`, when imported, then 422 with the true number of wrong lines in the message, `details.errors` with the first 10,000 of them, and `GET /api/health` answers 200 afterwards | test `a huge wrong file gets a short answer` (red at Step 2) |
| S16 (round 0) | negative | Given nobody, when `GET /api/desks` and `GET /api/clients`, then 401 `NOT_SIGNED_IN` for both; given Nadia and Sofia, when `GET /api/clients`, then only the clients of North and of South | test `reading needs a session and keeps to the team` (red at Step 2) |
| S17 (round 0) | negative | Given Nora's cookie, when a page of another origin sends `DELETE /api/session`, then 403 and exactly one warning with method and path, without the cookie | extended test `the log names the event and the person, never a secret` in `session.e2e-spec.ts` (red at Step 2, run with `pnpm test:api session`) |

## Steps

- [x] **Step 1: Write the failing tests.** Load `nestjs:nest-e2e-test`; its Testcontainers part does not apply
  (no Docker), `startTestApp` gives the real database. S5 compares the whole client table before and after.

- [x] **Step 2: Run them and see them fail.** `pnpm test:api desks clients client-import session`. Expected: 404 instead
  of the answers, and no log line for S17.

- [x] **Step 3: Implement desks and clients.** The team is part of the query, never a filter afterwards; an
  administrator has none. Money of a desk is written with two decimals, tiers included. Sort with `byName`.
  Command: `pnpm test:api desks clients`. Expected: pass.

- [x] **Step 4: Implement the import.** In one transaction: an advisory lock for imports, the known teams and
  clients, `readClientFile`, and on success one set-based upsert in the order of the ids (not a statement
  per client). The message of the 422 says how many lines are wrong, that nothing was imported
  and what to do next; `details.errors` has at most the first 10,000 entries. Then the warning of S17 in the error filter.
  Command: `pnpm test:api client-import session`. Expected: pass.

- [x] **Step 5: Commit.**

  ```bash
  git add apps/api
  git commit -m "feat(api): add desks, clients and the import"
  ```

## Verify

```bash
pnpm check
pnpm test:api desks clients client-import session
diff <(git show origin/main:apps/api/src/app.module.ts) apps/api/src/app.module.ts && echo "slots only"
```

Expected: exit 0, every test S1 to S17 passed; `slots only`, so the tasks of the wave do not collide.

## Done when

- Desks equal the seed (S1), and nobody sees a client of another team (S2, S3, S16).
- An import is whole or nothing, names every wrong line, and is the administrator's alone (S4–S7, S9, S12–S14).
- Hostile names and parallel or full files do no harm (S8, S10, S11, S15), and a refused foreign page is logged (S17).

## Plan revision

**Problem** (security review, findings 1 and 3): an import changes the consents of both teams and leaves no trace of who ran it;
nothing tests that a person without a team is refused instead of seeing everybody's clients.

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S18 | negative | Given Adam, when an import succeeds, then the log has one line with `user-adam` and both counts; when it is refused with 422, no such line; no line holds a client's name | test `an import is logged with its person and counts` (red at Step 6) |
| S19 | negative | Given a trader whose team was taken away in the database, when `GET /api/clients`, then 500 without any client | test `a person without a team sees no clients` (red at Step 6) |

- [x] **Step 6: Log imports and test the closed door.** One line after the commit of the transaction. Tests first; S19 is seen red by
  removing the refusal for a moment.
  Command: `pnpm check`. Expected: exit 0.
