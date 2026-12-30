# Task 12 — Cases screen

**Goal:** `/cases`, where everybody starts: the cases, newest first, narrowed by status and desk, searched, in
pages, and saved as a file. What is narrowed is in the address, so that people can send it to each other.

**Estimate:** 0.5 h. **Branch:** `feat/12-cases-ui`.
**PR title:** `feat(web): add the list of cases`.

**Touches:**

- Modify: `apps/web/src/pages/cases.tsx` (the slot of task 05)
- Create, in `apps/web/src/pages/cases/`: `case-table.tsx`, `case-filters.tsx`, `list-address.ts`,
  `list-address.test.ts`, `save-export.ts`, `save-export.test.ts`, `cases.test.tsx`
- Create: `e2e/tests/cases.spec.ts`

**Interfaces:**

- Consumes: the web library, components and fixtures (05), `download` and `teamName` among them, `GET /api/desks` (06),
  `GET /api/cases` and `GET /api/cases/export` (08), the actions (09) for cases of every status.
- Produces: the page. No name of it is used by another task.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given cases, when Nora opens the page, then newest first with number, client, trade, amount, desk, status, time and creator; each leads to its case | test `the newest cases are shown first` (red at Step 2) |
| S2 | happy | Given filters, a search and page 2, when the address is opened by a colleague after signing in, then the same list | test `a narrowed list can be sent as a link` (red at Step 2) |
| S3 | interaction | Given page 3, when a filter or the search changes, then page 1; Back leads to what was before, not to every letter typed | test `a new filter starts at the first page` (red at Step 2) |
| S4 | negative | Given a search typed quickly whose first answer is the slowest, when all have arrived, then the list belongs to the last text | test `the last search wins` (red at Step 2) |
| S5 | negative | Given an address with `status=NONE&page=-4&deskId=x`, when opened, then a usable list, and wrong values are dropped | test `a broken address is repaired` (red at Step 2) |
| S6 | happy | Given a narrowed list of 30 cases, when saved, then a file with exactly those 30, a byte order mark, and the name the server gave | test `the file has the narrowed list, all pages` (red at Step 2) |
| S7 | negative | Given a failed export, when saving, then a sentence on the page and no file | test `a failed export saves nothing` (red at Step 2) |
| S8 | happy | Given no case at all, no match, and an error, when shown, then three different texts, each with the next step (a new request, clearing the filters, trying again) | test `an empty list says why` (red at Step 2) |
| S9 | interaction | Given Adam, when he opens the page, then cases of both teams with the team's name, and no way to a new request | test `an administrator sees the cases of both teams` (red at Step 2) |
| S10 | happy | Given 390 and 1280 px in light and dark, when shown with long names and amounts of twelve digits, then no sideways scrolling and no axe violation | test `the list is accessible at both widths` (red at Step 2) |
| S11 (round 0) | interaction | Given the search box, when `alder  quay` is typed quickly and a letter is then put into its middle, then no letter or space is lost and the caret stays; spaces around the text are not sent to the list or the export | Playwright test `the search keeps what is typed` (red at Step 2) |
| S12 (round 0) | interaction | Given a narrowed list, when Back, Forward or the navigation's `Cases` link is used, then the search box, both choices, the list and the export all match the address | test `the fields follow the address` (red at Step 2) |
| S13 (round 0) | negative | Given 25 cases and `page=9`, when opened, then the page says that this page is past the end and leads to the last one, not "no match" | test `a page past the end leads back` (red at Step 2) |
| S14 (round 0) | negative | Given `page=99999999999999999999`, a repeated `status` or `q=%00` in the address, when opened, then a usable list and an export that works | test `an address the API would refuse is repaired` (red at Step 2) |
| S15 (round 0) | negative | Given `GET /api/desks` fails and the address has a `deskId`, when opened, then the cases are listed, the desk filter is kept, and the page says that the desks could not be loaded, with a way to try again | test `the list works without the desks` (red at Step 2) |
| S16 (round 0) | interaction | Given a new filter whose list is still loading, when the person looks at or presses the save button, then it never shows the count of the old list for the file of the new one; a second press while saving fetches no second file | test `the button counts the list it saves` (red at Step 2) |
| S17 (round 0) | interaction | Given no match, when `Clear the filters` is pressed, then all cases are shown and the focus is on something that is still there, not on `body` | test `clearing the filters keeps the focus` (red at Step 2) |
| S18 (round 0) | happy | Given 768 and 1024 px, when shown to Adam with long names and large amounts, then no sideways scrolling | test `the list fits between phone and desk` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests.** Cases are created with `apiAs`; for the long names and the amounts of S10 and S18 `GET /api/cases` is answered with `page.route`, because no desk takes such an amount. S6 reads the downloaded file.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/web test:unit cases list-address save-export; pnpm build && pnpm test:e2e cases`.
  Expected: fail, the slot is empty.

- [x] **Step 3: Implement the address.** `list-address.ts` reads and writes the narrowed state; the address is the only
  source of the list and the export. The search box keeps its own text while somebody types and takes the address's when
  that changes from elsewhere; the text is trimmed when the request is built. The first change of a run of typing adds
  an entry to the history, the following ones replace it; a filter, a page or leaving the box ends the run. An unknown
  `deskId` is dropped by the page once the desks are loaded, replacing the entry, with no "no match" before that.
  Command: `pnpm --filter @otc/web test:unit list-address`. Expected: pass.

- [x] **Step 4: Implement the list.** A table on a wide screen, cards on a phone; the whole row leads to the case
  through one real link. The list stays visible while the next one loads and says so. The number of matches is
  shown and announced. Team names come from `teamName`. Where no case exists at all, the administrator reads that
  traders and approvers create them, without a button.
  Command: `pnpm --filter @otc/web test:unit cases`. Expected: pass.

- [x] **Step 5: Implement saving.** The bytes of `download` with a byte order mark in front, saved under its `fileName`. The button says how many cases the file will have.
  Command: `pnpm --filter @otc/web test:unit save-export && pnpm build && pnpm test:e2e cases`. Expected: pass.

- [x] **Step 6: Look at it.** Load `react:a11y-audit`. Screenshots of every state at both widths and schemes in a
  `mktemp -d` directory; fix what looks unfinished. Command: `pnpm check`. Expected: exit 0.

- [x] **Step 7: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add the list of cases"
  ```

## Verify

```bash
pnpm check
pnpm test:e2e cases --reporter=list
```

Expected: exit 0, every test S1 to S18 passed. `core:pr` runs the UX review of the list as Nora and as Adam, with
the application started as the index's Workflow section says and cases of every status in it.

## Done when

- The list can be narrowed, searched, paged and sent as a link (S1–S5, S11, S12, S14), and is never empty without a reason (S8, S13, S15, S17).
- The saved file is the narrowed list, all of it (S6, S7, S16).
- An administrator sees both teams (S9); the page is accessible (S10, S18); the UX review has no open blocker or major.
