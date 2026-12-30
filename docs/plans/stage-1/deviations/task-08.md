# Task 08 deviations

- Decided (class 3): a `page` above 2^53 - 1 is 400, one up to it is an empty page. Evidence: a larger number cannot be written back exactly in `CasePage.page`. Undo: change the limit in `case-list-query.ts`.
