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
| S10 (round 0) | negative | Given an upload whose answer is lost or unreadable, when it fails, then the page says it is unknown whether the clients were imported and that importing the same file again is safe; it never says that nothing was imported, the choice is kept, and the clients are loaded anew | test `an import without an answer is not called failed` (red at Step 2) |
| S11 (round 0) | interaction | Given Adam starts an import and opens Clients before the answer, when it succeeds, then the open list shows the new clients | test `an import that ends on another page refreshes the clients` (red at Step 2) |
| S12 (round 0) | negative | Given a chosen file that was edited on disk, when Import is pressed without choosing it again, then the page says to choose it again, drops the choice and does not call the outcome unknown | test `a file edited after it was chosen has to be chosen again` (red at Step 2) |
| S13 (round 0) | happy | Given the page, when the template is saved, then it has only the exact header, and the page names `team-north` and `team-south` and the form of the date; a file with only the header, when imported, is said to have no clients, not to have succeeded | test `the template does no harm` (red at Step 2) |
| S14 (round 0) | negative | Given clients that cannot be loaded, an empty list, or a search without a match, when shown, then each has its own sentence, with "Try again" for the first and clearing the search for the last; the search ignores letter case | test `a list without clients says why` (red at Step 2) |
| S15 (round 0) | interaction | Given a list of wrong lines, when a second file is imported, then its result replaces the first; if it is wrong too, the summary gets the focus again | test `a second import replaces the result of the first` (red at Step 2) |
| S16 (round 0) | negative | Given a file over 5 MB, when chosen, then the page names the limit and sends nothing | test `a file that is too large is not sent` (red at Step 2) |
| S17 (round 0) | happy | Given the drop area, when one file is dropped, then it is chosen like in the field; when several are dropped, then a sentence asks for one and none is chosen | test `a file can be dropped` (red at Step 2) |
| S18 (round 0) | interaction | Given Nadia and a client with the id `a&b #1` whose consent ends today (`consentValid: true`), when shown, then it links to a new request, and `clientId` decodes to exactly that id | test `the link carries the exact client` (red at Step 2) |
| S19 (round 0) | negative | Given a refusal with 10,000 listed lines whose message gives 12,000, when shown, then the message with the full number stands above the list | test `a cut list says how many lines are wrong` (red at Step 2) |
| S20 (review) | interaction | Given a readable file, when Import is pressed, then a dialog names what will be added and what will change (consent from, to) before anything is sent, and says that an added client cannot be deleted; Cancel sends nothing and keeps the choice; the focus goes into the dialog and comes back | tests `nothing is sent before the preview is confirmed` and, in Playwright, `an import is previewed and confirmed` (red at Step 7) |
| S21 (review) | negative | Given a file the page cannot read as clients, or a list of clients that did not load, when Import is pressed, then the first goes to the API, whose list of wrong lines counts, and the second says that it cannot tell new from existing | test `the preview never guesses` (red at Step 7) |
| S22 (review) | happy | Given a finished import, when shown, then the added and the changed clients are named with their ids | test `the result names the clients` (red at Step 7) |
| S23 (review) | happy | Given the page, when the current clients are saved, then the file has the import's format with every client exactly, names with commas and quotes too, and importing it unchanged changes nothing | test `the current clients can be saved, edited and imported` (red at Step 7) |
| S24 (review) | negative | Given a refused import or one still running, when Adam signs out and a second administrator signs in, then no file name, wrong line or kept file is there, also when the answer comes later | test `an import belongs to one person` (red at Step 7, or green at once: then say so) |
| S25 (review) | negative | Given a file name with `<img onerror=…>` and U+202E, when shown, then it is text and does not turn the sentence around it | test `a hostile file name stays in its place` (red at Step 7) |

## Steps

- [x] **Step 1: Write the failing tests.** Component tests with MSW for the states, Playwright for S4, S5, S7 and S9.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/web test:unit clients import; pnpm build && pnpm test:e2e clients import`.
  Expected: fail, the slots are empty.

- [x] **Step 3: Implement the clients.** Load `react:react-component`. A table on a wide screen, cards on a phone.
  Loading, empty, no match and error states. Days with `formatDay`. The empty search result offers to clear it.
  Command: `pnpm --filter @otc/web test:unit clients`. Expected: pass.

- [x] **Step 4: Implement the import.** Before the upload the page shows the header line, one example line (on the page only, never in the template), the
  rules in short and that a file is taken whole or not at all, and offers a template to save. A native file field
  with a drop area; the chosen name and size are shown. The body is the file as it is, `text/csv`. Errors come
  as a table under a summary that has the focus. An empty file is caught before it is sent; a wrong header on
  line 1 also gets the advice to choose a CSV file saved as UTF-8 or to start from the template.
  Command: `pnpm --filter @otc/web test:unit import && pnpm build && pnpm test:e2e clients import`. Expected: pass.

- [x] **Step 5: Look at it.** Load `react:a11y-audit`. Screenshots of every state at both widths and schemes in a
  `mktemp -d` directory; fix what looks unfinished. Command: `pnpm check`. Expected: exit 0.

- [x] **Step 6: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add the clients and the import"
  ```

## Plan revision (reviews of round 1)

- [ ] **Step 7: Write the tests of S20 to S25 and see them fail, then implement them and the findings.** New files:
  `apps/web/src/pages/import/client-file.ts` with its test (reads and writes the import's format: quotes, commas, line
  ends, a byte order mark) and `apps/web/src/pages/import/preview.tsx`. The API alone decides what is wrong; the page
  only reads ids, names and days to show them. Further findings:
  - S10: an answer that is lost while the list of clients is open refreshes that list (a variant of S11).
  - The notice of an unknown outcome says "still chosen" only while that is so, and that clients which the first try
    added now count as updated.
  - S9 also looks at `/clients` as Sami, who has clients with and without valid consent.
  - Step 1 on the page says: a new client gets an id that is not in the list yet; a line replaces name, country and
    consent; format the date column as text and save as CSV UTF-8 with commas. An error about a date repeats that.
  - Once a new file is chosen, the old result is called the previous import. A wrong header says that the other lines
    were not checked yet. The problem of a refused choice is announced.
  - The administrator's search also finds ids. On a phone, a value of the example and a column name stay in one piece.
  Command: `pnpm check`. Expected: exit 0. Commit: `fix(web): preview an import and name what it did`.

## Verify

```bash
pnpm check
pnpm test:e2e clients import --reporter=list
```

Expected: exit 0, every test S1 to S25 passed. `core:pr` runs the UX review of both pages, as Nora and as Adam,
with the application started as the index's Workflow section says.

## Done when

- Each person sees their clients and why one cannot be traded for (S1–S3, S14, S18).
- A file is imported, or can be repaired in one go from the page (S4–S8, S10–S13, S15–S17, S19–S25).
- Both pages are accessible (S9), and the UX review has no open blocker or major.
