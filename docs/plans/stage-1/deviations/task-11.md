# Task 11 deviations

- Ten scenario rows of round 0 (S16 to S25) were added, S12 lost the half that task 05 already proves, and the commands name the package. Why: findings of round 0. Approved by: main session.
- Decided (class 3): only a parsed success or `isRefusal(error)` settles an open question, not the status of an answer. Evidence: a proxy can answer 200 or 403 with a page of its own. Undo: compare the status again.
- Decided (class 3): a refusal removes the `requestId`, the mark and the desk, and keeps the entry; a success removes the whole draft. Evidence: S7 keeps the entry, D6 ties a `requestId` to one request. Undo: end the whole draft.
- Decided (class 3): the draft keeps the desk's name and its fee as offered. Evidence: after a reload a new search could answer differently, because the stored case itself fills the desk's limit. Undo: search again after a reload.
- Decided (class 3): after looking at the cases, a person may say that the case is not there and start anew, with a warning that the first request may still arrive. Evidence: while the server keeps failing, the question would never end and block every other request. Undo: remove that button.
- Decided (class 3): the page knows the limit of 500,000.00 itself (`needsApproval`). Evidence: `spec/product.md` fixes the value and `spec/api.md` has no field for it. Undo: a field of the API.
