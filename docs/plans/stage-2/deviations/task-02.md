# Task 02 deviations

- Decided (class 4): missed events are checked before the state, as today. Evidence: `case-actions.service.ts` and the test in `case-races.e2e-spec.ts` that wants "Somebody else has just acted" from whoever loses. Undo: restore the line of the task file.
- Decided (class 4): `ALREADY_APPROVED` only while the case is still `PENDING`, else `INVALID_STATE`. Evidence: docs/brief-2.md: "that is still pending". Undo: restore the line of the task file.
- Decided (class 4): the command of Steps 2 and 4 runs `case-creation.e2e-spec.ts` too. Evidence: it is in Touches and compares whole cases. Undo: restore the line of the task file.
- Decided (class 4): existing tests that compare a whole case are red at Step 2 too. Evidence: `case-actions.e2e-spec.ts` and `migration.e2e-spec.ts` compare with `toEqual`. Undo: restore the line of the task file.
- Decided (class 4): the new races have expectations of their own. Evidence: `expectOneWinner` wants the type of the last event to equal the status. Undo: restore the line of the task file.
- Decided (class 4): the export is built without the approvals. Evidence: `case-list.service.ts` loads only the last note for it, and the file has no such column. Undo: restore the line of the task file.
- Decided (class 4): the contract check passes status and event type apart and signs Noah in early. Evidence: `scripts/contract-check.ts`: `action` compares both with one value, `checkErrors` locks his address. Undo: restore the line of the task file.
- Decided (class 4): `whyNot` is changed with `allowedActions`. Evidence: `allowed-actions.ts`: otherwise "Approve" disappears without a reason. Undo: restore the line of the task file.
- Decided (class 4): the words of the dialog and the news wait for task 05, the numbers of what waits for task 04. Evidence: the index gives those files to tasks 04 and 05. Undo: restore the line of the task file.
- Decided (class 4): S13 speaks of a trader, an administrator and an approver of South; the changed role is S18. Evidence: the two existing tests use other people. Undo: restore the line of the task file.
- Decided (class 4): the proofs in `docs/acceptance.md` get the new titles of tests. Evidence: `scripts/acceptance-check.ts` checks them too. Undo: restore the line of the task file.
