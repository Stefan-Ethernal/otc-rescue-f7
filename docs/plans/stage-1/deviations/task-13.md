# Task 13 deviations

- Ten scenario rows of round 0 (S17 to S26) were added, the Touches got the shared query, the test server, `session.tsx` and two Playwright files, and the commands name the package. Why: findings of round 0. Approved by: main session.
- The case of the late 401 is added to the test `a sign-out that fails late brings nobody back` in `frame.test.tsx`, where that test is. Why: conflict of round 0. Approved by: main session.
- Decided (class 3): the case and the pending list are loaded again on the window's `focus` too. Evidence: TanStack Query listens only to `visibilitychange`, so moving between two visible windows would reload nothing. Undo: remove the listener.
- Decided (class 4): the test server answers the question for pending cases with an empty page unless a test says otherwise. Evidence: the frame asks it for every approver, and a request without a handler fails a test. Undo: a handler in each test.
- Decided (class 4): the page judges an action by the case's history, not by the answer alone. Evidence: S11, S23, S24. Undo: `Outcome` in `case.tsx`.
- Decided (class 4): after a lost answer the case is loaded at once, so a counted action shows without repeating it. Evidence: S11. Undo: the `refetch` in `send`.
- Decided (class 4): when a colleague makes the action impossible, the dialog closes and the page's notice repeats what was typed; if it is still possible, the dialog stays with a warning. Evidence: S17. Undo: `isAsking` in `case.tsx`.
- Decided (class 4): the pending list is also loaded every minute. Evidence: the header never remounts, so the number would go stale. Undo: `refetchInterval` in `queries.ts`.
- Decided (class 4): the list is read again, up to three times, when its total changes between pages. Evidence: S20. Undo: `MAX_READINGS`.
- Decided (class 4): a late 401 also asks again while the current answer is still unknown. Evidence: another tab may just have signed in. Undo: `isReplaced` in `session.tsx`.
- Decided (class 4): on a phone a link under the status leads to the actions, which come after the facts. Evidence: screenshots. Undo: `LinkToActions`.
- Decided (class 4): S13 is two tests, one per colour scheme. Evidence: as one test it exceeded its 90 s limit. Undo: merge them.
- For task 14: `several refusals lead to signing in once` in `session.test.tsx` failed once in a full run on a busy machine and passed in six later runs; look for the cause when it fails again. Why: seen in task 13. Approved by: main session.
- Two scenario rows and Step 8 were added after the reviews. Why: 1 major and 1 minor (code), 1 low (security), 10 minors (UX). Approved by: main session.
- Decided (class 4): the case does not say whether the desk is open now, nor how much of its limit is left (UX minor 2), and the dialog's buttons are not sticky (UX minor 4). Evidence: the browser's clock is not the server's, the API gives no free limit, and the dialog scrolls. Undo: a field of the API; a sticky row.
- Decided (class 4): "Next: n cases wait for your decision" appears only after the person's own approval or rejection, and leaves out the case just decided. Evidence: Step 8; the list may be stale. Undo: `NextToDecide` in `case.tsx`.
- Decided (class 4): if any refusal reason does not pass by itself (such as no agreement), only rejecting is suggested. Evidence: waiting would not help. Undo: `nextStepWords` in `action-dialog.tsx`.
- Decided (class 4): the link's hidden text is "number of cases not known". Evidence: Step 8 leaves the wording open. Undo: `WaitingCount` in `frame.tsx`.
