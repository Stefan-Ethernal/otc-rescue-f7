# Task 05 deviations

- Decided (class 3): `startServer` takes `{ databaseUrl, cwd? }`; the index is updated. Evidence: tests never touch the database that `DATABASE_URL` names. Undo: none sensible.
- Decided (class 3): the frame asks for the session again when its tab gets the focus and on navigation. Evidence: tabs share one cookie, so another tab can change the person (S13). Undo: remove the refetch in `session.tsx`.
- Decided (class 4): the schema for errors takes any text as `code`. Evidence: a 500 carries `INTERNAL_ERROR`. Undo: none sensible.
- For task 14: `startServer` takes `{ databaseUrl, cwd? }`. Why: conflict of round 0. Approved by: main session.
- For task 10: the first page task (10 to 13) whose page opens a `Dialog` proves in Playwright that the focus goes in and comes back; jsdom cannot. Why: conflict of round 0. Approved by: main session.
- For task 11: the first page task (10 to 13) whose page opens a `Dialog` proves in Playwright that the focus goes in and comes back; jsdom cannot. Why: conflict of round 0. Approved by: main session.
- For task 12: the first page task (10 to 13) whose page opens a `Dialog` proves in Playwright that the focus goes in and comes back; jsdom cannot. Why: conflict of round 0. Approved by: main session.
- For task 13: the first page task (10 to 13) whose page opens a `Dialog` proves in Playwright that the focus goes in and comes back; jsdom cannot. Why: conflict of round 0. Approved by: main session.
