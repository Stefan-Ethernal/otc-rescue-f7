# Task 05 deviations

- Decided (class 4): the example of a case in `spec/api.md` is a new one, with the owner Nora and no previous owners; the handed-over one stands in a comment. Evidence: `scripts/contract-check.ts` compares the example with the first case of a new database. Undo: change the check.
- Decided (class 4): new shapes stand after `Case` in `spec/api.md`, and the check of the handover has its own event. Evidence: the check reads examples by place, and its helper `action` expects the event to equal the status. Undo: change both.
- Decided (class 4): test data that overrides only `createdBy` overrides `owner` too. Evidence: `case.test.tsx` would offer an approver their own case. Undo: none needed.
- Decided (class 4): a receiver who is not found is logged without what was sent. Evidence: S26. Undo: add the id to the warning in `findReceiver`.
- Decided (class 4): `mine` stays the text `true` or `false` inside the filter. Evidence: the other filters work the same way. Undo: transform it in `caseFilter`.
- Decided (class 4): D30 says that `GET /api/team` exists, and D12 names the note of a handover. Evidence: the index asks to correct entries that a task makes untrue. Undo: revert those lines.
- Decided (class 4): settlement and cancellation races have their own test, `a handover and a settlement or a cancellation that meet do not both succeed`. Evidence: the name in S10 speaks only of approvals. Undo: merge the tests.
- Decided (class 4): `GET /api/team` lists traders and approvers only. Evidence: code review; the handover accepts nobody else. Undo: remove the role condition in `team.service.ts`.
- Decided (class 4): a handover refused with `HAS_APPROVED` is logged with the ids of sender, case and receiver. Evidence: security review; the other refusals about rights are logged. Undo: remove the warning in `requireNewOwner`.
