# Task 11 — New request screen

**Goal:** `/cases/new`: from the entry over the desks to a confirmation. A trader under time pressure sees
which desk is cheapest, why the others cannot take the trade, and what exactly they confirm; and no failure of
the network, the button or the page can create the case twice.

**Estimate:** 0.7 h. **Branch:** `feat/11-new-request-ui`.
**PR title:** `feat(web): add the new request`.

**Touches:**

- Modify: `apps/web/src/pages/new-request.tsx` (the slot of task 05)
- Create, in `apps/web/src/pages/new-request/`: `entry-form.tsx`, `amount.ts`, `amount.test.ts`, `desk-choice.tsx`,
  `confirmation.tsx`, `draft.ts`, `draft.test.ts`, `request-id.ts`, `new-request.test.tsx`
- Create: `e2e/tests/new-request.spec.ts`

**Interfaces:**

- Consumes: the web library, components and fixtures (05), `GET /api/desks`, `GET /api/clients` (06),
  `POST /api/eligibility`, `POST /api/cases` (07), `GET /api/cases` for counting in tests (08), the parameter `clientId` that task 10 links with.
- Produces: the page. After success it goes to `/cases/{id}` with router state `{ justCreated: true }`, which
  task 13 reads to show a success notice.

`draft.ts` keeps one draft per person in `sessionStorage`: the entry, the chosen desk, the `requestId` and whether an
answer is outstanding. It is parsed with Zod when read; a damaged one is dropped. The `requestId` is made when the
confirmation opens. Only 2xx, 400, 403, 404 and 422 end the draft, because only they prove what became of the
request. No answer, 401 and every 5xx keep the entry, the `requestId` and the outstanding mark, also through
signing in again. `request-id.ts` uses `crypto.getRandomValues`, because `crypto.randomUUID` does not exist on a
phone that opens the application over plain HTTP.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora, when she enters Copperfield, buy, BTC, EUR, 600,000, then Quarry Lane first with 0.40 % and 2,400.00 EUR, then Tidewater, then the three others with every reason in words | test `the desks are shown with fees and reasons` (red at Step 2) |
| S2 | happy | Given a chosen desk, when she continues, then the confirmation shows client, trade, desk, fee and that an approver must agree; when she confirms, the new case opens | test `a request above 500,000.00 becomes a pending case` (red at Step 2) |
| S3 | happy | Given 500,000.00, when confirmed, then the page said beforehand that no approval is needed, and the case is approved | test `a request up to 500,000.00 is approved at once` (red at Step 2) |
| S4 | negative | Given a double click, Enter twice, and a slow answer, when confirming, then one case | test `an impatient click creates one case` (red at Step 2) |
| S5 | interaction | Given the server stored the case but the answer was lost, when she tries again, or reloads the page and tries again, then the same case opens and there is one | test `a lost answer does not create a second case` (red at Step 2) |
| S6 | interaction | Given an outstanding answer, when she wants to change the entry, then the page says that the first may exist and offers trying again or looking at the cases first | test `an open question is settled before a new request` (red at Step 2) |
| S7 | negative | Given a desk that closed or filled up meanwhile, or a consent that ended, when confirming, then the reasons in words, the entry kept, and the way back to a new search | test `a desk that became impossible is explained` (red at Step 2) |
| S8 | negative | Given amounts such as `1,000,000.50`, `1 000 000`, `1.000.000,50`, `12.345`, `0`, `abc`, when typed, then the first two are understood and shown grouped, the others get a sentence; nothing is guessed | test `an amount is never guessed` (red at Step 2) |
| S9 | negative | Given a client without consent, when shown in the choice, then it is visible with the reason and cannot go on | test `a client without consent is shown with the reason` (red at Step 2) |
| S10 | negative | Given no desk can take the trade, when searched, then the page says so and what would help | test `no desk at all is explained` (red at Step 2) |
| S11 | interaction | Given an entry changed after a search, when shown, then the old desks are gone, and an answer that arrives late is ignored | test `old results never belong to a new entry` (red at Step 2) |
| S12 | negative | Given Adam, or a `clientId` of the other team in the address, when opened, then the page of another role; and an empty choice | test `the page is for traders and approvers` (red at Step 2) |
| S13 | happy | Given every step at 390 and 1280 px in light and dark, by keyboard alone, when used, then no sideways scrolling, no axe violation, and the focus follows the steps | test `a new request works by keyboard at both widths` (red at Step 2) |
| S14 | interaction | Given the server stored the case and a proxy answered 500, 502 or 504, when she tries again, then the same case opens and there is one | test `a server error does not create a second case` (red at Step 2) |
| S15 | interaction | Given a lost answer and a session that ended before the retry, when she signs in again and tries again, then the same case and only one | test `an ended session does not create a second case` (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests.** Unit tests for `amount.ts` and `draft.ts`, component tests with MSW for S7,
  S9 to S11, Playwright for the rest. S5, S14 and S15 let the request reach the server and then abort or
  replace the answer (`route.fetch()`, then `route.abort()` or `route.fulfill()`), and counts the cases over the API.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit new-request amount draft; pnpm build && pnpm test:e2e new-request`.
  Expected: fail, the slot is empty.

- [ ] **Step 3: Implement the entry.** Client (searchable by typing in a native control), side as two clear
  choices, asset, currency (all currencies of the desks; the three most common first), amount as text with
  `inputmode="decimal"`. The amount is repeated below, grouped, with its currency. A comma counts as a group mark
  only in groups of three; a comma or point that could mean two things is refused.
  Command: `pnpm test:unit amount`. Expected: pass.

- [ ] **Step 4: Implement the choice of a desk.** The two groups in the order of the answer; the cheapest is
  marked in words. Reasons with `reasonWords`, one per line. The time of the check is shown.
  Command: `pnpm test:unit new-request`. Expected: the tests of S9, S10 and S11 pass.

- [ ] **Step 5: Implement the confirmation.** Everything the case will hold, in one place, with the button that
  names the act (`Create the case`). An outstanding answer offers
  `Try again`, which is safe and says so.
  Command: `pnpm test:unit draft new-request && pnpm build && pnpm test:e2e new-request`. Expected: pass.

- [ ] **Step 6: Look at it.** Load `react:a11y-audit`. Screenshots of each step and state at both widths and schemes
  in a `mktemp -d` directory; fix what looks unfinished. Command: `pnpm check`. Expected: exit 0.

- [ ] **Step 7: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add the new request"
  ```

## Verify

```bash
pnpm check
pnpm test:e2e new-request --reporter=list --repeat-each=3
```

Expected: exit 0, every test S1 to S15 passed three times. `core:pr` runs the UX review of the entry, the choice,
the confirmation and the failure states as Nora, with the application started as the index's Workflow
section says.

## Done when

- A trader gets from the entry to a case and knows before confirming what will happen (S1–S3).
- No click, reload or lost answer creates a second case (S4–S6, S14, S15).
- Whatever cannot be done is explained, and nothing is guessed (S7–S12).
- The page works by keyboard and on a phone (S13), and the UX review has no open blocker or major.
