# Task 13 — Case and approvals screens

**Goal:** `/cases/{id}`, one case with its history and everything this person may do with it, and `/approvals`, what
waits for an approver. Whoever acts knows what they decide, and learns when somebody was faster.

**Estimate:** 0.7 h. **Branch:** `feat/13-case-ui`.
**PR title:** `feat(web): add the case, its actions and the approvals`.

**Touches:**

- Modify: `apps/web/src/pages/case.tsx`, `apps/web/src/pages/approvals.tsx` (the slots of task 05),
  `apps/web/src/frame.tsx`, `apps/web/src/frame.test.tsx` (the number that waits),
  `apps/web/src/lib/queries.ts` (one query of the pending cases for the page and the number),
  `apps/web/src/test-server.ts` (a default handler with no pending cases), `apps/web/src/lib/session.tsx` (the late
  401), `e2e/tests/sign-in.spec.ts` and `e2e/tests/smoke.spec.ts` (they open a case that exists)
- Create, in `apps/web/src/pages/case/`: `allowed-actions.ts`, `allowed-actions.test.ts`, `case-facts.tsx`,
  `case-history.tsx`, `action-dialog.tsx`, `case.test.tsx`
- Create: `apps/web/src/pages/approvals.test.tsx`, `e2e/tests/case.spec.ts`, `e2e/tests/approvals.spec.ts`

**Interfaces:**

- Consumes: the web library, components and fixtures (05), `GET /api/desks`, `GET /api/clients` (06),
  `GET /api/cases` (08), `GET /api/cases/{id}` (07), the four actions (09), the router state `justCreated` (11; a
  missing state shows nothing).
- Produces: the two pages; in `allowed-actions.ts` `CaseAction = 'approve' | 'reject' | 'settle' | 'cancel'`,
  `allowedActions(user: User, c: Case): CaseAction[]` and `whyNot(user: User, c: Case): string | null`, used only here.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given a pending case of Nora, when Nadia opens it, reads the facts, approves and Niels settles it with a reference, then the status, the next step and the history follow without a reload | test `a case is approved and settled on the screen` (red at Step 2) |
| S2 | happy | Given a settled, a rejected and a cancelled case, which together have every kind of event, when opened, then the history says what happened, when, who did it and what they wrote, oldest first, line breaks kept | test `the history is complete` (red at Step 2) |
| S3 | negative | Given each role, creator and status, when the case is opened, then exactly the actions the API would allow are offered, and a sentence says who has to act otherwise | test `only possible actions are offered` (red at Step 2) |
| S4 | negative | Given Nadia's own pending case, when she opens it and Approvals, then no approval is offered, and it says that another approver decides | test `an approver is told about their own case` (red at Step 2) |
| S5 | negative | Given a pending case whose client's consent ended or whose desk closed (`asOf`, signed in anew at that time), or an answer that names the limit (component test: the application cannot bring it about), when approved, then every reason that the answer has, in words, and the case is still pending | test `an approval that is not possible says why` (red at Step 2) |
| S6 | interaction | Given Nadia and Noah have the same case open, when Noah rejects it and Nadia then approves, then she reads what happened and sees the new state | test `whoever is second learns what happened` (red at Step 2) |
| S7 | negative | Given a missing or blank reason of a rejection or reference of a settlement, or any text that is too long, when sent, then the dialog says so and keeps the text; a lost connection keeps it too | test `what was typed is not lost` (red at Step 2) |
| S8 | negative | Given a case of the other team or an unknown number, when opened, then the same page `not found` with the way to the cases | test `a case of the other team is not found` (red at Step 2) |
| S9 | negative | Given a reason with `<script>` and 500 characters without a space, when shown, then it is text and does not break the page | test `typed text is only text` (red at Step 2) |
| S10 | happy | Given pending cases, when Nadia opens Approvals, then the oldest first with amount, client, desk, fee, creator and `Waiting since` with the moment of creation (no duration: the browser's clock is not the server's), her own set apart; none left has its own text | test `approvals shows what waits` (red at Step 2) |
| S11 | interaction | Given an answer to an action was lost although it counted, when repeated, then the page loads the case and shows its state instead of an error only | test `a lost answer to an action shows the truth` (red at Step 2) |
| S12 | happy | Given Adam, when he opens a case of either team, then all facts and the history, and no action | test `an administrator only looks` (red at Step 2) |
| S13 | happy | Given both pages and every dialog at 390 and 1280 px in light and dark, by keyboard, when used, then no sideways scrolling, no axe violation, and the focus returns | test `case and approvals are accessible at both widths` (red at Step 2) |
| S14 | happy | Given Nora's own pending and approved case, when she cancels the first without a reason and the second with one, then both are cancelled, an empty or blank field is left out of the request, and the history shows the reason | test `a case is cancelled with or without a reason` (red at Step 2) |
| S15 | happy | Given a pending case, when Nadia rejects it with a reason, then Nora reads who rejected it and why | test `a rejection reaches the trader` (red at Step 2) |
| S16 | interaction | Given pending cases, when Nadia looks at the navigation, then the number leaves out her own, changes after a decision, and does not exist for traders and the administrator | test `the navigation counts what waits` (red at Step 2) |
| S17 (round 0) | interaction | Given Niels has the settle dialog open with a half-typed reference, when he fetches the rest from another window and comes back, then the reload on focus keeps the dialog and text; if the case has changed meanwhile, he is told so and sees the new state | test `coming back to an open dialog keeps the text` (red at Step 2) |
| S18 (round 0) | negative | Given the case or the pending list cannot be loaded (no answer, 500), when opened, then the page says so with `Try again`, never `not found` or "nothing waits"; a failed reload keeps what is already shown | test `a page that cannot load says so` (red at Step 2) |
| S19 (round 0) | negative | Given the clients or desks cannot be loaded, when the case is opened and an approval is refused, then the case, its history and actions still work, the missing facts are named, and the refusal shows the API's message | test `a case works without clients and desks` (red at Step 2) |
| S20 (round 0) | interaction | Given 101 pending cases, when Nadia opens Approvals, then the oldest, from the API's second page, is on top, none is missing or listed twice, and the navigation counts all but her own | test `approvals reads every page` (red at Step 2) |
| S21 (round 0) | happy | Given the router state `justCreated`, when the case opens, then one success notice fits its status (waiting for approval, or approved); after a reload, or with no or a malformed state, there is none | component test `a new case is confirmed once`, through `history.state` (red at Step 2) |
| S22 (round 0) | interaction | Given an action is being sent, when the button is pressed twice or Escape is hit, then one request goes out and the dialog stays; after success the focus is on the heading or the notice | test `an action is sent once and the focus stays on the page` (red at Step 2) |
| S23 (round 0) | interaction | Given Nora sees her case pending and Nadia has approved it, when Nora cancels, then the answer's case is shown: cancelled, with Nadia's approval in the history | test `a cancellation after an approval shows both` (red at Step 2) |
| S24 (round 0) | interaction | Given no answer came to an action, when the dialog is closed instead of repeated, or loading the case after a 409 fails too, then the page loads the case again or says its state is not certain, with `Try again` | test `an unclear action is not shown as undone` (red at Step 2) |
| S25 (round 0) | negative | Given a text of 500 emoji, when sent, then it is accepted and the counter says 500; 501 are refused in the dialog | test `the counter counts like the API` (red at Step 2) |
| S26 (round 0) | negative | Given the count cannot be loaded, or nothing waits, when Nadia looks at the navigation, then there is no number (no false 0), the links work, and otherwise the link's name says what the number means | test `the navigation works without the count` (red at Step 2) |
| S27 (review) | interaction | Given a dialog that stayed open over a colleague's approval, when the answer to the action is lost or is a 409 and the case cannot be loaded again, then the page says that the state is not certain and names what is known, never that the action did not happen | component test `news does not hide an unclear action`, both cases (red at Step 8) |
| S28 (review) | negative | Given an address whose number is no case number, such as a sentence, when opened, then its text appears nowhere on the page or in its title | component test `text in the address is not shown` (red at Step 8) |

## Steps

- [x] **Step 1: Write the failing tests.** `allowed-actions.test.ts` is a table over role, creator and status. S6 uses
  two browser contexts.

- [x] **Step 2: Run them and see them fail.** `pnpm --filter @otc/web test:unit allowed-actions case approvals; pnpm build && pnpm test:e2e case approvals`.
  Expected: fail, the slots are empty.

- [x] **Step 3: Implement the case.** Load `react:react-component`. On top the number, the status in words and what
  happens next; then the facts (client with jurisdiction and consent, trade, desk, fee, creator), the actions, the
  history. `justCreated` shows one success notice and is cleared, so a reload does not repeat it. The page asks
  again when the window gets the focus, not only when it becomes visible; so does the list of the pending cases.
  Command: `pnpm --filter @otc/web test:unit case allowed-actions`. Expected: pass.

- [x] **Step 4: Implement the dialogs.** Each repeats amount, client and desk, says what the act means and that it
  is final where it is, and names the act on the button. A rejection, a settlement and a cancellation have their
  field with a counter of the 500 characters. The destructive ones look different and are never the default. After
  409 the case is loaded and the dialog closes with what happened.
  Command: `pnpm --filter @otc/web test:unit case && pnpm build && pnpm test:e2e case`. Expected: pass.

- [x] **Step 5: Implement the approvals.** The API lists newest first; the page loads every page of the pending
  cases and shows the oldest on top. Each leads to the case, where the decision is made with all facts. The
  navigation in the frame shows how many wait for this person.
  Command: `pnpm --filter @otc/web test:unit approvals && pnpm build && pnpm test:e2e approvals`. Expected: pass.

- [x] **Step 6: Look at it.** Load `react:a11y-audit`. Screenshots of every status, dialog and failure at both widths and
  schemes in a `mktemp -d` directory; fix what looks unfinished. Command: `pnpm check`. Expected: exit 0.

- [x] **Step 7: Commit.**

  ```bash
  git add apps/web e2e
  git commit -m "feat(web): add the case, its actions and the approvals"
  ```

## Plan revision (reviews of round 1)

- [x] **Step 8: Write the tests of S27 and S28 and see them fail, then implement them and the findings.**
  - After a refusal the next step fits the action and the reason: closed, after the desk opens again; the limit, once
    another open case there is settled, cancelled or rejected; the consent, once it is renewed. Only an approver is told
    about rejecting.
  - The approval dialog always has a line for the consent, also when it is loading or not known.
  - The hours of a desk read `Berlin time`, as in a refusal.
  - A settled case shows its reference on top, a cancelled one its reason. A rejected or cancelled one leads to a new
    request, for traders and approvers.
  - After a decision an approver is led to what still waits. The notice says that the creator sees the decision when
    opening the case, and that no message is sent.
  - A number that is not known shows `?` in the navigation with a hidden explanation (this replaces "no number" of
    S26 for a failed count). Approvals speaks of cases, not of requests.
  Command: `pnpm check`. Expected: exit 0. Commit: `fix(web): never call an unclear action undone`.

## Verify

```bash
pnpm check
pnpm test:e2e case approvals --reporter=list
```

Expected: exit 0, every test S1 to S28 passed. `core:pr` runs the UX review of the case in every status, the
dialogs and the approvals, as Nora, Nadia and Adam, with the application started as the index's Workflow
section says.

## Done when

- Every action of the product can be done on the screen by those who may, and only by them (S1, S3, S4, S12, S14, S15, S21, S22).
- The history is complete (S2), and typed text is safe (S9).
- Failures, faster colleagues and lost answers end in the truth and a next step (S5–S8, S11, S17–S19, S23–S25, S27, S28).
- An approver sees what waits (S10, S16, S20, S26); both pages are accessible (S13); the UX review has no open blocker or major.
