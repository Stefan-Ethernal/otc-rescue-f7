# Task 03 deviations

- Touches gets `list-address.ts` with its test, `case-filters.tsx` and `action-dialog.tsx`. Why: round 0; the first two follow from task 01, the filter would otherwise show "Every status" over a narrowed list, and the dialog would promise that a partly settled case can be cancelled. Approved by: docs/brief-2.md (decide yourself).
- For task 04: the status "Partly settled" can already be chosen in `case-filters.tsx`; only its tests and words are left. Why: round 0 of task 03. Approved by: main session.
- Decided (class 4): missed events are checked before the state and the sum. Evidence: `case-actions.service.ts`, D23. Undo: restore the line of the task file.
- Decided (class 4): the race of S8 has an expectation of its own and uses `meet`. Evidence: `expectOneWinner` wants the type of the last event to equal the status. Undo: restore the line of the task file.
- Decided (class 4): `a trader settles a case of a colleague` is extended by a part. Evidence: it settles the whole case today. Undo: restore the line of the task file.
- Decided (class 4): the guard of S5 is the test of `case-actions.e2e-spec.ts`. Evidence: a unit test has the same title and turns red, because the status gets `settle`. Undo: restore the line of the task file.
- Decided (class 4): existing tests that compare whole cases or the file are red at Step 2 too. Evidence: `case-actions`, `case-creation` and `migration` compare with `toEqual`. Undo: restore the line of the task file.
- Decided (class 4): S24 replaces the test `nobody can act on a partly settled case yet` and `whyNot` changes too. Evidence: `allowed-actions.test.ts` demands the opposite today. Undo: restore the line of the task file.
- Decided (class 4): the headline of a partly settled case stays as it is. Evidence: it follows from the UX review of task 01. Undo: restore the line of the task file.
- Decided (class 4): the contract check has a check of its own for settling in parts. Evidence: `action` compares status and event with one value. Undo: restore the line of the task file.
- Decided (class 4): `order-of-checks.e2e-spec.ts` is not touched. Evidence: it tests probe routes only. Undo: restore the line of the task file.
