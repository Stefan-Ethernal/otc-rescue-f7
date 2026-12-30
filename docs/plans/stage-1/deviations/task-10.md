# Task 10 deviations

- Ten scenario rows of round 0 (S10 to S19) were added, and the commands name the package. Why: findings of round 0. Approved by: main session.
- Decided (class 3): `expectAccessible` moves to `e2e/support/accessibility.ts`. Evidence: Playwright does not let one test file import another, and the tasks 11 to 13 need it. Undo: move it back into the sign-in tests.
- Decided (class 3): the empty list of clients is shown in Playwright by answering `GET /api/clients` with `[]` through `page.route`, for this state only. Evidence: every person of the seed sees clients. Undo: a fixture that removes them.
- Decided (class 4): the template holds only the header line; the example line stands on the page. Evidence: an imported example would be a client that nobody can delete. Undo: add the line to the template.
- For task 11: in component and unit commands use `pnpm --filter @otc/web test:unit <filter>`; a filter at the root also goes to the API and fails there. Why: conflict of round 0 of task 10. Approved by: main session.
- For task 12: in component and unit commands use `pnpm --filter @otc/web test:unit <filter>`; a filter at the root also goes to the API and fails there. Why: conflict of round 0 of task 10. Approved by: main session.
- For task 13: in component and unit commands use `pnpm --filter @otc/web test:unit <filter>`; a filter at the root also goes to the API and fails there. Why: conflict of round 0 of task 10. Approved by: main session.
