# Task 06 deviations

- Decided (class 4): round 0 found that `search.test.ts` was missing from the Touches; it was added. Evidence: the note for task 06 in `deviations/task-03.md`. Undo: remove the line.
- Decided (class 4): the owner has a column of its own and "Created" keeps only the date. Evidence: screenshots at 390, 1024 and 1280 px, and the width test from 320 px. Undo: `case-table.tsx`.
- Decided (class 4): the checkbox has its own row below the filters at every width. Evidence: beside them, the choices of status and desk would get narrower at 1024 px. Undo: the label's class in `case-filters.tsx`.
- Decided (class 4): a card of Approvals shows "Owner" instead of "Created by" for a case never handed over. Evidence: S14, the creator only where they differ. Undo: `peopleOf` in `approvals.tsx`. Overturned (2026-12-31): the card says "Owner and creator" there, see below.
- Decided (class 3): `mine=false` is also dropped from the address. Evidence: D37, it narrows nothing. Undo: `readList`.
- Decided (class 3): the new sentences depend on whether the case was ever handed over; otherwise the old ones stay word for word. Evidence: Step 5. Undo: `progressWords`.
- Decided (class 4): the row and the card always say who created the case: "created it" under the owner, or "Owner and creator" on Approvals. Evidence: UX review, a major: a missing "created by" had to be guessed. The name still stands once (S5). Undo: `case-table.tsx`, `peopleOf` in `approvals.tsx`.
- Decided (class 4): the checkbox keeps its name and explains itself in a line below: only what one owns now. Evidence: UX review, a major; code review, the empty list was untrue for somebody who gave every case away. Undo: the hint in `case-filters.tsx`.
- Decided (class 4): Approvals does not name who can still approve, a major of the UX review. Evidence: S8 asks to name who is left out; the people of the team come with `useTeam`, which task 07 writes in the same wave; the application sends no message, and the card says whom it cannot be. Undo: a further change that uses `useTeam` on Approvals.
