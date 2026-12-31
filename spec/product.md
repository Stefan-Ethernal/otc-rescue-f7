# OTC Rescue

**OTC Rescue** saves trades that failed elsewhere. When a trade cannot be executed at our own firm, a
trader finds another desk that can take it, and a case follows it until it is settled.

Two teams use it, North and South. Each has its own clients and its own cases, and what one team does is
no business of the other. The people work under time pressure and with large amounts, at a desk and on a
phone. The application must look finished and be clear to someone who sees it for the first time.

## People

Everybody signs in with an e-mail address and a password.

| Role | May |
| --- | --- |
| Trader | see the clients and cases of the own team, create cases, settle them, cancel and hand over the ones they own |
| Approver | everything a trader may; also approve, reject, cancel and hand over any case of the own team, but never approve or reject a case they own or have ever owned |
| Administrator | see all clients and cases of both teams and import clients; nothing else |

- A session ends 8 hours after signing in, or when the person signs out. After that it is of no use to anyone.
- After 5 wrong passwords in a row for one address, signing in with that address is refused for 15 minutes, with
  the right password too.
- Someone who tries addresses must not learn from the answers which ones exist.

## Finding a desk

The trader enters a client, a side, an asset, a currency and an amount, and sees which of the five desks
can take the trade, at what fee, and for each of the others every reason why not, in words. A desk cannot take a trade
for these reasons, given in this order:

1. `AMOUNT_BELOW_MIN`: the amount is below the desk's `min`. An amount equal to `min` is fine.
2. `AMOUNT_ABOVE_MAX`: the amount is above the desk's `max`. An amount equal to `max` is fine.
3. `CURRENCY_NOT_SUPPORTED`: the currency is not in the desk's `currencies`.
4. `JURISDICTION_OUTSIDE_PERIMETER`: the client's jurisdiction is not in the desk's `perimeter`.
5. `NO_AGREEMENT`: we have no agreement with the desk.
6. `PAST_CUTOFF`: in the desk's timezone it is at or after the desk's `cutoff`, or a Saturday or Sunday.
7. `OPEN_LIMIT_REACHED`: with this trade, the desk's open cases in this currency would come to more than its
   `openLimit`. Open cases are the pending, the approved and the partially settled ones, of both teams together: the
   desk sees us as one firm. What is settled of a case no longer counts; the rest still does. Coming to exactly the limit
   is fine.

The numbers of a desk apply in the currency of the trade; nothing is converted.

The fee: the first of the desk's tiers whose `upTo` is at least the amount gives the percentage, and it applies to
the whole amount. The fee is rounded half up to two decimals. Desks that can take the trade come first, the
cheapest on top; at the same fee, and among the others, by name.

A client's consent is valid through the whole day `consentExpiresOn`, in UTC. For a client without valid consent nothing
can be requested; the client is still shown, with the reason.

## The life of a case

- The trader picks a desk and confirms. Everything is checked again at that moment.
- An amount above 500,000.00 needs an approval, and one above 1,500,000.00 needs two, by two different approvers. None of
  them may own the case or have ever owned it. A case that needs an approval starts as `PENDING`. Any other starts as
  `APPROVED`.
- After the first of two approvals the case is still `PENDING`. It becomes `APPROVED` with the last approval that it needs.
  When a team has too few approvers for a case, the case waits until it has them.
- Each approval counts only when the trade could still be done at that moment: the consent and the desk are checked again.
  If they do not allow it, the case stays pending and the approver learns why.
- Cases that were already waiting when the second approval was introduced follow the new rule. Cases that were approved
  before stay approved.
- A rejection needs a reason. One rejection is enough to end the case, also after the first approval.
- An approved case is settled by one settlement or by several, each with an amount and a reference. Until they reach the
  amount of the case, it is `PARTIALLY_SETTLED`; then it is `SETTLED`. They can never come to more than the amount of the case.
- A settlement without an amount settles all that is left.
- A pending or an approved case can be cancelled, with a reason if there is one. A partially settled case can no longer be
  cancelled; it can only be settled further.
- A case that was settled before settlements had amounts has one settlement: its whole amount, with the reference, the
  time and the person it had.
- `REJECTED`, `SETTLED` and `CANCELLED` are final.
- Every case has an owner. At first that is the person who created it, also for cases from before there were owners.
- The owner, or an approver of the team, can hand a case that is not final over to another trader or approver of the same
  team, with a note if they like. An approver can also take a case over themselves, and a case can go back to
  somebody who owned it before.
- The new owner may do with the case what its creator could, and the old one no longer may, as far as that came from owning it.
- Nobody approves or rejects a case that they own or have ever owned. Whoever has approved a case cannot become its owner.
- A handover changes nothing else: the status, the approvals and the settlements stay, and neither the consent nor the
  desk is checked.
- Nobody can create a case twice by accident, whatever happens to the network or the button. Two people
  who act on one case at the same moment cannot both succeed, and the desk's limit holds then too. Only two approvers who
  approve at the same moment may both count, when the case needs both.
- Every case shows its whole history: what happened, when, who did it, and what they wrote.

## Screens

Signing in; the cases, with search, filters and pages; a new request, from the entry over the desks to a confirmation;
one case with its history and everything the person may do with it; what waits for an approver; the clients; the
import. How they are divided and what they look like is yours. `/cases`, `/cases/new` and `/cases/{id}` are fixed,
because people send each other links. Someone who opens a link before signing in gets to that place after it.

- The list of cases comes newest first. It can be narrowed by status, by desk and to the cases that one owns, and
  searched by case number and client name, in upper or lower case, with or without accents. The clients are searched by name in the same way.
- The list, as it is narrowed at that moment, can be downloaded as a CSV file, all pages of it. The file is opened in a
  spreadsheet. What people typed is text there, never a formula.
- People see at a glance who has approved a case, what is still missing, how much is settled and how much is left.

## Import of clients

The administrator uploads a CSV file (UTF-8, quoted where needed) with a header line:
`id,name,jurisdiction,consentExpiresOn,teamId`. The values are separated by commas or, in the whole file, by semicolons, as
the header line shows. A known id is updated, an unknown one is added. A client cannot
change teams. When any line is wrong, nothing at all is imported, and the administrator sees every wrong line with the
reason, so that the file can be repaired in one go. A file that can be divided into clients but has
letters that are not UTF-8 is stopped on the page before its lines are checked, with the way to save it. Files have up to 1,000 clients.
