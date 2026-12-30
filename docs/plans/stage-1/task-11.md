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

`draft.ts` keeps one draft per person in `sessionStorage`: the entry, the chosen desk with its name and fee as they
were offered, the `requestId` and whether an answer is outstanding. It is parsed with Zod when read; a damaged one is
dropped. The `requestId` is made when the confirmation opens, and the outstanding mark is stored before the request
is sent. Only a parsed success and `isRefusal(error)` prove what became of the request: a success deletes the draft; a
refusal deletes only the `requestId`, the mark and the desk. Everything else (no answer, 401, every 5xx, an answer
that is not from the API) keeps all of it, also through signing in again. `request-id.ts` uses `crypto.getRandomValues`, because `crypto.randomUUID` does not exist on a
phone that opens the application over plain HTTP.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora, when she enters Copperfield, buy, BTC, EUR, 600,000, then Quarry Lane first with 0.40 % and 2,400.00 EUR, then Tidewater, then the three others with every reason in words | test `the desks are shown with fees and reasons` (red at Step 2) |
| S2 | happy | Given a chosen desk, when she continues, then the confirmation shows client, trade, desk, fee and that an approver must agree; when she confirms, the new case opens | test `a request above 500,000.00 becomes a pending case` (red at Step 2) |
| S3 | happy | Given 500,000.00, when confirmed, then the page said beforehand that no approval is needed, and the case is approved | test `a request up to 500,000.00 is approved at once` (red at Step 2) |
| S4 | negative | Given a double click, Enter twice, and a slow answer, when confirming, then one case | test `an impatient click creates one case` (red at Step 2) |
| S5 | interaction | Given the server stored the case but the answer was lost, when she tries again, or reloads the page and tries again, then the same case opens and there is one | test `a lost answer does not create a second case` (red at Step 2) |
| S6 | interaction | Given an outstanding answer, when she wants to change the entry, then the page says that the first may exist and offers trying again or looking at the cases first; after looking, a separate act says that the case is not there and starts a new request, with a warning that the first may still arrive | test `an open question is settled before a new request` (red at Step 2) |
| S7 | negative | Given a desk that closed or filled up meanwhile, or a consent that ended, when confirming, then the reasons in words, the entry kept, and the way back to a new search | test `a desk that became impossible is explained` (red at Step 2) |
| S8 | negative | Given amounts such as `1,000,000.50`, `1 000 000`, `1.000.000,50`, `12.345`, `0`, `abc`, when typed, then the first two are understood and shown grouped, the others get a sentence; nothing is guessed | test `an amount is never guessed` (red at Step 2) |
| S9 | negative | Given a client without consent, when shown in the choice, then it is visible with the reason and cannot go on | test `a client without consent is shown with the reason` (red at Step 2) |
| S10 | negative | Given no desk can take the trade, when searched, then the page says so and what would help | test `no desk at all is explained` (red at Step 2) |
| S11 | interaction | Given an entry changed after a search, when shown, then the old desks are gone, and an answer that arrives late is ignored | test `old results never belong to a new entry` (red at Step 2) |
| S12 | negative | Given a `clientId` of the other team or an unknown one in the address, when opened, then no client is chosen and the page works (Adam's page of another role is tested in `sign-in.spec.ts`) | test `a foreign client in the address chooses nothing` (red at Step 2) |
| S13 | happy | Given every step at 390 and 1280 px in light and dark, by keyboard alone, when used, then no sideways scrolling, no axe violation, and the focus follows the steps | test `a new request works by keyboard at both widths` (red at Step 2) |
| S14 | interaction | Given the server stored the case and a proxy answered 500, 502 or 504, when she tries again, then the same case opens and there is one | test `a server error does not create a second case` (red at Step 2) |
| S15 | interaction | Given a lost answer and a session that ended before the retry, when she signs in again and tries again, then the same case and only one | test `an ended session does not create a second case` (red at Step 2) |
| S16 (round 0) | interaction | Given a slow answer to `Create the case`, when she reloads or goes to another page before it comes, then the late answer pulls her nowhere, and `New request` shows the open question; trying again opens the same case, and there is one | test `leaving before the answer does not create a second case` (red at Step 2) |
| S17 (round 0) | interaction | Given a created case, when she presses Back, then an empty entry, not the old confirmation; and given a confirmation left for another desk or amount, when she confirms the new one, then the case holds the new values | test `a finished or changed request is never sent again` (red at Step 2) |
| S18 (round 0) | negative | Given a request that never reached the server and a desk that has closed since, when she tries again, then the page says that no case was created and why, the entry stays, and a new search is possible | test `a refused retry settles the open question` (red at Step 2) |
| S19 (round 0) | negative | Given the case was stored and something in between answered 200 or 403 with a page of its own, when confirming, then the question stays open, and trying again opens the same case | test `an answer that is not from the API proves nothing` (red at Step 2) |
| S20 (round 0) | interaction | Given Nora's open question, when she signs out and Sami signs in on the same tab, then he sees nothing of it; when Nora is back, then she still finds it | test `a draft belongs to one person` (red at Step 2) |
| S21 (round 0) | happy | Given Nadia, an approver, and 500,000.01, when she confirms, then the page said beforehand that another approver must agree because she cannot approve her own request, and the case is pending | test `an approver is told that another one must agree` (red at Step 2) |
| S22 (round 0) | negative | Given the clients, the desks or the search cannot be loaded, when shown, then what failed and `Try again`, the entry kept, and never "no desk can take the trade" | test `a failed search is not an answer` (red at Step 2) |
| S23 (round 0) | interaction | Given a draft for one client, when she opens the page with the `clientId` of another, then that client is chosen, and the old desks and `requestId` are gone; with an open question, that comes first | test `a client from the address replaces the draft` (red at Step 2) |
| S24 (round 0) | negative | Given two clients with the same name, when choosing, then they can be told apart, and the chosen one is sent | test `clients with the same name are told apart` (red at Step 2) |
| S25 (round 0) | negative | Given `0,500`, `1,5`, `1,00,000`, 13 digits, or `600,000 EUR`, when typed, then a sentence says what to write, and nothing is sent | test `an amount is never guessed` (red at Step 2) |
| S26 (review) | interaction | Given an unchanged entry and a desk that has closed or opened since, when `Find a desk` is pressed again, then the desks are asked for again and the new answer and time are shown | component test `searching again asks again` (red at Step 8) |
| S27 (review) | interaction | Given an open question and the `clientId` of another client in the address, when the retry is refused, then the entry of the refused request stays | test `a refused retry keeps its entry whatever the address says` (red at Step 8) |
| S28 (review) | happy | Given eligible desks, when shown and when confirming, then each says until when it takes trades, in the desk's time, and above the limit that the approval must come before then | component test `the desk says until when it takes trades` (red at Step 8) |
| S29 (review) | interaction | Given an open case of the team for the same client, side, asset, currency and amount, when confirming, then the page names it with a link and does not block; when the cases cannot be loaded, confirming still works | component test `a case that is already there is named` (red at Step 8) |

## Steps

- [x] **Step 1: Write the failing tests.** Unit tests for `amount.ts` and `draft.ts`, component tests with MSW for S7,
  S9 to S11, Playwright for the rest. S5, S14 and S15 let the request reach the server and then abort or
  replace the answer (`route.fetch()`, then `route.abort()` or `route.fulfill()`), and counts the cases over the API.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/web test:unit new-request amount draft; pnpm build && pnpm test:e2e new-request`.
  Expected: fail, the slot is empty.

- [x] **Step 3: Implement the entry.** Client (searchable by typing in a native control), side as two clear
  choices, asset, currency (all currencies of the desks; the three most common first), amount as text with
  `inputmode="decimal"`. The amount is repeated below, grouped, with its currency. A comma counts as a group mark
  only in groups of three; a comma or point that could mean two things is refused.
  `needsApproval` (above 500,000.00, on `bigint` hundredths) stands beside the amount.
  Command: `pnpm --filter @otc/web test:unit amount`. Expected: pass.

- [x] **Step 4: Implement the choice of a desk.** The two groups in the order of the answer; the cheapest is
  marked in words. Reasons with `reasonWords`, one per line, joined by `deskId` with `useDesks()` and `useClients()`;
  results are shown when both are loaded. The time of the check is shown. Each step has its own heading that takes
  the focus when the step opens.
  Command: `pnpm --filter @otc/web test:unit new-request`. Expected: the tests of S9, S10 and S11 pass.

- [x] **Step 5: Implement the confirmation.** Everything the case will hold, in one place, with the button that
  names the act (`Create the case`). An outstanding answer offers
  `Try again`, which is safe and says so.
  Command: `pnpm --filter @otc/web test:unit draft new-request && pnpm build && pnpm test:e2e new-request`. Expected: pass.

- [x] **Step 6: Look at it.** Load `react:a11y-audit`. Screenshots of each step and state at both widths and schemes
  in a `mktemp -d` directory; fix what looks unfinished. Command: `pnpm check`. Expected: exit 0.

- [x] **Step 7: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add the new request"
  ```

## Plan revision (reviews of round 1)

- [ ] **Step 8: Write the tests of S26 to S29 and see them fail, then implement them and the findings.**
  - S29 reads `GET /api/cases?q=<client's name>` (page size 100) and keeps pending and approved cases that match.
  - `Search again` in the notice of a refusal goes through the form's own check, so a wrong field is named.
  - What would help never names one thing twice or two opposite directions of the amount; both pairs are tested.
  - The confirmation also says that the creator can cancel until the case is settled, and that a settlement ends it.
  - With an open question the page's lead says that the confirmation was sent and no answer came back. In its
    dialog `Try again` is the primary act and starting anew the secondary one.
  - A problem of the amount is in view on a phone, not only its field. The leftover spaces in `entry-form.tsx` go.
  Command: `pnpm check`. Expected: exit 0. Commit: `fix(web): search desks anew and name a case that exists`.

## Verify

```bash
pnpm check
pnpm test:e2e new-request --reporter=list --repeat-each=3
```

Expected: exit 0, every test S1 to S29 passed three times. `core:pr` runs the UX review of the entry, the choice,
the confirmation and the failure states as Nora, with the application started as the index's Workflow
section says.

## Done when

- A trader gets from the entry to a case and knows before confirming what will happen (S1–S3, S21, S28).
- No click, reload or lost answer creates a second case (S4–S6, S14–S20, S23, S27, S29).
- Whatever cannot be done is explained, and nothing is guessed (S7–S12, S22, S24–S26).
- The page works by keyboard and on a phone (S13), and the UX review has no open blocker or major.
