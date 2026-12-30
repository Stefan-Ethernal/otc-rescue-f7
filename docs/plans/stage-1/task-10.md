# Task 10 — Clients and import screens

**Goal:** `/clients`, where everybody sees the clients they may see and at a glance which cannot be traded for,
and `/import`, where the administrator uploads a file and, when it is wrong, gets all it takes to repair it
in one go.

**Estimate:** 0.5 h. **Branch:** `feat/10-clients-import-ui`.
**PR title:** `feat(web): add the clients and the import`.

**Touches:**

- Modify: `apps/web/src/pages/clients.tsx`, `apps/web/src/pages/import.tsx` (the slots of task 05);
  `apps/web/src/app.test.tsx`, `apps/web/src/frame.test.tsx` (a handler for `GET /api/clients` where they
  open `/clients`); `e2e/tests/sign-in.spec.ts` (its `expectAccessible` moves out)
- Create: `e2e/support/accessibility.ts` with `expectAccessible`, for the tasks 11 to 13 too
- Create: `apps/web/src/pages/clients.test.tsx`, `apps/web/src/pages/import.test.tsx`,
  `e2e/tests/clients.spec.ts`, `e2e/tests/import.spec.ts`

**Interfaces:**

- Consumes: the web library, components and Playwright fixtures (05), `GET /api/clients` and
  `POST /api/clients/import` (06).
- Produces: the two pages. A client with valid consent links to `/cases/new?clientId=<id>` for traders and
  approvers; task 11 reads that parameter.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora, when she opens Clients, then the clients of North by name, with jurisdiction and the last day of consent; a search field narrows them by name | test `the clients of the team are shown` (red at Step 2) |
| S2 | negative | Given a client without valid consent, when shown, then a word and the date say so, and there is no link to a new request | test `a client without consent is marked` (red at Step 2) |
| S3 | happy | Given Adam, when he opens Clients, then both teams, each client with its team's name (`teamName`), and no link to a new request | test `an administrator sees both teams` (red at Step 2) |
| S4 | happy | Given a right file, when Adam chooses and imports it, then the page says how many were added and updated, and Clients shows them | test `a file is imported` (red at Step 2) |
| S5 | negative | Given a file with wrong lines, when imported, then every wrong line with number and reason, sorted, and the clear sentence that nothing was imported; a repaired file can be chosen at once, also under the same name | test `every wrong line is shown` (red at Step 2) |
| S6 | negative | Given no file, an empty one, a picture, or a lost connection, when imported, then a sentence says what to do, and the choice is kept where it helps | test `a file that cannot be read is explained` (red at Step 2) |
| S7 | negative | Given a wrong line whose value holds `<img onerror=…>`, when shown, then it is text on the page | test `a hostile file is only text on the page` (red at Step 2) |
| S8 | interaction | Given an import, when it is running, then the button cannot be pressed again; afterwards the list of clients is loaded anew | test `an import runs once and refreshes the clients` (red at Step 2) |
| S9 | happy | Given both pages at 390 and 1280 px in light and dark, when shown empty, filled and with 200 errors, then no sideways scrolling and no axe violation | test `clients and import are accessible at both widths` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests.** Component tests with MSW for the states, Playwright for S4, S5, S7 and S9.

- [ ] **Step 2: Run them and see them fail.** `pnpm --filter @otc/web test:unit clients import; pnpm build && pnpm test:e2e clients import`.
  Expected: fail, the slots are empty.

- [ ] **Step 3: Implement the clients.** Load `react:react-component`. A table on a wide screen, cards on a phone.
  Loading, empty, no match and error states. Days with `formatDay`. The empty search result offers to clear it.
  Command: `pnpm --filter @otc/web test:unit clients`. Expected: pass.

- [ ] **Step 4: Implement the import.** Before the upload the page shows the header line, one example line (on the page only, never in the template), the
  rules in short and that a file is taken whole or not at all, and offers a template to save. A native file field
  with a drop area; the chosen name and size are shown. The body is the file as it is, `text/csv`. Errors come
  as a table under a summary that has the focus. An empty file is caught before it is sent; a wrong header on
  line 1 also gets the advice to choose a CSV file saved as UTF-8 or to start from the template.
  Command: `pnpm --filter @otc/web test:unit import && pnpm build && pnpm test:e2e clients import`. Expected: pass.

- [ ] **Step 5: Look at it.** Load `react:a11y-audit`. Screenshots of every state at both widths and schemes in a
  `mktemp -d` directory; fix what looks unfinished. Command: `pnpm check`. Expected: exit 0.

- [ ] **Step 6: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add the clients and the import"
  ```

## Verify

```bash
pnpm check
pnpm test:e2e clients import --reporter=list
```

Expected: exit 0, every test S1 to S19 passed. `core:pr` runs the UX review of both pages, as Nora and as Adam,
with the application started as the index's Workflow section says.

## Done when

- Each person sees their clients and why one cannot be traded for (S1–S3, S14, S18).
- A file is imported, or can be repaired in one go from the page (S4–S8, S10–S13, S15–S17, S19).
- Both pages are accessible (S9), and the UX review has no open blocker or major.
