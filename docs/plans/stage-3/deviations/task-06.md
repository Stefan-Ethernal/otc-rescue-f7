# Task 06 deviations

- Decided (class 4): round 0 found that `search.test.ts` was missing from the Touches; it was added. Evidence: the note for task 06 in `deviations/task-03.md`. Undo: remove the line.
- Decided (class 4): the owner has a column of its own and "Created" keeps only the date. Evidence: screenshots at 390, 1024 and 1280 px, and the width test from 320 px. Undo: `case-table.tsx`.
- Decided (class 4): the checkbox has its own row below the filters at every width. Evidence: beside them, the choices of status and desk would get narrower at 1024 px. Undo: the label's class in `case-filters.tsx`.
- Decided (class 4): a card of Approvals shows "Owner" instead of "Created by" for a case never handed over. Evidence: S14, the creator only where they differ. Undo: `peopleOf` in `approvals.tsx`.
- Decided (class 3): `mine=false` is also dropped from the address. Evidence: D37, it narrows nothing. Undo: `readList`.
- Decided (class 3): the new sentences depend on whether the case was ever handed over; otherwise the old ones stay word for word. Evidence: Step 5. Undo: `progressWords`.
