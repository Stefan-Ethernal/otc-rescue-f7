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

**Interfaces:**

- Consumes: the request decorators, `ApiError`, `startTestApp` (04), `DbService` (02), `isConsentValid`,
  `readClientFile`, `byName` (03).
- Produces: the three routes. No TypeScript name of this task is used by another task.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given each role, when `GET /api/desks`, then the five desks of the seed, equal field by field, by name | test `the desks are those of the seed` (red at Step 2) |
| S2 | happy | Given Nora, Sami and Adam, when `GET /api/clients`, then the clients of North, of South and of both, by name, with exactly the fields of the contract | test `everybody sees the clients they may see` (red at Step 2) |
| S3 | interaction | Given Bramble & Finch, when asked at the last millisecond of 2027-03-10 UTC and at the next, also as another offset, then `consentValid` is true and false | test `consentValid follows the time of the request` (red at Step 2) |
| S4 | happy | Given a file with one known and two unknown ids, when Adam imports it, also as `text/csv; charset=utf-8`, then 200 `{ created: 2, updated: 1 }`, and the traders see the new data at once | test `an import adds and updates` (red at Step 2) |
| S5 | negative | Given a file with right lines and several wrong ones, when imported, then 422 `IMPORT_INVALID` with every wrong line and its number, and no client has changed | test `one wrong line and nothing is imported` (red at Step 2) |
| S6 | negative | Given a line that moves a client to the other team, when imported, then 422 with that line | test `a client cannot change teams` (red at Step 2) |
| S7 | negative | Given a trader, an approver and nobody, when they import, even with a broken body, then 403, 403, 401 | test `only an administrator imports` (red at Step 2) |
| S8 | negative | Given names such as `=HYPERLINK("x")`, `<b>`, `'; DROP TABLE client;--` and `Ærø & Søn`, when imported, then they are stored and returned unchanged | test `hostile names are only text` (red at Step 2) |
| S9 | negative | Given JSON, an empty body, only a header, 1,001 clients, and a file above the limit, when sent, then 400, 422, 200 with zeros, 422 and 400 (D4, D11) | test `the limits of a file` (red at Step 2) |
| S10 | interaction | Given two imports with overlapping ids in opposite order at the same moment, when both end, then both succeed, no deadlock, and each client holds one file's line whole | test `two imports at once do not mix` (red at Step 2) |
| S11 | happy | Given 1,000 clients, when imported, then the answer comes in under 5 seconds | test `a full file is imported quickly` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests.** Load `nestjs:nest-e2e-test`; its Testcontainers part does not apply
  (no Docker), `startTestApp` gives the real database. S5 compares the whole client table before and after.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:api desks clients client-import`. Expected: 404 instead
  of the answers.

- [ ] **Step 3: Implement desks and clients.** The team is part of the query, never a filter afterwards; an
  administrator has none. Money of a desk is written with two decimals, tiers included. Sort with `byName`.
  Command: `pnpm test:api desks clients`. Expected: pass, except the import file.

- [ ] **Step 4: Implement the import.** In one transaction: an advisory lock for imports, the known teams and
  clients, `readClientFile`, and on success one set-based upsert in the order of the ids (not a statement
  per client). The message of the 422 says how many lines are wrong and that nothing was imported.
  Command: `pnpm test:api client-import`. Expected: pass.

- [ ] **Step 5: Commit.**

  ```bash
  git add apps/api
  git commit -m "feat(api): add desks, clients and the import"
  ```

## Verify

```bash
pnpm check
pnpm test:api desks clients client-import
diff <(git show origin/main:apps/api/src/app.module.ts) apps/api/src/app.module.ts && echo "slots only"
```

Expected: exit 0, every test S1 to S11 passed; `slots only`, so the tasks of the wave do not collide.

## Done when

- Desks equal the seed (S1), and nobody sees a client of another team (S2, S3).
- An import is whole or nothing, names every wrong line, and is the administrator's alone (S4–S7, S9).
- Hostile names and parallel or full files do no harm (S8, S10, S11).
