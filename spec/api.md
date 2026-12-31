# The API

JSON over HTTP, under `/api`. What the rules mean is in `product.md`.

## In general

- **Money** is a string in major units. A request accepts up to 12 digits and up to two decimals, and more than zero
  (`"600000"`, `"600000.5"`). Every response has exactly two decimals. So has a percentage.
- **Times** are ISO 8601 in UTC.
- **An error** is `{ "code", "message", "details"? }`. The message is for a person.
- **The session** is a cookie that signing in sets. A client of the API needs to send nothing else.
- **Unknown fields** in a body and in a query are ignored.
- **Checks run in this order**: signed in (401), role (403), body and query (400), ids (404), whose case it is (403), state of
  the case (409), rules (422).
- **A case or a client of another team** is answered as if it did not exist, everywhere.
- **The test clock**: when the environment variable `TEST_CLOCK` is `1`, the header `X-As-Of` (ISO 8601 with an offset)
  sets the server's time for that request, everywhere, sessions included. Requests may carry times in any order. A value that is not such a time answers 400. Without
  `TEST_CLOCK=1` the header is ignored.

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | the body, the query or `X-As-Of` is not valid |
| 401 | `NOT_SIGNED_IN` | there is no valid session |
| 401 | `WRONG_CREDENTIALS` | the address or the password is wrong |
| 403 | `FORBIDDEN` | the role does not allow this, or a trader cancels or hands over a case that they do not own |
| 403 | `OWN_CASE` | approving or rejecting a case that one owns or has ever owned |
| 404 | `NOT_FOUND` | the id is unknown, or belongs to another team; the person who is to receive a case is not a trader or an approver of the team |
| 409 | `INVALID_STATE` | the state of the case does not allow this |
| 409 | `ALREADY_APPROVED` | the same person approves a case again that is still pending |
| 409 | `ALREADY_OWNER` | the person who is to receive the case owns it already |
| 422 | `CONSENT_EXPIRED` | the client's consent is not valid |
| 422 | `DESK_INELIGIBLE` | the desk cannot take the trade; `details.reasons` lists every reason |
| 422 | `SETTLEMENT_TOO_LARGE` | the amount is more than what is left to settle of the case; the message says how much that is |
| 422 | `HAS_APPROVED` | the person who is to receive the case has approved it |
| 422 | `IMPORT_INVALID` | the file has wrong lines; `details.errors` is a list of `{ "line", "message" }`, the header being line 1 |
| 429 | `TOO_MANY_ATTEMPTS` | too many wrong passwords |

## Routes

| Route | Who | Answer |
| --- | --- | --- |
| `POST /api/session` `{ email, password }` | anyone | 200, the user; sets the cookie. The address is taken in upper or lower case. |
| `GET /api/session` | signed in | 200, the user |
| `DELETE /api/session` | signed in | 204 |
| `GET /api/team` | trader, approver | 200, a list of everybody in the own team, by name |
| `GET /api/desks` | signed in | 200, a list of the five desks as in the seed, by name |
| `GET /api/clients` | signed in | 200, a list of the clients the person may see, by name |
| `POST /api/clients/import`, body `text/csv` | administrator | 200, `{ "created", "updated" }`, the numbers of clients |
| `POST /api/eligibility` `Request` | trader, approver | 200, `Eligibility`; 422 `CONSENT_EXPIRED` when the client has no valid consent |
| `POST /api/cases` `Request` with `deskId` and `requestId` | trader, approver | 201, `Case` |
| `GET /api/cases?status=&deskId=&q=&mine=&page=&pageSize=` | signed in | 200, `{ "items", "total", "page", "pageSize" }`; the items are cases without `events` |
| `GET /api/cases/export?status=&deskId=&q=&mine=` | signed in | 200, `text/csv` |
| `GET /api/cases/{id}` | signed in | 200, `Case` |
| `POST /api/cases/{id}/approve` | approver | 200, `Case` |
| `POST /api/cases/{id}/reject` `{ reason }` | approver | 200, `Case` |
| `POST /api/cases/{id}/settle` `{ amount?, reference }` | trader, approver | 200, `Case` |
| `POST /api/cases/{id}/cancel` `{ reason? }` | trader, approver | 200, `Case`; for a case of the team that the trader does not own, 403 `FORBIDDEN` |
| `POST /api/cases/{id}/handover` `{ userId, note? }` | trader, approver | 200, `Case`; for a case of the team that the trader does not own, 403 `FORBIDDEN` |

- `requestId` is a UUID that the caller makes once per confirmation. When the same person sends it again, nothing is
  created; the answer is 200 with the case that exists already. It says nothing about the requests of other people.
- `reason` and `reference` have 1 to 500 characters, not only spaces.
- `userId` is the id of a person of `GET /api/team`. `note` has 1 to 500 characters, not only spaces; it may be missing or `null`.
- `amount` of a settlement is money like that of a request. When it is missing or `null`, all that is left is settled.
- `status` is one status that a case can have.
- `mine` is `true` or `false`. With `true` there are only the cases that the person owns now; an administrator owns none.
- `page` starts at 1. `pageSize` is 1 to 100, 20 when it is missing. A page after the last one is empty.
- `q` is looked for anywhere in the case's id and in the client's name. `%`, `_` and the like have no
  special meaning. In the name, letter case and the accents of Latin, Greek and Cyrillic letters do not count, neither in `q` nor in the name; `ß` is the same
  as `ss`, `ø` as `o`, `ł` as `l`, `đ` as `d`, `æ` as `ae` and `œ` as `oe`. Accents alone find only a name that has them
  as they were typed.
- Of two cases with the same time, the one created later comes first.

## Shapes

```jsonc
// user
{ "id": "user-nora", "name": "Nora Lind", "email": "nora.lind@otc.example", "role": "TRADER", "teamId": "team-north" }
// role is TRADER, APPROVER or ADMIN; teamId is null for an administrator

// client
{ "id": "client-01", "name": "Alder Quay Group", "jurisdiction": "DE", "consentExpiresOn": "2028-12-31",
  "teamId": "team-north", "consentValid": true }

// Request; side is BUY or SELL, asset is BTC, ETH or USDC, currency is three capital letters
{ "clientId": "client-03", "side": "BUY", "asset": "BTC", "currency": "EUR", "amount": "600000" }

// Eligibility
{ "asOf": "2027-03-10T09:00:00.000Z",
  "eligible": [{ "deskId": "desk-quarry", "deskName": "Quarry Lane Markets", "feePct": "0.40", "feeAmount": "2400.00" }],
  "ineligible": [{ "deskId": "desk-larkspur", "deskName": "Larkspur Trading House", "reasons": ["NO_AGREEMENT"] }] }

// Case
{ "id": "case-0001", "status": "PENDING", "teamId": "team-north",
  "clientId": "client-03", "clientName": "Copperfield Assets",
  "side": "BUY", "asset": "BTC", "currency": "EUR", "amount": "600000.00",
  "approvalsNeeded": 1, "approvals": [],
  "settledAmount": "0.00", "settlements": [],
  "deskId": "desk-quarry", "deskName": "Quarry Lane Markets", "feePct": "0.40", "feeAmount": "2400.00",
  "createdAt": "2027-03-10T09:00:00.000Z", "createdBy": { "id": "user-nora", "name": "Nora Lind" },
  "owner": { "id": "user-nora", "name": "Nora Lind" }, "previousOwners": [],
  "events": [{ "type": "CREATED", "at": "2027-03-10T09:00:00.000Z",
               "by": { "id": "user-nora", "name": "Nora Lind" }, "note": null }] }
// status is PENDING, APPROVED, PARTIALLY_SETTLED, REJECTED, SETTLED or CANCELLED
// approvalsNeeded is 0, 1 or 2, by the amount, for older cases too: one may be APPROVED with fewer approvals
// approvals come in the order in which they were given, each as
// { "by": { "id": "user-nadia", "name": "Nadia Berg" }, "at": "2027-03-10T09:00:00.000Z" }
// settledAmount is the sum of the settlements; they come in the order in which they were made, each as
// { "amount": "250000.00", "reference": "SET-1", "at": "2027-03-10T09:30:00.000Z",
//   "by": { "id": "user-nora", "name": "Nora Lind" } }
// owner is the creator, or who received the case last; previousOwners are those before, in order, the creator first,
// and somebody who owned it twice is there twice. After Nora has handed this case to Niels, owner is
// { "id": "user-niels", "name": "Niels Aro" } and previousOwners is [{ "id": "user-nora", "name": "Nora Lind" }]
// events come oldest first; type is CREATED, APPROVED, REJECTED, SETTLED, CANCELLED or HANDED_OVER;
// note is the reason, the reference or the note of a handover;
// each approval is an event APPROVED, each settlement an event SETTLED and each handover an event HANDED_OVER,
// the nth of which leads from the nth to the next of all owners, the previous ones and the present one

// one person of the team; role is TRADER or APPROVER
{ "id": "user-nadia", "name": "Nadia Berg", "role": "APPROVER" }

// what hands a case over
{ "userId": "user-niels", "note": "On holiday until Monday" }
```

The CSV file of the export has the columns `id,createdAt,status,client,side,asset,currency,amount,desk,feePct,feeAmount,createdBy,note,settledAmount`,
with a header line. `client`, `desk` and `createdBy` are names; `note` is the note of the last event, or empty.
