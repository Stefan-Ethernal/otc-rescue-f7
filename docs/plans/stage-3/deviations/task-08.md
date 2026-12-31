# Task 08 deviations

- Decided (class 4): the rows S1 to S8 ask only for what no test proves yet. Evidence: round 0 named the test that proves each other part. Undo: restore the rows.
- Decided (class 4): Step 4 is run by the main session, with scripts outside the repository. Evidence: it needs a clone and an old version, not a test that stays. Undo: none needed.
- Decided (class 4): two minors of the last review of task 07 are fixed here. Evidence: the full checks of task 07 had already run. Undo: revert the commit `fix(web)`.
- Decided (class 4): somebody who was sent the case and is still the one chosen is named once, as chosen. Evidence: `after a lost answer, also when somebody else is chosen since`. Undo: remove `if (receiver) others.delete(receiver.id)` in `Typed`.
- Decided (class 4): in S5 the handovers come before the approvals and settlements. Evidence: this allows every open status for each chain, and S4, S6 and S12 cover approval before handover. Undo: swap `handovers` and `steps` in `newCase`.
