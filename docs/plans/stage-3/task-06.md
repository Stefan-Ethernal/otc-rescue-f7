# Task 06 — Owner in the lists

**Goal:** People see whose case it is, narrow the list and its file to their own with one press, and approvers are asked only for cases that
they may decide on.

**Estimate:** 0.7 h. **Branch:** `feat/06-owner-lists`.
**PR title:** `feat(web): show the owner and narrow the list to one's own cases`.

**Touches:**

- Modify: `apps/web/src/pages/cases.tsx`, `apps/web/src/pages/cases/case-filters.tsx`, `apps/web/src/pages/cases/list-address.ts`,
  `apps/web/src/pages/cases/list-address.test.ts`, `apps/web/src/pages/cases/case-table.tsx`, `apps/web/src/pages/cases/cases.test.tsx`
- Modify: `apps/web/src/pages/approvals.tsx`, `apps/web/src/pages/approvals.test.tsx`, `apps/web/src/lib/approval-words.ts` (new functions
  only), `apps/web/src/frame.test.tsx`
- Modify: `apps/web/src/pages/new-request/same-trades.tsx`, `apps/web/src/pages/new-request/new-request.test.tsx`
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
| S3 | negative | Given `?mine=yes`, `?mine=` or `?mine=true&mine=false` in the address, when opened, then the meaningless is dropped and no error is shown; "Clear the filters" clears it too | test `the address says only what has a meaning`, extended (red at Step 2) |
| S4 | negative | Given Adam, when he opens the list or an address with `mine=true`, then he is not offered the choice and sees the cases of both teams: he owns none | test `an administrator is not asked for own cases` in `cases.test.tsx` (red at Step 2) |
| S5 | happy | Given a case that Nora created and Niels owns, when listed, then the row says who owns it and who created it; for a case never handed over it names the person once | test `the list says whose case it is` in `cases.test.tsx` (red at Step 2) |
| S6 | negative | Given nobody's case matches `mine`, when shown, then the page says that no case belongs to the person and how to see those of the team, not that there are none | test `no own case is not no case` in `cases.test.tsx` (red at Step 2) |
| S7 | interaction | Given pending cases that Nadia created and gave away, received and gave away, owns now, or took nothing to do with, when she opens Approvals, then only the last waits for her decision and is counted in the navigation; the others stand under a heading that is true for all three | test `approvals asks nobody who has owned the case` in `approvals.test.tsx`, and `frame.test.tsx` for the number (red at Step 2) |
| S8 | negative | Given a case that needs two approvals, when Approvals says who may give the second, then it leaves out the owner, everybody who owned it and who approved, by name, without saying that they are approvers | test `the second approver is somebody without a part in it` in `approvals.test.tsx` (red at Step 2) |
| S9 | interaction | Given the list at 390 and 1280 px in both schemes, when used by keyboard, then the choice is reachable and named, and the accessibility check finds nothing | test `the list is accessible at both widths`, extended (red at Step 2) |

## Steps

- [ ] **Step 1: Write the failing tests** of the table.

- [ ] **Step 2: Run them and see them fail.** `pnpm test:unit` and `pnpm build && pnpm test:e2e tests/cases.spec.ts tests/approvals.spec.ts`. Expected: only
  the new and extended tests fail.

- [ ] **Step 3: Narrow.** `CaseList` gets `readonly mine: boolean`; `readList`, `paramsOf`, `isNarrowed`, `EVERY_CASE` follow, so the list, the file and
  the link agree. For an administrator the page drops it from the address. A checkbox "Only my cases" stands with the filters. The words of an empty
  list name it.

- [ ] **Step 4: Show the owner.** The table says "Owner" with "created by" below where they differ; the card on a phone too. The list of equal trades on the
  new request names the owner as well where it is somebody else.

- [ ] **Step 5: Approvals.** What one owns or has owned leaves "Waiting for your decision" and stands together, with words that fit an owner, a former
  owner and the creator. "Waiting since" and what else is there stays.

- [ ] **Step 6: Run them and see them pass.** The commands of Step 2. Expected: all pass.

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

Expected: all green; proves S1 to S9.

## Done when

- One press shows the own cases, the file and the link follow (S1 to S3), an administrator is not offered it (S4), and an empty list says why (S6).
- Everybody sees whose case it is (S5), at both widths (S9).
- Approvers are asked only for what they may decide (S7, S8).
