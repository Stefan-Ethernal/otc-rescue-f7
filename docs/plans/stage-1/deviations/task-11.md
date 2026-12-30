# Task 11 deviations

- Ten scenario rows of round 0 (S16 to S25) were added, S12 lost the half that task 05 already proves, and the commands name the package. Why: findings of round 0. Approved by: main session.
- Decided (class 3): only a parsed success or `isRefusal(error)` settles an open question, not the status of an answer. Evidence: a proxy can answer 200 or 403 with a page of its own. Undo: compare the status again.
- Decided (class 3): a refusal removes the `requestId`, the mark and the desk, and keeps the entry; a success removes the whole draft. Evidence: S7 keeps the entry, D6 ties a `requestId` to one request. Undo: end the whole draft.
- Decided (class 3): the draft keeps the desk's name and its fee as offered. Evidence: after a reload a new search could answer differently, because the stored case itself fills the desk's limit. Undo: search again after a reload.
- Decided (class 3): after looking at the cases, a person may say that the case is not there and start anew, with a warning that the first request may still arrive. Evidence: while the server keeps failing, the question would never end and block every other request. Undo: remove that button.
- Decided (class 3): the page knows the limit of 500,000.00 itself (`needsApproval`). Evidence: `spec/product.md` fixes the value and `spec/api.md` has no field for it. Undo: a field of the API.
- Decided (class 3): two extra files, `new-request/step.tsx` (step with a heading that takes the focus) and `new-request/words.ts`. Evidence: `Section` cannot focus its heading, and three files share the texts. Undo: inline them.
- Decided (class 3): the draft also keeps the client's label and the exact trade sent. Evidence: an open question must show and repeat even when the clients cannot be loaded. Undo: look them up again.
- Decided (class 3): a client from the address starts an empty entry with that client, and `clientId` then leaves the address. Evidence: S23, and a reload would otherwise undo a later choice. Undo: keep the other fields.
- Decided (class 3): "The case is not there" keeps the entry and drops only the confirmation. Evidence: S6 starts from wanting to change the entry. Undo: use `emptyDraft`.
- Decided (class 3): going back from the confirmation searches the desks again. Evidence: a desk may have closed meanwhile. Undo: keep the old result.
- Decided (class 4): the second click of a double click on a desk never confirms. Evidence: `Create the case` can appear under the pointer. Undo: remove the `detail` check.
- Decided (class 4): the client is a native `select`; clients with the same name also show their number. Evidence: "native control" in step 3, and S24. Undo: change `clientLabel`.
- Decided (class 4): `1,000` is read as one thousand and `12.345` is refused. Evidence: step 3 and S8. Undo: change `readAmount`.
- Decided (class 4): when no desk can take the trade, the page names per desk what would help. Evidence: S10. Undo: drop `remedyWords`.
- For task 15: axe did not look at the open dialog, the "no desk" state and the refusal of the new request; no screen reader or real phone was used. Why: not verified in task 11. Approved by: main session.
