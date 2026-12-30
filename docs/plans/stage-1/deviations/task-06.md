# Task 06 deviations

- Decided (class 3): the 422 of an import names at most the first 10,000 wrong lines; its message gives the full number. Evidence: a 5 MB file can hold about 2.6 million wrong lines, an answer of about 169 MB, and a file may have 1,000 clients, so every mistake of a real file is named. Undo: remove the limit in `client-import.service.ts`.
- Decided (class 4): the test of S3 signs in at midnight of 2027-03-11. Evidence: a session from 09:00 is over by then, and D2 accepts a request dated before the sign-in. Undo: none needed.
- For task 10: the 422 of an import lists at most 10,000 wrong lines and gives the full number in its message, so show the message above the list. Why: conflict of round 0. Approved by: main session.
