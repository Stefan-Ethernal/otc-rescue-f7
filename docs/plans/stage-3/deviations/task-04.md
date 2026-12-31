# Task 04 deviations

- Decided (class 4): S3 has a test of its own. Evidence: one test cannot be green for S1 and red for S3 at Step 2. Undo: restore the row S3.
- The answer to Nora names Tidewater itself in another currency. Why: the limit is counted per currency (`trade-check.service.ts`), so she need not leave the desk. Approved by: docs/brief-3.md (decide yourself).
- Decided (class 4): the answer to Adam makes "CSV UTF-8" a condition and uses the words of the page. Evidence: the notice in `import.tsx` of task 02. Undo: restore Step 5.
- Decided (class 4): D33 says that trying amounts still finds what is left of a limit. Evidence: `assessAll` answers for every amount, as reason 7 asks. Undo: drop the sentence.
- Decided (class 4): the message of the API says "in this currency", the page names the currency. Evidence: the other reasons of the API are fixed phrases without values. Undo: change `OPEN_LIMIT_REACHED` in `REASON_WORDS`.
- Decided (class 4): the answer to Nora opens with "Nothing is broken" and says that our message left something out. Evidence: the goal of the task. Undo: drop that clause in `ANSWERS.md`.
- Decided (class 4): the answer to Nora no longer says that the other team's cases are "most likely" the cause; it states the rule. Evidence: UX and code review, both a major; the global constraint of the index and D33. Undo: restore the old sentence of Step 5.
- Decided (class 4): the hint "This would help" names the desk's minimum, its other currencies and searching again. Evidence: UX review, three majors; `min` and `currencies` are public facts of the desk (`GET /desks`). It adds `new-request/words.ts`, its test and `desk-choice.tsx` to the Touches. Undo: revert the commit.
- Decided (class 4): `ANSWERS.md` asks its sender to send each person only their own section. Evidence: code review; the two teams do not see each other's clients. Undo: drop the line.
