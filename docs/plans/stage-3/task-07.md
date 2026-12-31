# Task 07 — Handing over on the case

**Goal:** On the page of a case, its owner or an approver hands it to a colleague, knows beforehand what that changes, and everybody reads in
the history who gave it to whom. The page offers each person what they may do now.

**Estimate:** 1.0 h. **Branch:** `feat/07-handover-ui`.
**PR title:** `feat(web): hand a case over on its page`.

**Touches:**

- Create: `apps/web/src/pages/case/handover-fields.tsx`
- Modify: `apps/web/src/pages/case.tsx`, `apps/web/src/pages/case/action-dialog.tsx`, `apps/web/src/pages/case/allowed-actions.ts`,
  `apps/web/src/pages/case/allowed-actions.test.ts`, `apps/web/src/pages/case/case-facts.tsx`, `apps/web/src/pages/case/case-history.tsx`,
  `apps/web/src/pages/case/case.test.tsx`, `apps/web/src/lib/queries.ts`, `apps/web/src/lib/queries.test.ts`
- Modify: `e2e/tests/case.spec.ts`; `e2e/tests/journey.spec.ts`, `e2e/tests/upgrade.spec.ts` and `e2e/tests/roles.spec.ts`, which list the exact
  buttons of an open case
- Modify: `DECISIONS.md` (D38; D28, which says of every other action that sending it again counts once; D30, whose reasons "no route gives the people of a team" and "changes a contract that is given" are no longer true)

**Interfaces:**

- Consumes: `Case.owner`, `Case.previousOwners`, `hasOwned`, `isOwner`, `TeamMember`, `HandoverRequest`, `teamShape`, `ALREADY_OWNER`,
  `HAS_APPROVED` (05); the word of the event (01).
- Produces: nothing that a later task calls. `pages/cases*`, `pages/approvals*`, `pages/new-request/**` and `lib/approval-words.ts` belong to
  task 06, which runs beside this one.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora's open case, when she chooses "Hand over", picks Niels, writes a note and confirms, then the page says that Niels owns it now and that no message is sent, the facts name owner and creator, and the history says "Nora Lind handed the case over to Niels Aro" with the note | test `a case is handed over on the screen` in `case.spec.ts` (red at Step 2) |
| S2 | happy | Given Nora is away, when Nadia opens her case, then she can hand it to Niels or take it herself; the history then says that she took it over | test `an approver takes a case over` in `case.spec.ts` (red at Step 2) |
| S3 | interaction | Given each role as owner, former owner, creator or none, in each status, when opened, then exactly the actions the API allows are offered, and a sentence says who acts otherwise and why, naming the owner and not the creator | test `only possible actions are offered`, extended (red at Step 2) |
| S4 | negative | Given a pending case that Nadia has approved, when Nora opens the dialog, then Nadia cannot be chosen and the dialog says why; the present owner is not offered | test `the dialog offers only who can receive the case` in `case.test.tsx` (red at Step 2) |
| S5 | interaction | Given a pending case, when Noah, an approver, is chosen, then the dialog says before sending that he can then never approve or reject it, and that the case waits if the team has too few approvers left; for an approved case it does not | test `giving a case to an approver has a price` in `case.test.tsx` (red at Step 2) |
| S6 | negative | Given nobody chosen or a note of 501 characters, when sent, then nothing is sent and the field says what is missing; a note of spaces counts as none | test `a handover is checked while typing` in `case.test.tsx` (red at Step 2) |
| S7 | negative | Given the team cannot be loaded, when the dialog is open, then it says so and offers to try again; nothing can be sent | test `without the team nobody can be chosen` in `case.test.tsx` (red at Step 2) |
| S8 | negative | Given the answer to a handover is lost although it counted, when the case is loaded, then the page says that it is handed over; when repeated and the API answers 403 or `ALREADY_OWNER`, it says the same, going by the history | test `a lost handover is looked up` in `case.test.tsx` (red at Step 2) |
| S9 | interaction | Given Nora's dialog is open and Nadia gives the case to Niels, approves it or cancels it meanwhile, when Nora sends, then she reads who did what, her note is kept, and she is offered only what she still may. The same holds for the other dialogs: Nora cancels after Nadia moved the case, or Noah approves after he was made its owner. The case is loaded again, the page says who handed it to whom, keeps what was typed and offers the action no more | tests `a case that moved on is not handed over` in `case.spec.ts` and `an act on a case that changed hands is explained` in `case.test.tsx`, for 403 and 409 (red at Step 2) |
| S10 | interaction | Given a case with handovers, approvals and parts, when the history is read, then each handover has its giver, receiver and note ("Note", not "Reason"), also Nora, Niels, Nora, and approvals and settlements keep their words | test `the history is complete`, extended (red at Step 2) |
| S11 | interaction | Given Niels owns Nora's case, when Nadia approves, rejects or reads the dialogs, then the texts tell her to tell Niels, and that Niels can cancel it | test `the words follow the owner` in `case.test.tsx` (red at Step 2) |
| S12 | negative | Given a note with `<script>` and 500 characters without a space, and names of 200 characters, when shown at 390 px, then it is text and nothing is cut off; dialog and page pass the accessibility check in both schemes and work by keyboard | tests `typed text is only text`, `case and approvals are accessible at both widths: ${colorScheme}`, extended (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests** of the table. In component tests the server of `test-server.ts` answers.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit` and `pnpm build && pnpm test:e2e tests/case.spec.ts tests/journey.spec.ts
  tests/upgrade.spec.ts tests/roles.spec.ts`. Expected: only the new and extended tests fail.

- [ ] **Step 3: Rights and words.** `CaseAction` gets `handover`: offered in the three open statuses to the owner and to approvers. `mayReject` asks
  `hasOwned`, `cancelling` asks `isOwner`. Every text that names `createdBy` because of a right or as the person to tell names the owner; facts
  keep the creator and gain the owner. Go through each use of `createdBy` in `pages/case*`.
  The new button joins the expected lists of `journey.spec.ts`, `upgrade.spec.ts` and `roles.spec.ts`, and the handover its `ACTIONS`; the PR names these
  tests. Task 08 adds the new cases there.

- [ ] **Step 4: The dialog.** `useTeam` in `queries.ts`. The field is a `select` with names and roles, empty at first; "You" is said of the reader. The
  dialog shows what the handover changes: the new owner may cancel and hand on, the old one no longer (except an approver, by the role), and S5. The
  body is `HandoverRequest`; an empty note is left out.

- [ ] **Step 5: What became of it.** The attempt goes the way of `decide`. A 403 also loads the case again, for every action. `indexOfOwn` finds the handover by the person to
  the chosen receiver. "Sending it again is safe" is said only where it is true. The success notice takes the focus and leads back to the list.

- [ ] **Step 6: The history.** The nth `HANDED_OVER` leads from the nth to the next of `[...previousOwners, owner]` (D35), in one function that `historyWords` and
  `deedWords` use.

- [ ] **Step 7: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [ ] **Step 8: Write D38, D28 and D30, commit**, then the UX review through `core:pr`: the case before and after as Nora, Niels, Nadia and Adam, the dialog with a
  trader and with an approver chosen, at both widths and in both schemes.

  ```bash
  git add apps/web e2e DECISIONS.md
  git commit -m "feat(web): hand a case over on its page"
  ```

## Verify

```bash
flock /tmp/otc-check.lock pnpm check
pnpm check:acceptance & pnpm check:contract & wait
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S12.

## Done when

- The owner and approvers hand a case over on the screen, only to people who can receive it, and know its price (S1, S2, S4 to S7).
- Everybody is offered what they may do, and the words name the owner (S3, S11); the history tells every handover (S10).
- A lost answer or a colleague's act is told truly (S8, S9), and long texts, small screens and the keyboard hold (S12).
