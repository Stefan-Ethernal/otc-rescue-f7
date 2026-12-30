# Task 08 deviations

- Decided (class 3): a `page` above 2^53 - 1 is 400, one up to it is an empty page. Evidence: a larger number cannot be written back exactly in `CasePage.page`. Undo: change the limit in `case-list-query.ts`.
- Decided (class 3): no index on `(createdAt, seq)` for administrators. Evidence: the whole request stays under 100 ms; the index cut the deep-page statement to 3 ms but costs every write. Undo: add `@@index([createdAt, seq])` and plan a migration.
- Decided (class 4): a page is read in two statements, `seq` first, then rows with names. Evidence: the timings above. Undo: put the names back into the first query.
- Decided (class 3): a person who is no administrator and has no team gets 500, not every case. Evidence: `ClientsService` does the same; tested. Undo: `visibleTo` in `case-list-query.ts`.
- Decided (class 4): `related()` is repeated in `case-list.service.ts`. Evidence: it is private in `case-store.ts`, which task 09 is changing. Undo: export it there and import it.
- Decided (class 4): the file name stands without quotes in `Content-Disposition`, as Express's `attachment()` writes it. Evidence: valid for a name without spaces. Undo: set the header by hand.
- For task 12: `q` is searched as sent, so trim it; the export ignores `page` and `pageSize`, a wrong `status` is 400 there too; its header reads `attachment; filename=otc-cases-2027-03-10.csv` without quotes, so prove that `download()` finds the name. Why: how task 08 built it. Approved by: main session.
- Two tests failed now and then on a busy machine (`a suite drops only its own databases`, and once a refused `DROP DATABASE`); task 05 made both steady. Why: seen by task 08 in 3 of 5 runs at a load of 20 to 70 on 16 cores. Approved by: main session.
- Decided (class 3): a `q` above 200 code points finds nothing instead of being refused. Evidence: a client's name has at most 200 (D11), and `spec/api.md` names no limit. Undo: the check in `case-list-query.ts`.
- For task 15: `REPORT.md` names as a gap that nothing limits exports that run at once: 20,000 cases took 1.7 to 5.6 s and are held in memory. Why: security review finding 3 of task 08 (low). Approved by: main session.
- Decided (class 4): `LONGEST_CLIENT_NAME = 200` stands in `case-list-query.ts` beside the private `MAX_NAME_LENGTH` of `client-file.ts`. Evidence: that file is outside Touches. Undo: export that one and import it.
