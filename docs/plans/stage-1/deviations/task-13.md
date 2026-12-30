# Task 13 deviations

- Ten scenario rows of round 0 (S17 to S26) were added, the Touches got the shared query, the test server, `session.tsx` and two Playwright files, and the commands name the package. Why: findings of round 0. Approved by: main session.
- The case of the late 401 is added to the test `a sign-out that fails late brings nobody back` in `frame.test.tsx`, where that test is. Why: conflict of round 0. Approved by: main session.
- Decided (class 3): the case and the pending list are loaded again on the window's `focus` too. Evidence: TanStack Query listens only to `visibilitychange`, so moving between two visible windows would reload nothing. Undo: remove the listener.
- Decided (class 4): the test server answers the question for pending cases with an empty page unless a test says otherwise. Evidence: the frame asks it for every approver, and a request without a handler fails a test. Undo: a handler in each test.
