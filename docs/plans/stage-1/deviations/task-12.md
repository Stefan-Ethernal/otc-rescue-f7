# Task 12 deviations

- Eight scenario rows of round 0 (S11 to S18) were added, and the commands name the package. Why: findings of round 0. Approved by: main session.
- Decided (class 3): the search box keeps its own text while somebody types; the address stays the only source of the list and the export. Evidence: the router applies an address in a transition, so a box fed by it can lose letters. Undo: feed the box from the address.
- Decided (class 3): the first letter of a run of typing adds an entry to the history, the following ones replace it. Evidence: S3 wants Back to lead to what was before, page 3 included. Undo: replace always.
- Decided (class 3): an unknown desk in the address is dropped by the page after the desks are loaded. Evidence: the API answers an unknown desk with an empty list. Undo: show the empty list.
- Decided (class 4): twelve-digit amounts are shown in the tests through `page.route`. Evidence: no desk of the seed takes more than 5,000,000.00. Undo: other desks in a fixture.
- Decided (class 4): the address holds the trimmed search text. Evidence: S11, one spelling per list. Undo: trim in `listPath` and `exportPath`.
- Decided (class 4): a broken address is rewritten in place; of a repeated value the first counts. Evidence: S5, S14. Undo: remove `useRepairedAddress`, which also drops unknown desks.
- Decided (class 4): one `Clear the filters` button, beside the count, not in the empty state. Evidence: a second one vanished under the pointer while loading. Undo: pass an `action` to that `EmptyState`.
- Decided (class 4): approved cases also say "Waiting to be settled". Evidence: the brief asks what waits. Undo: empty `nextSteps`.
- Decided (class 4): cards below 1024 px, and the page's own `New request` button is hidden on a phone. Evidence: screenshots; the bottom navigation has it. Undo: the `lg:` and `max-sm:hidden` classes.
- Decided (class 4): each letter sends a request, without a delay. Evidence: S4 holds through the query key. Undo: delay the navigation in `SearchBox`.
- Decided (class 4): the saved file's name carries the time (UTC) beside the server's day. Evidence: UX review, two files of one day had one name on the page and another on the disk. Undo: `withTime` in `save-export.ts`.
- Decided (class 4): the status filter says "Approved, waiting to be settled" instead of offering both open statuses at once. Evidence: UX review; the specified API takes one status. Undo: `StatusOptions`.
- Decided (class 4): not taken over from the UX review: a button that copies the link of the list, and a denser phone layout; from the code review: another button text during a refresh in the background. Evidence: the address bar has the link, side by side the choices were cut off, and a text that flickers at each return to the window helps nobody. Undo: a follow-up task.
- For task 15: an export that still runs when its person signs out is saved afterwards, and the words of a search stay in the history of the tab. Why: the two low findings of the security review. Approved by: main session.
