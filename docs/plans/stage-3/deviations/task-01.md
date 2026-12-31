# Task 01 deviations

- Two test files join Touches, `apps/api/test/case-export.e2e-spec.ts` and `apps/web/src/pages/case/case.test.tsx`. Why: the first builds a `CaseChange` and would not compile, the second is the only proof that the page reads the new event type; no other task of wave 1 touches them. Approved by: docs/brief-3.md (decide yourself).
- Decided (class 4): the expected answers of stage 2 use the stored settled amounts. Evidence: `answersOfStage1` assumes one settlement of the whole amount. Undo: restore the row S6.
- Decided (class 4): the tests that share `caseRow` are red at Step 4 as well. Evidence: `caseRow` in `database.e2e-spec.ts` needs `ownerId`. Undo: restore Step 4.
- Decided (class 4): Step 7 starts the built server directly. Evidence: `pnpm start` runs `db:migrate` first (`package.json`). Undo: restore Step 7.
- Decided (class 4): the note of a handover is labelled "Note" in the history. Evidence: the brief calls it a note. Undo: restore the label expression in `case-history.tsx`.
- Decided (class 4): the dot of `HANDED_OVER` has the colour of `CREATED`. Evidence: the other colours stand for a status. Undo: change its line in `dots`.
- Decided (class 4): `CaseStore.find` names each field instead of spreading the row. Evidence: the spread carried a raw `ownerId` that `append` would have left stale. Undo: restore the spread.
- Decided (class 4): the README names the migration of this task as the example of a backfill. Evidence: it is the simpler one. Undo: restore the older name.
- Decided (class 4): the test of S1 has one name per stage, with `, stage 1` or `, stage 2` at its end. Evidence: it is one test with two sets of data. Undo: rename it.
- For task 05: `scripts/contract-check.ts` has its own list of event types without `HANDED_OVER`: add it. Why: found while implementing task 01, outside its Touches. Approved by: main session.
- For task 07: `deedWords` in `case-history.tsx` would say "handed over it" for `HANDED_OVER`: it has to name the receiver. Why: found while implementing task 01, where nothing can reach it. Approved by: main session.
- Decided (class 4): the file `contract.prisma` keeps its layout, and the receiver of an event has no index, with a comment why. Evidence: code review round 1, two minors; the emitted contract is byte for byte the same. Undo: revert `00f09f0`.
