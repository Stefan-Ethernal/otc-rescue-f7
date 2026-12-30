# Task 06 deviations

- Decided (class 3): the 422 of an import names at most the first 10,000 wrong lines; its message gives the full number. Evidence: a 5 MB file can hold about 2.6 million wrong lines, an answer of about 169 MB, and a file may have 1,000 clients, so every mistake of a real file is named. Undo: remove the limit in `client-import.service.ts`.
- Decided (class 4): the test of S3 signs in at midnight of 2027-03-11. Evidence: a session from 09:00 is over by then, and D2 accepts a request dated before the sign-in. Undo: none needed.
- For task 10: the 422 of an import lists at most 10,000 wrong lines and gives the full number in its message, so show the message above the list. Why: conflict of round 0. Approved by: main session.
- Decided (class 4): above 10,000 wrong lines the message ends with "The list has only the first 10,000." Evidence: the product promises every wrong line, so a cut list has to say so. Undo: drop the last two lines of `messageFor`.
- Decided (class 4): the import lock uses PostgreSQL's two-part advisory key. Evidence: signing in uses one-part keys, and the two key spaces do not overlap. Undo: change `waitForOtherImports`.
- Decided (class 4): a trader or approver without a team gets a 500, not all clients. Evidence: only the role `ADMIN` may see both teams. Undo: change `visibleTo` in `clients.service.ts`.
- Decided (class 4): fee tiers are parsed with Zod when read. Evidence: the column is JSON, which the database does not check. Undo: remove `feeTiers` in `desks.service.ts`.
- For task 10: an empty file answers 422 with an error on line 1, a file with only the header 200 with zeros. Why: how task 06 built it. Approved by: main session.
- A successful import is logged with the user id and the counts (S18), and a person without a team is tested (S19). Why: security review findings 1 and 3. Approved by: main session.
- Imports waiting for each other hold a database connection each, so ten or more at once by an administrator slow everybody down; `REPORT.md` names it as a gap. Why: security review finding 2 (low); only administrators can do it. Approved by: main session.
- For task 15: `REPORT.md` names as a gap that many simultaneous imports by an administrator can use up the database pool, and that the worst 5 MB file blocks the process for 0.7 to 1.8 s. Why: security review finding 2 of task 06. Approved by: main session.
- Decided (class 4): the import line is logged at level `log`, worded like the sign-in lines. Evidence: `SessionService` logs successes that way. Undo: change the line in `importFile`.
- Decided (class 4): tasks 06 and 07 merge as soon as they are ready, before 05. Evidence: the three share no source file, and 05 waits for its UX review. Undo: none needed.
