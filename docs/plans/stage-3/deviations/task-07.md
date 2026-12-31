# Task 07 deviations

- Decided (class 4): round 0 found that an approval meanwhile does not refuse a handover; S9 says so now. Evidence: `actLocked` reads the case when the request arrives. Undo: restore the row S9.
- Decided (class 3): after a lost answer a handover is loaded and looked up before it is sent again. Evidence: S13; the API would accept an approver's repeat and take the case back from a later owner. Undo: call `decide` instead of `handOver` in `send`.
- Decided (class 3): while the case cannot be loaded after a lost handover or any 403, no action is offered. Evidence: S14; the rights on the old case are known to be wrong. Undo: the condition of `isUnresolved` in `useAttempt`.
- Decided (class 4): when an approver gives away somebody else's case, the history also says from whom. Evidence: S10 asks for giver and receiver. Undo: drop `origin` in `historyWords`.
- Decided (class 4): whoever takes a case over is told to tell the previous owner. Evidence: S17. Undo: `whom` in `afterHandover`.
- Decided (class 4): "Hand over" stands last and is a secondary button. Evidence: the order in S18; it does not move the trade on. Undo: `isAside` in `case.tsx`.
- Decided (class 4): `useTeam(isNeeded)` loads the team only for this dialog. Evidence: other dialogs do not need it. Undo: remove the parameter.
- Decided (class 4): the approval dialog shows "Owner" beside "Created by". Evidence: Step 3. Undo: one line in `DialogFacts`.
- Decided (class 4): the headline names the owner only if they took the case over themselves. Evidence: only an approver can do that, so it is never a needless remark about a trader. Undo: `isOwnerOut` in `standingOf`.
- Decided (class 4): "Who can act" names every owner except the reader, also without a handover. Evidence: UX review; the sentence holds for traders. Undo: `ownersOut` in `allowed-actions.ts`.
- Decided (class 3): D30 and D38 no longer turn down saying that a team has too few approvers. Evidence: UX review, a major: the team is loaded for the dialog. Undo: restore both paragraphs and `decidersWords`.
- Decided (class 4): the two columns of facts on a phone are set in `action-dialog.tsx`, not in `ui/facts.tsx`. Evidence: that file is outside the Touches. Undo: the wrapper in `DialogFacts`.
