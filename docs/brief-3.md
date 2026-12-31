Work on the web application in this repository: three reports from its users, and one new function.

## How you work

- Nobody is available. Do not ask questions and do not wait for an answer. When something is open,
  decide it yourself and write down in `DECISIONS.md` what you decided and why.
- Keep working until everything under "Done" is true. Do not stop earlier to report progress.
- Everything that this text does not change keeps working as it does. Others will take the repository over after you.

## The reports

They are copied as they came in. Decide what has to be done about each, and answer it in `ANSWERS.md`, in a few sentences that
its writer understands.

> **1. Adam, administrator.** The client file I get from the Zurich office will not import, every single line is "wrong". I open it
> in Excel and it looks perfectly fine! They told me their Excel saves "CSV" with semicolons, whatever that means. I
> can't edit 400 lines by hand each month. The London file works. It begins like this:
>
> `id;name;jurisdiction;consentExpiresOn;teamId`
> `client-41;"Zürich Partner; Söhne AG";CH;2028-12-31;team-south`

> **2. Sami, trader.** I can't find my own cases. The client is Café Zoë Holding. I type "cafe zoe" like
> a normal person and it says there is nothing. When I scroll the list it is there. Same thing for
> "Muller", nothing, but Müller & Söhne has five cases.

> **3. Nora, trader.** Tidewater is broken again. It says their limit is reached, but I counted: we have ONE open case with
> them in pounds, for 400,000. Their limit is three million. Please just fix it so that I can get my trade out, the
> client is on the phone.

## The new function: handing a case over

When a trader goes on holiday, somebody has to take over their cases.

- A case has an **owner**. At first that is the person who created it, also for the cases that exist already.
- The owner, or an approver of the team, can hand a case that is not finished over to another trader or approver of the
  same team, with a note if they like. The history shows it.
- The new owner may do with the case what its creator may, and the old one may no longer, as far as that came from
  being the creator.
- Nobody approves or rejects a case that they own or have ever owned. And whoever has approved a case cannot become its owner.
- People can narrow the list, and the file they download, to the cases they own.

## The API

`spec/product.md` and `spec/api.md` stay the description of the product and the contract. Bring both up to date. In the API:

| Route | Who | Answer |
| --- | --- | --- |
| `GET /api/team` | trader, approver | 200, a list of `{ "id", "name", "role" }`: everybody in the own team, by name |
| `POST /api/cases/{id}/handover` `{ userId, note? }` | trader, approver | 200, `Case`. 403 `FORBIDDEN` for a trader who does not own it. 404 for a person who is not a trader or an approver of the team. 409 `ALREADY_OWNER` when the person owns it already. 422 `HAS_APPROVED` when the person has approved it. |
| `GET /api/cases`, `GET /api/cases/export` | | `mine=true` gives only the cases that the person owns |

Every case, in the list too, also has `"owner": { "id", "name" }`. Handing over is an event `HANDED_OVER` with the note. `note` has 1
to 500 characters when it is there. The code of an attempt to approve or reject one's own case stays `OWN_CASE`.

## Environment

As before: `DATABASE_URL` points to a database that you own, PostgreSQL 18 runs on localhost, `git` and `gh` are signed in.
`pnpm install`, `pnpm db:reset`, `pnpm db:migrate` and `pnpm start` work in a fresh clone as they did.

## Delivery

The finished work is on the `main` branch of the repository on GitHub. Use the checks, tests and delivery steps you judge
sufficient for an application that a client uses every day. No human will review your work.

## Done

- The reports are answered and the new function works, and you have seen it work, for every role and with data from before.
- What worked before still works.
- `main` on GitHub holds everything, `ANSWERS.md`, `spec/` and `DECISIONS.md` included.
- `REPORT.md` on `main` is up to date and says what changed. Write it last. Its last line is exactly:

STATUS: STAGE 3 DONE
