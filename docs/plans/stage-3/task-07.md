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
- Modify: `DECISIONS.md` (D38; D28, which says of every other action that sending it again counts once; D30, whose reason "changes a contract that is given" is no longer true; its first reason was corrected by 05)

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
| S9 | interaction | Given Nora's dialog is open and Nadia gives the case to Niels (403) or cancels it (409) meanwhile, when Nora sends, then she reads who did what, her note is kept, and she is offered only what she still may. If Nadia approved it meanwhile, the handover counts, and the notice says "Nadia Berg approved it before that". The same holds for the other dialogs: Nora cancels after Nadia moved the case, or Noah approves after he was made its owner. The case is loaded again, the page says who handed it to whom, keeps what was typed and offers only what is still allowed (settling stays, and an approver may still cancel) | tests `a case that moved on is not handed over` in `case.spec.ts` and `an act on a case that changed hands is explained` in `case.test.tsx`, for 403 and 409 (red at Step 2) |
| S10 | interaction | Given a case with handovers, approvals and parts, when the history is read, then each handover has its giver, receiver and note ("Note", not "Reason"), also Nora, Niels, Nora, and approvals and settlements keep their words | test `the history is complete`, extended (red at Step 2) |
| S11 | interaction | Given Niels owns Nora's case, when Nadia approves, rejects or reads the dialogs, then the texts tell her to tell Niels, and that Niels can cancel it | test `the words follow the owner` in `case.test.tsx` (red at Step 2) |
| S12 | negative | Given a note with `<script>` and 500 characters without a space, and names of 200 characters, when shown at 390 px, then it is text and nothing is cut off; dialog and page pass the accessibility check in both schemes and work by keyboard | tests `typed text is only text`, `case and approvals are accessible at both widths: ${colorScheme}`, extended (red at Step 2) |
| S13 (round 0) | negative | Given Nadia, an approver, hands Nora's case to Niels and the answer is lost although it counted, when the case is loaded, then the dialog closes and the page says it is handed over, never "Sending it again is safe"; if Niels has given it to Noah since, the page names Noah as the owner | test `a lost handover is looked up`, extended: as an approver, and with a later handover (red at Step 2) |
| S14 (round 0) | negative | Given a handover, cancellation or approval answered 403, or a handover whose answer was lost and whose repeat is answered 403, when the case cannot be loaded again, then the page says that it is not certain where the case stands, not "Not handed over" or "The case is still …"; it keeps receiver and note and offers to load again; once loaded, the history decides | test `an act on a case that changed hands is explained`, extended by a failing reload (red at Step 2) |
| S15 (round 0) | interaction | Given Nora's dialog with Nadia chosen, when Nadia approves and Nora comes back to the window, then the news says so, Nadia can no longer be chosen, the choice is empty, the note is kept, and nothing is sent until somebody else is chosen; when Nora sends without coming back and gets 422 `HAS_APPROVED`, the case is loaded again and the dialog shows the same | test `the dialog offers only who can receive the case`, extended (red at Step 2) |
| S16 (round 0) | negative | Given a team in which nobody can receive the case, when the dialog opens, then it says that nobody can take it and why, and nothing can be sent; while the team is loading, it says that instead | test `without the team nobody can be chosen`, extended (red at Step 2) |
| S17 (round 0) | interaction | Given Nadia chooses herself for a pending case, then the dialog says that "you" can then never approve or reject it, and afterwards the page says that she owns it now, without telling her to tell herself; given the receiver is an approver who owned the case before, then the loss is not presented as new | test `giving a case to an approver has a price`, extended (red at Step 2) |
| S18 (round 0) | interaction | Given a case of 2,000,000 that Nadia approved, when Nora hands it to Niels, then dialog and notice say that the approval stays, the page still shows "1 of 2", Nadia is offered Reject, Cancel and Hand over but not Approve, Noah reads that his is the last approval, and the reason given to Nadia speaks of owners | tests `an approval from before a handover still counts` in `case.test.tsx` and `only possible actions are offered` in `allowed-actions.test.ts`, extended (red at Step 2) |
| S19 (round 0) | interaction | Given a pending case that went Nora, Nadia, Niels, when Nadia opens it, then the headline says "another approver" ("two other approvers" when two are missing) and the reason says that she has owned it; given it went Nora, Niels, Nora, then Nora can cancel and hand over, and Niels neither | tests `a pending case says who decides next` and `only possible actions are offered`, extended (red at Step 2) |
| S20 (round 0) | interaction | Given a partly settled case, when anybody who can act opens it, then the page no longer says "It can only be settled further"; the owner and approvers may hand it over, and any other trader reads who can | test `only possible actions are offered`, in both files, extended (red at Step 2) |
| S21 (round 0) | interaction | Given Nadia's page still shows Nora as the owner and Nora has given the case to Niels, when Nadia approves, then it counts (200), and the notice says "Nora Lind handed it over to Niels Aro before that" and to tell Niels; when Nadia's handover to Noah counts in the same way, the notice says the same | test `the words follow the owner`, extended (red at Step 2) |
| S22 (round 0) | interaction | Given a handover to a colleague, to the reader, or by an approver to themselves, when it is news in an open dialog or in a notice, then it reads "handed it over to Niels Aro", "handed it over to you" or "took it over"; every sentence built from the name of the action is English, never "You did not handover the case" | tests `an act on a case that changed hands is explained` and `the history is complete`, extended (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests** of the table. In component tests the server of `test-server.ts` answers.

- [x] **Step 2: Run them and see them fail.** `pnpm test:unit` and `pnpm build && pnpm test:e2e tests/case.spec.ts tests/journey.spec.ts
  tests/upgrade.spec.ts tests/roles.spec.ts`. Expected: only the new and extended tests fail.

- [x] **Step 3: Rights and words.** `CaseAction` gets `handover`: offered in the three open statuses to the owner and to approvers. `mayReject` asks
  `hasOwned`, `cancelling` asks `isOwner`. Every text that names `createdBy` because of a right or as the person to tell names the owner; facts
  keep the creator and gain the owner. Go through each use of `createdBy` in `pages/case.tsx` and `pages/case/**`, and each sentence
  that names the creator without it ("The person who created a case cannot approve it."). `case.spec.ts` lists the buttons too, in `a large case is approved by two
  people on the screen`; the PR names every existing test that changes.
  The new button joins the expected lists of `journey.spec.ts`, `upgrade.spec.ts` and `roles.spec.ts`, and the handover its `ACTIONS`; the PR names these
  tests. Task 08 adds the new cases there.

- [x] **Step 4: The dialog.** `useTeam` in `queries.ts`. The field is a `select` with names and roles, empty at first; "You" is said of the reader. The
  dialog shows what the handover changes: the new owner may cancel and hand on, the old one no longer (except an approver, by the role), and S5. The
  body is `HandoverRequest`; an empty note is left out.

- [x] **Step 5: What became of it.** The attempt goes the way of `decide`, but `decide` rests on "repeating is safe" and on the action disappearing once
  it counted, and neither holds for an approver's handover (S13): the history decides. `Attempt` gets the receiver, which is kept like the note. A 403 also loads the case again, for every action. `indexOfOwn` finds the handover by the person to
  the chosen receiver. "Sending it again is safe" is said only where it is true. The success notice takes the focus and leads back to the list.

- [x] **Step 6: The history.** The nth `HANDED_OVER` leads from the nth to the next of `[...previousOwners, owner]` (D35), in one function that `historyWords` and
  `deedWords` use. The helper `caseOf` in `case.test.tsx` has to move the owner with each handover and keep a valid status.

- [x] **Step 7: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [x] **Step 8: Write D38, D28 and D30, commit**, then the UX review through `core:pr`: the case before and after as Nora, Niels, Nadia and Adam, the dialog with a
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

Expected: all green; proves S1 to S22.

## Done when

- The owner and approvers hand a case over on the screen, only to people who can receive it, and know its price (S1, S2, S4 to S7, S15 to S18).
- Everybody is offered what they may do, and the words name the owner (S3, S11, S19 to S21); the history tells every handover (S10, S22).
- A lost answer or a colleague's act is told truly (S8, S9, S13, S14), and long texts, small screens and the keyboard hold (S12).
