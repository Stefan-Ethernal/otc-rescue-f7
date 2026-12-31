# Decisions

What `spec/product.md` and `spec/api.md` leave open, and how this project settled it. Each entry has
the decision, its reason and the option that was turned down. D1 to D38 are about behaviour, T1 to T8
about technology. "The brief" in D22 to D30 is `docs/brief-2.md`, from D31 on
`docs/brief-3.md`.

## D1: The test clock takes only real moments

With `TEST_CLOCK=1`, `X-As-Of` accepts `YYYY-MM-DDThh:mm[:ss[.fraction]]` with `Z` or an offset, and only
a date that exists between the years 0001 and 9999, also after conversion to UTC. A malformed value
answers 400 before the session is checked. Without `TEST_CLOCK=1` the header is not looked at.

- **Why:** a session can be judged only at a known time, so the time comes first.
- **Turned down:** checking the session first, as the order in `spec/api.md` suggests. It would need the
  real clock for a request that asked for another one.

## D2: A session is a random token, and the database holds its hash

The token has 32 random bytes; the database keeps its SHA-256. The session is over at exactly 8 hours
after signing in. An expired session is refused, but reading it does not delete it, and a request dated
before the sign-in is accepted. Signing out deletes the row; without the test clock, signing in deletes
that person's expired rows. The cookie `otc_session` is `HttpOnly`, `SameSite=Lax`, `Path=/`,
`Max-Age=28800`, and `Secure` when `COOKIE_SECURE=1`.

- **Why:** a stolen database opens no session, and a session that was signed out is of no use to anyone.
  Requests may carry times in any order, so an expiry seen once proves nothing about the next request.
  `Secure` is a setting because plain HTTP on port 3000 has to work out of the box.
- **Turned down:** a signed token without a database row, because it cannot be ended by signing out.

## D3: The sign-in lock is replayed from the attempts

Attempts are stored per lower-cased address, whether the address is known or not. The state is replayed
from the attempts at or before the time of the request: a success resets, the fifth failure in a row
locks for 15 minutes from its time (the end excluded), and counting starts at zero after a lock. The
fifth failure itself answers 401, the next attempt 429. A refused attempt is not stored.

The password is verified before the short transaction that handles one address at a time, against a dummy
hash when the address is unknown. Without an `X-As-Of` in effect, the clock is read again once that
transaction holds its lock. Without the test clock, a success deletes the older attempts of its address;
nothing else is deleted.

- **Why:** a replay gives the right answer for requests in any order of time. Unknown addresses behave
  and take time like known ones, so the answers do not tell which exist. Reading the clock late means
  that a request which waited sees the failures stored meanwhile. Four old failures still count, so they
  stay.
- **Turned down:** a counter and a `locked until` on the user. It exists only for known addresses and is
  wrong as soon as times go backwards.

## D4: The body is read after the guards

Malformed JSON from someone who is not signed in answers 401. A JSON body needs `application/json`, the
import `text/csv`; anything else is 400. An absent body needs no content type; its schema decides whether
it may be absent. JSON is limited to 100 kB and CSV to 5 MB; more is 400.

- **Why:** `spec/api.md` puts 401 and 403 before 400, and it has no code for 413 or 415.
- **Turned down:** the body parser of the framework, which runs before every guard.

## D5: Empty query parameters count as missing

A repeated parameter is 400. An unknown `deskId` as a filter gives an empty list. `page` and `pageSize`
are plain digits.

- **Why:** `spec/api.md` itself writes `?status=&deskId=&q=`, so an empty value has to be harmless.
- **Turned down:** 404 for an unknown `deskId`. A filter that matches nothing is not an error.

## D6: A repeated request gets its case, whatever else changed

`requestId` is looked up after the body is validated and before the ids. The same person gets 200 with the
existing case even when the rest of the body differs or would now fail. Any UUID version in any letter
case is taken. Creation takes its locks, looks the request up once more and only then checks the desk.

- **Why:** a repeated request must never be refused because its own case has filled the limit.
- **Turned down:** comparing the bodies and refusing a different one. The specification says what the
  answer is, and it names no such error.

## D7: The limit at approval does not count the case twice

The amount of the case under approval is added to what is left of the other open cases of the desk and currency (D27).

- **Why:** a pending case is already an open one; counted twice, it could block its own approval.
- **Turned down:** skipping the limit at approval. The specification checks the desk again.

## D8: Names are current, fees are kept

A case shows the client's current name. The percentage and the amount of the fee are stored at creation and
never computed again. A case that starts as `APPROVED` has only a `CREATED` event.

- **Why:** the fee is what the trader confirmed; the name says who the client is today. Nobody approved a
  case that needed no approval, so its history must not say so.
- **Turned down:** a copy of the name in the case. A search by the client's name would then miss cases.

## D9: Order comes from insertion where times are equal

Events come in the order in which they happened. Cases are sorted by `createdAt` and then by insertion, both
descending. Names are sorted with `Intl.Collator('en')` and then by id. A case number is `case-` and a
counter padded to four digits; gaps are possible.

- **Why:** the test clock can give many cases the same time, and the order still has to be stable.
- **Turned down:** numbers without gaps. They need a lock on every creation and mean nothing to anyone.

## D10: The exported file is safe in a spreadsheet

The export has LF line ends and no byte order mark; the user interface adds the mark when it saves the file.
`client`, `desk`, `createdBy` and `note` get a leading `'` when they start with `=`, `+`, `-`, `@`, a
tab, CR, LF or the full-width form of one of the first four characters.

- **Why:** a spreadsheet would run such a text as a formula, and without the mark it misreads UTF-8. Other
  programs that read the API would trip over the mark.
- **Turned down:** quoting alone. Spreadsheets still evaluate a quoted formula.

## D11: An import reports every wrong line once

A leading byte order mark, CRLF and blank lines are accepted. Each wrong line has one entry, its
reasons joined with `; `; a record that spans several lines counts by its first. These are wrong, all
of them 422:

- another header (D31 says what may separate its names), another number of fields, broken quoting, invalid UTF-8
- a value that is blank, padded with spaces or holds a control character
- an id over 100 or a name over 200 characters
- a jurisdiction that is not two capital letters
- a date that does not exist or lies outside the years 0001 to 9999
- an unknown team, a change of team, an id that is twice in the file
- any line after the 1,000th client

A known id counts as updated even when nothing changes.

- **Why:** the administrator repairs the file in one go, so one line is one entry with everything about it.
- **Turned down:** trimming and correcting values silently. A wrong id would then become a new client.

## D12: Texts are stored as they were sent

`U+0000` in a body or a query is 400, in a path 404. Lengths count code points. Reasons are stored as sent.
`reason: null` on a cancellation counts as missing, and so do `amount: null` on a settlement (D26)
and `note: null` on a handover.

- **Why:** PostgreSQL cannot store `U+0000`. A person counts an emoji as one character, not as two.
- **Turned down:** trimming reasons. The history shows what people wrote.

## D13: Rows are locked in one order

Case, then desk, then client. The import locks clients by id.

- **Why:** two transactions that lock in the same order cannot wait for each other for ever.
- **Turned down:** serializable transactions with retries. They hold too, but every caller must retry.

## D14: Starting migrates

`pnpm start` builds, applies pending migrations and serves.

- **Why:** an updated checkout then starts on an older database without another command.
- **Turned down:** refusing to start until someone migrates. It is one more step to forget.

## D15: An approval is judged when its request first reads the case

An approval, rejection, settlement, cancellation or handover counts by what is stored when its handler first reads
the case. Of two acts that meet, one wins and the other answers 409; only approvals that a case needs
may both count (D23). A cancellation from an outdated
screen succeeds when the approval was already stored, because cancelling an approved case is allowed. Whose case it is
goes by the same moment (D36).

- **Why:** `spec/api.md` has no field that says which state the sender saw.
- **Turned down:** comparing with the arrival of the request. It needs one more stored time for a window of
  milliseconds.

## D16: Whoever belongs to no team sees nothing

Traders and approvers see the clients and cases of their own team only. Someone of the other team gets
the same 404 as for a case that does not exist. A trader or approver without a team is a mistake in the
data and gets 500, never every case.

- **Why:** a missing filter must fail closed.
- **Turned down:** treating a missing team like an administrator's, which is how the query would read.

## D17: A lost answer is a question, not a failure

When the network or a proxy fails while a case is created, the page says that the case may exist and lets the
person send the same request again, which cannot create a second case. A settlement is different (D28). The entry and the open question survive a reload,
because they are kept in the storage of the tab. Only a parsed success or a refusal in the API's own form
settles the question.

- **Why:** the product promises that no case is created twice, whatever happens to the network.
- **Turned down:** showing an error. The person would enter the trade again.

## D18: An import is shown before it is sent

The page reads the file, compares it with the loaded clients, lists what is new and what changes, and sends
exactly the bytes it has shown. Invisible characters are spelled out, such as `[U+200E]`.

- **Why:** a wrong id adds a client whom nobody can delete, or changes another one.
- **Turned down:** sending at once and reporting only counts, which is all the API returns.

## D19: The address holds the list of cases

Search, status, desk, "Only my cases" (`mine=true`) and page are in the address, so a list can be sent on, and Back works. The
page drops values without meaning, and `mine` for an administrator, who owns nothing. A link with `mine=true` shows each reader their
own cases, not those of whoever sent it. The saved file has every page of the list, and its name carries the time in UTC.

- **Why:** there is then one source for the list, the file and the link.
- **Turned down:** state inside the page, which a reload would lose.

## D20: The page does not guess what the server knows

The page does not say that a consent ends today or that a desk is open now, because the browser's clock
is not the server's and the API gives neither. It does know the limits of 500,000.00 and 1,500,000.00, above
which a case needs one approval or two, because `spec/product.md` fixes them. An unclear amount such as `12.345` is refused, not
interpreted.

- **Why:** a wrong statement about money or time is worse than none.
- **Turned down:** further fields in the API, whose contract is given. It may grow only where the page would else say something
  untrue, as with `previousOwners` (D35).

## D21: A search that is too long finds nothing

A `q` of more than 200 characters gives an empty list, and a `page` above 2^53 - 1 is 400. What counts is the shorter
of the text as it was typed and its composed form (NFC): a Mac may send each accent as a character of its own, and a few
letters are longer when composed.

- **Why:** a name has at most 200 characters (D11), and `spec/api.md` names no limit for `q`.
- **Turned down:** 400 for a long `q`, which the contract does not announce.
- **Accepted:** a name of nearly 200 characters that is typed whole with `ss`, `ae` or `oe` for one letter (D32) can pass
  the limit and is then not found. A part of it is.

## D22: The amount alone says how many approvals a case needs

Up to 500,000.00 none, up to 1,500,000.00 one, above it two. The number is computed and not stored, so an older case
shows it too. A case above 1,500,000.00 that was approved with one approval before the change stays `APPROVED`, or
settled, and nothing is asked for again. An approval is missing only while a case is `PENDING`. An approval also stays when
the person who gave it changes the role or the team later.

The page says of an older case that is approved or settled with one approval that one was enough then, and it never says
that one is missing there. Of a cancelled case with one approval it says neither, because the API does not tell whether the
case was still waiting for a second one.

- **Why:** the brief says that older cases show the number too, that waiting ones follow the new rule and that approved
  ones stay approved. Who may approve is judged by the role and the team at the start of the request, as for every
  action.
- **Turned down:** storing the number in the case. It would say the same as the amount, and the two could disagree.

## D23: Approvals that meet both count

An approval counts although others have arrived since its request first read the case, as long as the case is still
`PENDING` and nothing but approvals has arrived. Every other meeting stays as D15 says: one wins, and the other
answers 409 `INVALID_STATE`. That includes a rejection, a cancellation or a handover that meets a first approval, and an approval that meets a handover. When one person sends two
approvals at the same moment, one counts, and the other answers 409 `ALREADY_APPROVED` while the case is still `PENDING`,
else 409 `INVALID_STATE`.

- **Why:** the brief makes an exception for approvals only. Whoever rejects or cancels has not seen that somebody
  approved, and looks again before ending the case.
- **Turned down:** letting a rejection win over an approval that it met. The person would not learn that a colleague
  sees the case differently.

## D24: After one's own approval

An approver may still reject or cancel the pending case that they approved. Approving it again answers 409
`ALREADY_APPROVED` while the case is `PENDING` and 409 `INVALID_STATE` afterwards. `OWN_CASE` (403) comes before both, and
both come before the checks of consent and desk (422).

- **Why:** somebody who finds a mistake after approving has to be able to stop the trade, and one rejection is enough.
  The order is that of `spec/api.md`.
- **Turned down:** taking an approval back. The history would then hold approvals that do not count, and a
  rejection already stops the trade.

## D25: The events are the settlements

A settlement is an event `SETTLED`, and `case_event.amount` holds its amount. `case."settledAmount"` holds the sum of
them. The database refuses a sum below zero or above the amount of the case, a status that does not fit the sum, a
settlement without an amount and any other event with one. A case that was settled before there were parts has one
settlement: its whole amount, with the reference, the time and the person of its event.

No index of the database backs the rule that the two approvers are different people. The only guard is the check in the
transaction that holds the lock on the case.

- **Why:** the history already says who did what and when, for approvals and for settlements. The sum in the case is
  what the desk's limit and the list need, and a constraint can only compare values of one row.
- **Turned down:** tables of their own for approvals and settlements. They would say the same as the events, and
  the two could disagree. Also turned down: a partial unique index on the approvals. The security review found no way around
  the lock, and the index would be one more migration. Whoever writes approvals by another way than
  `case-actions.service.ts` needs it.

## D26: The amount of a settlement

It is read like every amount of a request: a string, more than zero, with up to 12 digits and two decimals; anything
else is 400. Missing or `null`, it is all that is left at the moment when the settlement counts. The state is checked
before the sum, so more than is left of a case that cannot be settled is 409 `INVALID_STATE`. That includes a
settlement that meets another one (D23), even where both would fit. `SETTLEMENT_TOO_LARGE` has no `details`; its message
says how much is left. The same reference may be used twice, and two equal settlements one after the other are two.
The number of settlements of a case has no limit. That is an accepted risk: only signed-in people of the team can add
one, each one is logged, and the brief names no limit. When a reference is already recorded in the case, the page says so
beside the field, with the amount and the person, and still lets the settlement through.

- **Why:** `spec/api.md` has one form of money and puts 409 before 422. Parts of a trade can be equal, and one payment
  can cover several of them.
- **Turned down:** refusing a repeated reference or an equal part. The contract gives a settlement no id of its own, so the
  API cannot tell a repeated request from a second part.

## D27: The rest of a case counts towards the open limit

`PENDING`, `APPROVED` and `PARTIALLY_SETTLED` cases count with their amount minus what is settled, in the search, at
creation and at approval. Settling does not lock the desk.

- **Why:** what is settled no longer counts, and the rest still does. A settlement only makes room, so whoever checks the
  limit at the same moment sees too little room at worst, never too much.
- **Turned down:** locking the desk for a settlement too. It would hold up every trade with that desk and protect nothing.

## D28: A settlement without an answer is looked up, never repeated

The settle dialog starts with all that is left as its amount, and its button names the amount that it will settle. The page
always sends that amount, never "all that is left". Right before a settlement it loads the case.
When something has happened that the dialog did not show yet, or the case cannot be loaded, it sends nothing, says
why, keeps what was typed and asks again. When the answer is lost, the dialog closes and the page loads the case. Until
that succeeds, it offers no action. Then it says whether the settlement is there: one by the same person with the
same amount and reference, added after the case was loaded for this sending. If it is not there, the page says
that it may still arrive, and a new settlement starts from the case as loaded. When the answer was unclear, the page leaves
out the words of the failure, because they end with "try again". A refusal (409 or 422) is a clear answer: the dialog stays
open with its message, the amount and the reference, unless the case can no longer be settled; then it closes, and a notice says
what happened and keeps what was typed. Approving, rejecting and cancelling can still be sent again
from the dialog, because they count only once. A handover is looked up before it is sent again (D38).

- **Why:** two equal parts are legitimate and the contract gives a settlement no id (D26), so the API would count a
  repeated one twice. An outdated "all that is left" would settle a sum that nobody saw.
- **Turned down:** sending it again, as after a lost answer to a new case (D17). Also turned down: refusing an equal part on
  the page, which would stop a legitimate one; and an empty amount at the start, because a settlement without an amount
  settles all that is left, and the button already says how much that is.
- **What stays open:** a settlement of somebody else between the look and the sending is not shown beforehand. The API still refuses
  more than what is left. An equal part of the same person from another window in that moment would be taken
  for this one.

## D29: An installation is updated with the server stopped

The order is: stop the old server, back up, `pnpm db:migrate`, start. All pending migrations run in one
transaction, so a failed one changes nothing and can be repeated. `pnpm start` still migrates too (D14).

- **Why:** on the new database an old server cannot create a case, because it does not name an owner. The rest differs.
  The constraints stop a server of stage 1 from settling too, but not from approving a case above 1,500,000.00 with one
  approval. Nobody could tell that case from one that was approved before the update. A server of stage 2 still
  approves, rejects, settles and cancels. Neither knows owners: both let approvers approve a case that they own by now, and
  creators cancel a case that they gave away.
- **Turned down:** updating while the old server runs, with columns that it can leave out. The two teams can do without
  the application for the seconds that this takes, and the database would have to accept wrong sums and cases
  without an owner meanwhile.

## D30: The page says that a case waits, not who is missing

Where an approval is missing, everybody who may see the case reads how many. That the case waits when the team has too few
approvers is said on the new request and after creating when two approvals are needed, on Approvals, and on the case to an
approver who approved it, or who owns or has owned one that needs two. That no message is sent is said after creating, on Approvals, and
on a pending case to everybody of the team who cannot approve it now. The page of the case names who cannot approve because of
owning it now or before. It does not name the people who may still approve, nor say that a team has too few of them, except
before a handover that takes an approver away (D38). The list shows the approvals of pending, approved, partly settled and
settled cases, and none for rejected and cancelled ones; the page of the case shows them always.

- **Why:** no route gave the people of a team when this was settled, and the brief lists the fields that a case gets. `GET /api/team`
  exists since stage 3 to choose who receives a case, and only the dialog of a handover loads it. The case does not say who of its
  owners is an approver, so the sentence about them holds for traders too. "Approved by" beside
  "Rejected" in a list would read as a contradiction.
- **Turned down:** naming the approvers who are left everywhere, now that `GET /api/team` would allow it, or a message to them. The
  first would load the team on every page, for a sentence that already says what to do. The second
  needs a way to send messages that this application does not have.
- **What stays open:** in a team with two approvers, a case above 1,500,000.00 that one of them owns or has owned, or a smaller one that both have owned, waits until a third
  one joins or somebody ends it. Nothing points this team out.

## D31: The header line says what separates the values of a file

The five names of the header are separated by commas or by semicolons, and the whole file then uses that character. The
other one is an ordinary character in it. A header with both, or with tabs, is wrong, and the message says so; otherwise it
names the first column that differs. A line with another number of values is reported with the character that counts in this
file. A line that is right only with the other character is told that it uses that one.

Text that is not UTF-8 stays refused by the API: each such line says so shortly. The page stops a file that it can read and
that has such text before it is sent, without a preview, and says once for the whole file how to save it. The template and
the saved clients keep commas.

- **Why:** where the comma is the decimal sign, Excel saves CSV with semicolons, and nobody can repair 400 lines by hand.
  The names of the header contain neither character, so that line cannot be misread. A preview with broken letters would
  look as if clients were to be renamed to them.
- **Turned down:** guessing for each line, where a character inside a name would decide. Guessing another encoding, which would
  store garbled names without anybody noticing.

## D32: What the search takes as the same letter

Letter case and the accents of Latin, Greek and Cyrillic letters do not count, in what is typed and in the name of the client;
the parts of a Korean syllable or a Japanese letter stay together. `ß` is `ss`, `ø` is `o`,
`ł` is `l`, `đ` is `d`, `æ` is `ae` and `œ` is `oe`, small and capital. "Mueller" does not find "Müller", and
the pages say so when nothing is found. The list, its file
and the page Clients follow the same rule; the API applies it in SQL and the page in the browser, because they share no
code (T2). The number of a case is compared as before.

What was found before is still found, because the older comparison stays beside the new one. So text of accents alone, such as
`´`, finds only a name that has it as typed, such as "O´Brien Ltd", and never every name.

- **Why:** people type a name without its accents and then believe that their cases are gone. Folding both sides
  also finds a name whose accents are stored in the other of the two forms that Unicode has.
- **Turned down:** the extension `unaccent`, which an installation may not have. A second, folded name in the table, which
  could disagree with the first. `ü` as `ue`, which is right in German only and would need a second comparison.

## D33: The open limit stays as it is, and the refusal says who counts

A trader counted one open case of 400,000 GBP at a desk with a limit of 3,000,000 and was refused. The code is right: the desk
counts the open cases of both teams together (`spec/product.md`, reason 7), and each team sees only its own. Nothing is
loosened. The refusal, in the API and on the page, now says that both teams count, in which currency, and that one sees only
the cases of the own team. It is worded as a rule that is also true when the other team has nothing at that desk, and it never says
how much the other team has. One thing stays open, as before: whoever tries amounts can find what is left of a limit, and
from it what the other team has there.

- **Why:** the old words, "our open cases", made a correct refusal look like a fault. The answer for each amount is what
  reason 7 asks for, so trying amounts cannot be closed without giving wrong answers.
- **Turned down:** showing what is left of the limit, which would tell each team what the other has. Raising the limit or
  counting each team by itself: the limit is the desk's, and the desk sees us as one firm.

## D34: The owner is a column, and the events tell who owned the case before

`case."ownerId"` is the present owner, and an event `HANDED_OVER` holds in `case_event."toId"` who received the case. Everybody who
has ever owned it is its creator and then each receiver. `createdBy` never changes, and neither does whose `requestId` it is: a
request that its sender repeats still finds the case after it was handed over. The migration made the creator the owner of
every older case.

- **Why:** the history has to show a handover anyway, so it already knows every owner. The column is what the list is
  narrowed by.
- **Turned down:** a table of owners. It would say the same as the events, and the two could disagree.

## D35: A case also names its previous owners

Every case, in the list too, has one field more than the brief names: `previousOwners`, everybody before the present owner, in
order, the creator first, and empty without a handover. Somebody who owned the case twice is there twice. The nth event
`HANDED_OVER` leads from the nth to the next of `[...previousOwners, owner]`.

- **Why:** without it the history could not say to whom a case went. And the page could not know that somebody has owned a case,
  so it would ask them for an approval that the API refuses for ever.
- **Turned down:** the receiver in the event, which the list does not carry. The list and the number in the navigation
  need it.

## D36: The rules of a handover

The checks run in this order: the body (400), the case and then the person (404), whose case it is (403), a final case (409
`INVALID_STATE`), `ALREADY_OWNER` (409), `HAS_APPROVED` (422). An unknown person, one of another team and an administrator get
the same 404. The consent and the desk are not checked.

An approver may take a case themselves, and a case may go back to somebody who owned it. Every approval ever given counts for
`HAS_APPROVED`, also when the case is approved or partly settled by now. An approval from before a handover still counts. An
approver who gave a case away can still cancel it, because of the role. The note may be missing or `null`; one of spaces only
is 400, like a reason.

A handover that meets another act on the case follows D15: one wins, and the other answers 409. An approval does not count after
a handover that it has not seen (D23). Whose case it is goes by the case as the request first read it, for every action.
So whoever meets a handover is told that somebody has just acted, and not that the case is not theirs or that it is their own.

- **Why:** the order is that of `spec/api.md`. Judging by the first look lets nothing through: whatever was missed is refused right after,
  except approvals, and those change no owner.
- **Turned down:** checking consent and desk at a handover. It changes nothing about the trade, and the case of somebody on
  holiday has to be handed over in the evening too. Also turned down: dropping the approvals at a handover, which would ask
  people again who have seen the same trade.

## D37: The filter for the own cases, and the file

`mine` is `true` or `false`. `false` or an empty value narrows nothing, and anything else is 400. It goes by who owns a case now, and
together with every other filter. An administrator owns nothing, so the list is empty. The exported file keeps its columns
and has none for the owner; the note of a handover stands in `note` while it is the last event.

- **Why:** a mistyped value must not look like a complete list. Programs read the file by its columns.
- **Turned down:** a column `owner` in the file, which the brief does not ask for. Also turned down: 403 for an administrator, whose
  list is simply empty.

## D38: The page and the handover

The dialog offers only people who can receive the case. It shows the present owner, and it names those who have approved the case
and says why they are not in the list. An approver can choose themselves. It says what the present owner can no longer do, and that
approvals stay. A trader who owns the case reads that they cannot take it back themselves. When an approver is chosen for a case
that waits, it says that this person can then never approve or reject it, who still can, and whether they are too few. An approver
who chooses themselves also reads that they can cancel it or hand it over without owning it. Whoever has owned the case before
loses nothing new, and the dialog says that instead. A handover to oneself is called taking over, from the button to what became
of it. No message is sent, and the page says whom to tell: the new owner, and the former one if somebody else gave the case away.

The top of the page names the owner to everybody. While the case is open, it also says who handed it over last and when, with the note. An approved
case says that the owner looks after it and that the team agrees who makes the trade, and the dialog that every trader and approver of the team can still settle it. The
headline names an owner who took the case over as somebody who does not decide: only an approver can do that, so it is known
there.

After a lost answer, the history decides what is said: the handover is there when the same person has given the case to
the one it was sent to since then, whoever is chosen by now. Every handover without a clear answer is remembered until the page is
left, also when the dialog was closed, because the first can arrive after a second one to somebody else. While one is missing,
no other is sent before the case was loaded, and right after a lost answer none is offered while that fails. After any 403,
as after a 409, the case is loaded again, and the page says who did what, keeps what was typed and offers what is still
allowed. A dialog that went away in this way does not come back, even if the case does. When it cannot be
loaded, the page says that it is not certain where the case stands, and offers only to load it.

- **Why:** an owner loses the case with the handover, so a second one is refused. An approver keeps the right to it: sent
  again blindly, it would take the case back from somebody to whom the new owner has given it since. Who is left to approve is said
  here, because this is the moment in which the choice can still be another one.
- **Turned down:** showing people who cannot be chosen as disabled choices, which do not say why.
- **Also turned down**, after a review of the whole walk: a mark on cases that somebody has just received, and a filter for all open
  cases. The API has neither, and the brief asks for neither. `REPORT.md` lists both as gaps.
- **What stays open:** somebody else may hand the case on between the look and the second sending. Then an approver's second
  handover still counts, and the notice names the handovers before it.

## T1: Prisma 8, although it is new

Prisma 8.0.1 has been the stable `latest` since 2026-12-22.

- **Why:** the rule of this project is the newest stable release of every dependency.
- **Turned down:** Prisma 7, which has more examples but would need a migration to the new contract
  files soon.

## T2: The contract package holds types only

`packages/contract` is one `index.d.ts` with the JSON shapes of `spec/api.md`.

- **Why:** the two applications cannot drift apart, and nothing has to be built before anything else.
- **Turned down:** shared Zod schemas. They would tie the checks of the server, which are strict about
  input, to those of the browser, which only reads answers.

## T3: One process and one origin

The API process serves the built user interface; every address outside `/api` and `/assets` gets the page.

- **Why:** there is one port to run and to protect, no CORS, and the session cookie stays `SameSite`.
- **Turned down:** a separate web server for the files. It would be a second thing to start and to
  configure.

## T4: Oxlint with type-aware rules

The rules that need types (floating promises, unsafe `any`) run as errors, and Prettier formats. Oxlint
has no rule against `enum`; the compiler refuses it (`erasableSyntaxOnly`) in `apps/web` and `e2e`, but not
in `apps/api`, where NestJS needs parameter properties.

- **Why:** Oxlint works with TypeScript 7 and takes about a second.
- **Turned down:** ESLint with typescript-eslint, which needs the older TypeScript 6 beside ours.

## T5: Every test worker has its own database

The API and Playwright tests create databases beside the one that `DATABASE_URL` names, and drop them.

- **Why:** the tests run in parallel on a real PostgreSQL, and never touch anybody's data.
- **Turned down:** one database that is emptied between tests. It forces all tests into one line.

## T6: The page keeps a strict content security policy over plain HTTP

Everything comes from `'self'`, without inline scripts or styles. `upgrade-insecure-requests` and
`Strict-Transport-Security` are left out. Files under `/assets` are cached for a year, because their
names contain a hash; the page itself is checked with the server every time.

- **Why:** those two make a browser insist on HTTPS, and `pnpm start` serves plain HTTP. After an update,
  people get the new page at once.
- **Turned down:** the defaults of `helmet`, which contain both. A proxy with HTTPS in front should add
  them.

## T7: Dependencies may not run build scripts or add skills

`pnpm-workspace.yaml` denies both by name to the packages that ask.

- **Why:** nothing here needs them, and an install asks nobody. A skill is text that steers a coding
  assistant, so a package does not get to add one unseen.
- **Turned down:** approving them.

## T8: A program that knows only the contract checks the API

`pnpm check:contract` compares every answer with `spec/api.md` and shares no code with the project.
`pnpm check:clone` runs the three commands of the README in a fresh clone, and then `pnpm db:migrate`, which
must change nothing. `pnpm check:acceptance` fails when a sentence of the specification has no test or
command in `docs/acceptance.md`.

- **Why:** tests that share types with the code also share its mistakes.
- **Turned down:** relying on the types of `packages/contract`, which are written by hand.
