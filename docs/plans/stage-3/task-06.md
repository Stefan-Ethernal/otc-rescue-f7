# Task 06 — Owner in the lists

**Goal:** People see whose case it is, narrow the list and its file to their own with one press, and approvers are asked only for cases that
they may decide on.

**Estimate:** 0.7 h. **Branch:** `feat/06-owner-lists`.
**PR title:** `feat(web): show the owner and narrow the list to one's own cases`.

**Touches:**

- Modify: `apps/web/src/pages/cases.tsx`, `apps/web/src/pages/cases/case-filters.tsx`, `apps/web/src/pages/cases/list-address.ts`,
  `apps/web/src/pages/cases/list-address.test.ts`, `apps/web/src/pages/cases/case-table.tsx`, `apps/web/src/pages/cases/cases.test.tsx`
- Modify: `apps/web/src/pages/approvals.tsx`, `apps/web/src/pages/approvals.test.tsx`, `apps/web/src/lib/approval-words.ts` (new functions
  only)
- Modify: `apps/web/src/pages/new-request/same-trades.tsx`, `apps/web/src/pages/new-request/new-request.test.tsx`
- Modify: `apps/web/src/lib/search.test.ts` (a table for `umlautAdvice`: `Soehne`, `Baer`, `MUELLER` give the advice; `Müller`, `nobody` and an empty text give none)
- Modify: `e2e/tests/cases.spec.ts`, `e2e/tests/approvals.spec.ts`, `DECISIONS.md` (D19: the address)

**Interfaces:**

- Consumes: `Case.owner`, `Case.previousOwners`, `hasOwned`, `isOwner`, `waitsFor`, `mine` (05).
- Produces: `/cases?mine=true` as an address. `pages/case.tsx`, `pages/case/**`, `lib/queries.ts` and `e2e/tests/case.spec.ts` belong to task 07,
  which runs beside this one.

## Scenarios

| Id | Kind | Given / When / Then | Proof |
| --- | --- | --- | --- |
| S1 | happy | Given Nora with own, given and received cases, when she chooses "Only my cases", then the list has those she owns, the count says how many, the address has `mine=true`, and Back leads to the list before | test `the list is narrowed to one's own cases` in `cases.spec.ts` (red at Step 2) |
| S2 | happy | Given that list with a search and a status, when saved as a file, then the file has exactly its cases, all pages | same test (red at Step 2) |
| S3 | negative | Given `?mine=yes`, `?mine=` or `?mine=true&mine=false` in the address, when opened, then `yes` and the empty value are dropped, and of the repeated value the first counts (`?mine=true`) | test `wrong values are dropped` in `list-address.test.ts`, extended (red at Step 2) |
| S4 | negative | Given Adam, when he opens the list or an address with `mine=true`, then he is not offered the choice and sees the cases of both teams: he owns none | test `an administrator is not asked for own cases` in `cases.test.tsx` (red at Step 2) |
| S5 | happy | Given a case that Nora created and Niels owns, when listed, then the row says who owns it and who created it; for a case never handed over it names the person once | test `the list says whose case it is` in `cases.test.tsx` (red at Step 2) |
| S6 | negative | Given nobody's case matches `mine`, when shown, then the page says that no case belongs to the person and how to see those of the team, not that there are none | test `no own case is not no case` in `cases.test.tsx` (red at Step 2) |
| S7 | interaction | Given pending cases that Nadia created and gave away, received and gave away, owns now, or took nothing to do with, when she opens Approvals, then only the last waits for her decision; the others stand under a heading that is true for all three | test `approvals asks nobody who has owned the case` in `approvals.test.tsx` (red at Step 2) |
| S8 | negative | Given a case that needs two approvals, when Approvals says who may give the second, then it leaves out the owner, everybody who owned it and who approved, by name, without saying that they are approvers | test `the second approver is somebody without a part in it` in `approvals.test.tsx` (red at Step 2) |
| S9 | interaction | Given the list at 390 and 1280 px in both schemes, when used by keyboard, then the choice is reachable and named, and the accessibility check finds nothing | test `the list is accessible at both widths`, extended (red at Step 2) |
| S10 (round 0) | negative | Given Adam opens `?mine=true&status=PENDING&page=2`, when the page loads, then no request carries `mine`, no text about missing cases flashes, `mine` leaves the address by `replace`, and status and page stay | test `an administrator is not asked for own cases`, extended with the recorded requests and the `MutationObserver` of `wrong values and an unknown desk` (red at Step 2) |
| S11 (round 0) | negative | Given "Only my cases" with a search or a status that matches none of Nora's cases, when shown, then the page says that none of her cases matches, not that she owns none, and names the checkbox among the things to change; with `q=Mueller` the advice of `umlautAdvice` stays | test `no own case is not no case`, extended with `?mine=true&status=SETTLED` and `?mine=true&q=Mueller` (red at Step 2) |
| S12 (round 0) | negative | Given `?mine=true` alone, when "Clear the filters" is pressed, then the button was there, the address is `/cases`, the checkbox is off and the focus stays in the page; `?mine=yes` is repaired to `/cases` and sent to no API | tests `clearing the filters keeps the focus` and `a broken address is repaired` in `cases.test.tsx`, and `a page alone narrows nothing` in `list-address.test.ts`, extended (red at Step 2) |
| S13 (round 0) | interaction | Given Nora's address with `mine=true`, when Niels opens it, then he sees the cases that he owns and the checkbox is on; D19 says that this link shows each reader their own cases | test `the list is narrowed to one's own cases`, extended with a second person (red at Step 2) |
| S14 (round 0) | interaction | Given pending cases without an approval that Nadia received, or created and gave away, when she opens Approvals, then no card says "Your approval is enough" or "After yours"; every card, also under "Waiting for your decision", names the owner, and the creator where they differ | test `approvals asks nobody who has owned the case`, extended (red at Step 2) |
| S15 (round 0) | negative | Given Nadia created a case and gave it to Noah, also an approver, and it has no approval yet, when either opens Approvals, then the text leaves out both by name, and for two approvals it does not say "at least three in your team" | test `the second approver is somebody without a part in it`, extended for one and for two approvals needed (red at Step 2) |
| S16 (round 0) | negative | Given Nora gave a case to Niels and got it back, or Nadia owned it twice, when Approvals says who is left out, then each name stands once and the reader is only "you" | same test, with an owner who is also in `previousOwners` and a name twice in it (red at Step 2) |
| S17 (round 0) | happy | Given an equal trade that Nadia created and Niels owns, when Nora confirms a new request, then the notice names Niels as the owner and Nadia as the creator; for a case never handed over it names the person once | test `a case that is already there is named` in `new-request.test.tsx`, extended (red at Step 2) |
| S18 (round 0) | interaction | Given cases whose owner and creator are different people with the longest names, when the list is shown from 320 to 1280 px and Approvals at 390 and 1280 px, then nothing is wider than its box, badge and number stay apart, and the accessibility check finds nothing | tests `the list fits between phone and desk` in `cases.spec.ts` and `approvals with every section is accessible at both widths` in `approvals.spec.ts`, with other owners in `largeCase` and `longCase` (red at Step 2) |

## Steps

- [x] **Step 1: Write the failing tests** of the table.

- [x] **Step 2: Run them and see them fail.** `pnpm test:unit` and `pnpm build && pnpm test:e2e tests/cases.spec.ts tests/approvals.spec.ts`. Expected: only
  the new and extended tests fail. S7 needs another heading than "Created by you", so the tests of `approvals.test.tsx` and `approvals.spec.ts` that expect it
  change too; the PR names each.

- [x] **Step 3: Narrow.** `CaseList` gets `readonly mine: boolean`; `readList`, `paramsOf`, `isNarrowed`, `EVERY_CASE` follow, so the list, the file and
  the link agree. For an administrator it is dropped before the list is asked for
  (S10). A checkbox "Only my cases" stands with the filters. The words of an empty
  list name it and keep `umlautAdvice` (S11).

- [x] **Step 4: Show the owner.** The table says "Owner" with "created by" below where they differ; the date of the creation stays; the card on a phone too. The list of equal trades on the
  new request names the owner as well where it is somebody else.

- [x] **Step 5: Approvals.** What one owns or has owned leaves "Waiting for your decision" and stands together, with words that fit an owner, a former
  owner and the creator. For a case never handed over the sentence stays as it is ("other than you and Nora Lind, who created it"). `TWO_BESIDES_YOU` stays
  unchanged for the new request, and Approvals uses it only where one person is left out. "Waiting since" and what else is there stays.

- [x] **Step 6: Run them and see them pass.** The commands of Step 2. Expected: all pass.

- [ ] **Step 7: Commit**, then the UX review of the list (own, all, empty) and of Approvals as Nora, Nadia and Adam, through `core:pr`.

  ```bash
  git add apps/web e2e DECISIONS.md
  git commit -m "feat(web): show the owner and narrow the list to one's own cases"
  ```

## Verify

```bash
flock /tmp/otc-check.lock pnpm check
pnpm check:acceptance & pnpm check:contract & wait
flock /tmp/otc-check-clone.lock pnpm check:clone
```

Expected: all green; proves S1 to S18.

## Done when

- One press shows the own cases, the file and the link follow (S1 to S3, S12, S13), an administrator is not offered it (S4, S10), and an empty list says why (S6, S11).
- Everybody sees whose case it is (S5, S17), at every width (S9, S18).
- Approvers are asked only for what they may decide (S7, S8, S14 to S16).
