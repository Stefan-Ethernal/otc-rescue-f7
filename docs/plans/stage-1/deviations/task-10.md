# Task 10 deviations

- Ten scenario rows of round 0 (S10 to S19) were added, and the commands name the package. Why: findings of round 0. Approved by: main session.
- Decided (class 3): `expectAccessible` moves to `e2e/support/accessibility.ts`. Evidence: Playwright does not let one test file import another, and the tasks 11 to 13 need it. Undo: move it back into the sign-in tests.
- Decided (class 3): the empty list of clients is shown in Playwright by answering `GET /api/clients` with `[]` through `page.route`, for this state only. Evidence: every person of the seed sees clients. Undo: a fixture that removes them.
- Decided (class 4): the template holds only the header line; the example line stands on the page. Evidence: an imported example would be a client that nobody can delete. Undo: add the line to the template.
- For task 11: in component and unit commands use `pnpm --filter @otc/web test:unit <filter>`; a filter at the root also goes to the API and fails there. Why: conflict of round 0 of task 10. Approved by: main session.
- For task 12: in component and unit commands use `pnpm --filter @otc/web test:unit <filter>`; a filter at the root also goes to the API and fails there. Why: conflict of round 0 of task 10. Approved by: main session.
- For task 13: in component and unit commands use `pnpm --filter @otc/web test:unit <filter>`; a filter at the root also goes to the API and fails there. Why: conflict of round 0 of task 10. Approved by: main session.
- Decided (class 3): the administrator's list also shows each client's id, as "Id for imports"; traders and approvers never see it. Evidence: a consent can only be renewed by a file that gives the id, and a wrong id adds a client nobody can delete. Undo: remove that column in `clients.tsx`.
- Decided (class 3): a running or finished import is still shown when Adam comes back to the page, until he signs out or reloads. Evidence: S8 and S11; a refusal that arrives while he is elsewhere would otherwise be lost. Undo: use the state of `useMutation` instead of `useLastImport`.
- Decided (class 3): a 500 counts as "not known whether imported", as a lost answer does. Evidence: `isRefusal` in `lib/api.ts`. Undo: `isOutcomeUnknown` in `import.tsx`.
- Decided (class 4): the choice is kept only when the outcome is unknown; after a refusal or a success the file has to be chosen again. Evidence: a file edited on disk can no longer be read (S12). Undo: `fileToKeep`.
- Decided (class 4): every result gets the focus, not only the errors. Evidence: on a phone it is below the button. Undo: `useFocusOnResult`.
- Decided (class 4): the file field is visually hidden inside a "Choose a file" label, and the page shows the name and size itself. Evidence: the browser's own text cannot follow a dropped file. Undo: `FilePicker`.
- For task 14: a Playwright test that changes clients restores the seed in `afterEach` with `resetData`. Why: the tests of a worker share one database. Approved by: main session.
- For task 15: dropping a file is proven in jsdom only, not with a real drag, and no screen reader was used. Why: not verified in task 10. Approved by: main session.
