# Task 09 deviations

- Decided (class 4): `nextStatus` returns `Exclude<CaseStatus, 'PENDING'> | null`. Evidence: `CaseChange.type` has no `PENDING`, and `as` is forbidden outside tests. Undo: none sensible.
- Decided (class 4): the warning about ids of the other team needs the `User` in `requireClient` and one more lookup in `CaseStore`, after a refusal only. Evidence: `find` and `lock` answer `null` in both cases, and locking before the team check would let one team block the other. Undo: remove the method and the warning.
