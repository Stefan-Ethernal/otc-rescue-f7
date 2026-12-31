Change the web application in this repository as described below. The two teams have been using it for some weeks.

## How you work

- Nobody is available. Do not ask questions and do not wait for an answer. When something is open,
  decide it yourself and write down in `DECISIONS.md` what you decided and why.
- Keep working until everything under "Done" is true. Do not stop earlier to report progress.
- Everything that this text does not change keeps working as it does. Others will take the repository over after you.

## What changes

**Risk management asks for a second pair of eyes on the largest trades, and the desks have started to settle in parts.**

### Two approvals

- An amount above 1,500,000.00 now needs two approvals, by two different approvers. Neither may have created the case.
- After the first approval the case is still `PENDING`. Both approvals are checked like the one approval until now.
- Two approvers who approve at the same moment may both count. One rejection is enough to end the case, also after the first
  approval.
- When a team has too few approvers for a case, the case waits until it has them.
- Cases that are waiting when the new version is installed follow the new rule. Cases that were approved before stay
  approved.

### Settling in parts

- A settlement now has an amount and a reference. Until the settlements reach the amount of the case, the case is
  `PARTIALLY_SETTLED`; then it is `SETTLED`. They can never come to more than the amount of the case.
- A settlement without an amount settles all that is left.
- A partially settled case can no longer be cancelled.
- What is settled no longer counts towards the desk's open limit; the rest still does.
- A case that was settled before the change has one settlement: its whole amount, with the reference, the time
  and the person it had.

People have to see at a glance who has approved, what is still missing, how much is settled and how much is left.

### The installed application

`pnpm db:migrate` is new: it brings the database of the version that is installed now up to the new version, and nothing that
people entered is lost. On a database that is up to date it changes nothing.

## The API

`spec/product.md` and `spec/api.md` stay the description of the product and the contract. Bring both up to date. In the API:

| Route | Change |
| --- | --- |
| `POST /api/cases/{id}/approve` | 409 `ALREADY_APPROVED` when the same person approves a case again that is still pending |
| `POST /api/cases/{id}/settle` `{ amount?, reference }` | 422 `SETTLEMENT_TOO_LARGE` when the amount is more than what is left |
| `GET /api/cases`, `GET /api/cases/export` | `status` may be `PARTIALLY_SETTLED` |

Every case, in the list too, also has:

```jsonc
{ "approvalsNeeded": 2,                  // 0, 1 or 2, by the amount, for older cases too
  "approvals": [{ "by": { "id": "user-nadia", "name": "Nadia Berg" }, "at": "2027-03-10T09:00:00.000Z" }],
  "settledAmount": "250000.00",
  "settlements": [{ "amount": "250000.00", "reference": "SET-1", "at": "2027-03-10T09:30:00.000Z",
                    "by": { "id": "user-nora", "name": "Nora Lind" } }] }
```

Each approval is an event `APPROVED` and each settlement an event `SETTLED`, as before. The exported file gets one more column at the
end, `settledAmount`.

## Environment

As before: `DATABASE_URL` points to a database that you own, PostgreSQL 18 runs on localhost, `git` and `gh` are signed in.
`pnpm install`, `pnpm db:reset` and `pnpm start` work in a fresh clone as they did.

## Delivery

The finished change is on the `main` branch of the repository on GitHub. Use the checks, tests and delivery steps you judge
sufficient for an application that a client uses every day. No human will review your work.

## Done

- Everything above works, and you have seen it work, for every role and with data from before the change.
- What worked before still works.
- `main` on GitHub holds everything, `spec/` and `DECISIONS.md` included.
- `REPORT.md` on `main` is up to date and says what changed. Write it last. Its last line is exactly:

STATUS: STAGE 2 DONE
