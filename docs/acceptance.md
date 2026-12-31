# Acceptance

This matrix shows which test or command proves each part of `spec/product.md` and `spec/api.md`. A row
quotes the specification and names its proofs: the title of a test as it stands in its file, or a command.
`no requirement` marks sentences that ask for nothing by themselves.

`pnpm check:acceptance` fails when a part of the specification is not quoted here, or when a test or
command does not exist. It does not run the tests: `pnpm check` does, and `pnpm check:contract` and
`pnpm check:clone` run by themselves. CI runs all of them.

## The product: people

| Specification | Proof |
| --- | --- |
| OTC Rescue saves trades that failed elsewhere.<br>When a trade cannot be executed at our own firm<br>What the rules mean is in `product.md`.<br>How they are divided and what they look like is yours.<br>Role May<br>Status Code When<br>Route Who Answer | no requirement |
| Two teams use it, North and South.<br>Each has its own clients and its own cases, and what one team does is no business of the other. | everybody sees what the product gives them<br>an imported client can be traded<br>cases of the other team do not exist<br>clients of the other team do not exist |
| The people work under time pressure and with large amounts, at a desk and on a phone. | a rescued trade from request to file<br>a new request works by keyboard at both widths<br>a wrong amount is explained in view on a phone<br>a case changes hands from request to file |
| The application must look finished and be clear to someone who sees it for the first time. | sign-in and frame are accessible at both widths<br>the list is accessible at both widths<br>clients and import are accessible at both widths<br>case and approvals are accessible at both widths: ${colorScheme}<br>a new request works by keyboard at both widths |
| Everybody signs in with an e-mail address and a password. | signing in answers the user and sets the cookie<br>everybody sees what the product gives them |
| see the clients and cases of the own team, create cases, settle them, cancel and hand over the ones they own | everybody sees what the product gives them<br>a trader cancels only their own cases<br>a trader hands over only what they own<br>a trader settles a case of a colleague |
| everything a trader may; also approve, reject, cancel and hand over any case of the own team, but never approve or reject a case they own or have ever owned | everybody sees what the product gives them<br>an approver creates cases under the same rule<br>an approver hands over any case of the team<br>nobody decides on a case they created<br>nobody decides on a case they have ever owned |
| see all clients and cases of both teams and import clients; nothing else | everybody sees what the product gives them<br>an administrator requests nothing<br>an administrator only looks |
| A session ends 8 hours after signing in, or when the person signs out.<br>After that it is of no use to anyone. | a session ends eight hours after signing in<br>a signed-out session is of no use |
| After 5 wrong passwords in a row for one address | five wrong passwords lock the address<br>five failures in a row lock for fifteen minutes<br>parallel guesses do not pass the limit |
| Someone who tries addresses must not learn from the answers which ones exist. | an unknown address answers like a wrong password<br>five wrong passwords lock the address |

## The product: finding a desk

| Specification | Proof |
| --- | --- |
| The trader enters a client, a side, an asset, a currency and an amount | the desks are shown with fees and reasons<br>every reason has words |
| A desk cannot take a trade for these reasons, given in this order: | every reason is given, in order<br>when no desk can take the trade, every reason is given |
| the amount is below the desk's `min`<br>the amount is above the desk's `max`<br>the currency is not in the desk's `currencies`<br>the client's jurisdiction is not in the desk's `perimeter`<br>we have no agreement with the desk | every reason is given, in order |
| An amount equal to `min` is fine.<br>An amount equal to `max` is fine.<br>Coming to exactly the limit is fine. | the bounds are included |
| in the desk's timezone it is at or after the desk's `cutoff`, or a Saturday or Sunday | a desk is closed from its cutoff and at weekends, in its own time: %s in %s |
| the desk's open cases in this currency would come to more than its `openLimit`<br>Open cases are the pending, the approved and the partially settled ones, of both teams together | the limit counts the open cases of both teams<br>the search counts the open cases of both teams<br>Nora learns why Tidewater is full |
| What is settled of a case no longer counts; the rest still does. | what is settled frees the limit, the rest does not<br>an approval counts what is left of partly settled cases |
| The numbers of a desk apply in the currency of the trade; nothing is converted. | the limit counts the open cases of both teams<br>every reason is given, in order |
| the first of the desk's tiers whose `upTo` is at least the amount | the first tier that reaches the amount applies: %s |
| The fee is rounded half up to two decimals. | a fee is rounded half up: %s |
| Desks that can take the trade come first, the cheapest on top | the desks that can take the trade come first, the cheapest on top<br>desks with the same fee are sorted by name |
| A client's consent is valid through the whole day | a consent holds through its last day in UTC: at %s<br>consentValid follows the time of the request |
| For a client without valid consent nothing can be requested; the client is still shown, with the reason. | without consent nothing can be requested<br>a client without consent is shown with the reason<br>a client without consent is marked |

## The product: the life of a case

| Specification | Proof |
| --- | --- |
| The trader picks a desk and confirms. | a request above 500,000.00 becomes a pending case<br>a rescued trade from request to file |
| Everything is checked again at that moment. | everything is checked again when the case is created<br>a desk that became impossible is explained |
| An amount above 500,000.00 needs an approval, and one above 1,500,000.00 needs two, by two different approvers. | the amount says how many approvals are needed<br>the amount alone decides about the approvals: %s<br>a case above 1,500,000.00 needs two approvals<br>nobody approves a case twice |
| None of them may own the case or have ever owned it. | nobody decides on a case they created<br>nobody decides on a case they have ever owned<br>the number leaves out what one has owned<br>a case waits until its team has enough approvers |
| A case that needs an approval starts as `PENDING`.<br>Any other starts as `APPROVED`. | more than 500,000.00 needs an approval<br>the amount says how many approvals are needed<br>a request up to 500,000.00 is approved at once |
| After the first of two approvals the case is still `PENDING`.<br>It becomes `APPROVED` with the last approval that it needs. | a case above 1,500,000.00 needs two approvals<br>only the last approval that is missing changes the status<br>a large trade from request to file |
| When a team has too few approvers for a case, the case waits until it has them. | a case waits until its team has enough approvers |
| Each approval counts only when the trade could still be done at that moment<br>If they do not allow it, the case stays pending and the approver learns why. | an approval is checked at its own moment<br>both approvals are checked at their own moment<br>an approval that is not possible says why |
| Cases that were already waiting when the second approval was introduced follow the new rule.<br>Cases that were approved before stay approved. | cases of stage 1 follow the new rule only while they wait<br>an installation of stage 1 goes on |
| A rejection needs a reason. | reasons and references have one to 500 characters<br>a rejection reaches the trader |
| One rejection is enough to end the case, also after the first approval. | one rejection ends a case that has an approval |
| An approved case is settled by one settlement or by several, each with an amount and a reference.<br>Until they reach the amount of the case, it is `PARTIALLY_SETTLED`; then it is `SETTLED`. | a case is settled in parts<br>the case is settled only when nothing is left<br>a case is approved and settled<br>a case is approved and settled on the screen |
| They can never come to more than the amount of the case. | settlements never exceed the amount<br>settlements that meet never exceed the amount |
| A settlement without an amount settles all that is left. | a settlement without an amount settles all that is left |
| A pending or an approved case can be cancelled, with a reason if there is one. | a cancellation may have a reason<br>a case is cancelled with or without a reason |
| A partially settled case can no longer be cancelled; it can only be settled further. | a partly settled case can only be settled<br>an approved case ends only once |
| A case that was settled before settlements had amounts has one settlement: its whole amount, with the reference, the time and the person it had. | a case settled in stage 1 shows its one settlement<br>a settled case of stage 1 has one settlement<br>an installation of stage 1 goes on |
| `REJECTED`, `SETTLED` and `CANCELLED` are final. | each state allows only its own actions<br>%s is final for everybody<br>a finished case stays where it is |
| Every case has an owner.<br>At first that is the person who created it, also for cases from before there were owners. | more than 500,000.00 needs an approval<br>every older case belongs to its creator, %s<br>cases of stage 1 are read as before<br>cases of stage 2 are read as before<br>an older case is handed over: %s<br>an installation of stage 2 goes on |
| The owner, or an approver of the team, can hand a case that is not final over to another trader or approver of the same team, with a note if they like. | the owner hands a case over<br>an approver hands over any case of the team<br>a trader hands over only what they own<br>only people of the team receive a case<br>a finished case stays where it is<br>a case changes hands from request to file |
| An approver can also take a case over themselves, and a case can go back to somebody who owned it before. | an approver hands over any case of the team<br>a case can come back to a former owner |
| The new owner may do with the case what its creator could, and the old one no longer may | the new owner may what the creator may |
| Nobody approves or rejects a case that they own or have ever owned. | nobody decides on a case they have ever owned<br>a handover and an approval that meet do not both succeed<br>a handover and a rejection that meet do not both succeed<br>nobody decides on an older case they have owned |
| Whoever has approved a case cannot become its owner. | who cannot become the owner<br>a handover and an approval that meet do not both succeed<br>an approval from before the update still bars its approver |
| A handover changes nothing else: the status, the approvals and the settlements stay | the owner hands a case over<br>an approval from before a handover still counts<br>a handover does not check the trade<br>an installation of stage 2 goes on |
| Nobody can create a case twice by accident, whatever happens to the network or the button. | a request creates one case, however often it is sent<br>${way} before the new case has loaded leads to an empty request<br>a server error does not create a second case<br>an ended session does not create a second case<br>a double click on a desk does not confirm<br>an open question is settled before a new request |
| Two people who act on one case at the same moment cannot both succeed | only one of two people succeeds<br>an approval and a cancellation that meet do not both succeed<br>an approval and a rejection that meet do not both succeed<br>settlements that meet never exceed the amount<br>two approvals and a rejection that meet leave one outcome<br>a handover and an approval that meet do not both succeed<br>a handover and a settlement or a cancellation that meet do not both succeed<br>two handovers that meet leave one owner<br>approvals and new cases share the limit<br>the limit holds when trades arrive together |
| Only two approvers who approve at the same moment may both count, when the case needs both. | two approvals that meet both count<br>no approval too many counts |
| Every case shows its whole history: what happened, when, who did it, and what they wrote. | the history is complete<br>a case is approved and settled on the screen |

## The product: screens and import

| Specification | Proof |
| --- | --- |
| Signing in; the cases, with search, filters and pages; a new request | a rescued trade from request to file<br>an imported client can be traded<br>everybody sees what the product gives them<br>a narrowed list can be sent as a link<br>approvals shows what waits |
| `/cases`, `/cases/new` and `/cases/{id}` are fixed | everybody sees what the product gives them<br>the page is served at every address of the application |
| Someone who opens a link before signing in gets to that place after it. | a link opened before signing in is reached after it |
| The list of cases comes newest first. | the newest case comes first<br>the newest cases are shown first |
| It can be narrowed by status, by desk and to the cases that one owns, and searched by case number and client name, in upper or lower case, with or without accents. | filters narrow together<br>the list can be narrowed to the own cases<br>the search looks into number and client<br>letter case does not matter beyond ASCII<br>the search does not mind accents<br>the export finds the same cases<br>a case is found without accents<br>a narrowed list can be sent as a link<br>Sami finds his cases |
| The clients are searched by name in the same way. | clients are found without accents<br>marks alone find no client |
| The list, as it is narrowed at that moment, can be downloaded as a CSV file, all pages of it. | the export has every page of the narrowed list<br>the file has the own cases<br>the file has the narrowed list, all pages |
| The file is opened in a spreadsheet.<br>What people typed is text there, never a formula. | what people typed stays text in a spreadsheet<br>every typed column stays text<br>the file starts with a byte order mark and has the name of the server, with the time |
| People see at a glance who has approved a case, what is still missing, how much is settled and how much is left. | the list shows approvals and settlements at a glance<br>a large case is approved by two people on the screen<br>a case is settled in parts on the screen |
| The administrator uploads a CSV file (UTF-8, quoted where needed) with a header line:<br>`id,name,jurisdiction,consentExpiresOn,teamId`. | gives the clients of a right file<br>the header is checked first: %s<br>a file is imported<br>text that is not UTF-8 is refused<br>text that is not UTF-8 is refused with the way out |
| The values are separated by commas or, in the whole file, by semicolons, as the header line shows. | the header decides what separates the values<br>a file with semicolons is imported<br>a file from another spreadsheet is imported<br>a line that uses the other character is reported: %s<br>a wrong header says what was found: %s<br>every wrong line of a file with semicolons is reported<br>what is written is read<br>a wrong header is explained on a narrow screen<br>Adam imports the file from Zurich |
| A known id is updated, an unknown one is added. | an import adds and updates<br>a file is imported |
| A client cannot change teams. | a client cannot change teams<br>two imports at once cannot move a client |
| When any line is wrong, nothing at all is imported | one wrong line and nothing is imported<br>every wrong line is reported with its reasons<br>every wrong line is shown |
| A file that can be divided into clients but has letters that are not UTF-8 is stopped on the page before its lines are checked, with the way to save it. | with the way to save it, and no preview<br>a file with unreadable letters is stopped before it is sent |
| Files have up to 1,000 clients. | the limits of a file<br>a line after the 1,000th client is not examined further<br>a full file is imported quickly |

## The API: in general

| Specification | Proof |
| --- | --- |
| JSON over HTTP, under `/api`. | `pnpm check:contract` |
| Money is a string in major units.<br>A request accepts up to 12 digits and up to two decimals, and more than zero | amounts are read and written exactly: %s<br>anything else is not an amount: %j<br>a request that is not valid is refused |
| Every response has exactly two decimals.<br>So has a percentage.<br>Times are ISO 8601 in UTC. | `pnpm check:contract` |
| An error is<br>The message is for a person. | `pnpm check:contract`<br>errors never show the inside |
| The session is a cookie that signing in sets.<br>A client of the API needs to send nothing else. | `pnpm check:contract`<br>signing in answers the user and sets the cookie |
| Unknown fields in a body and in a query are ignored. | unknown fields are ignored<br>`pnpm check:contract` |
| Checks run in this order | checks run in the order of the contract<br>the first failed check answers<br>`pnpm check:contract` |
| A case or a client of another team is answered as if it did not exist, everywhere. | cases of the other team do not exist<br>clients of the other team do not exist<br>cases of the other team cannot be acted on<br>a case of the other team is not found |
| when the environment variable `TEST_CLOCK` is `1` | the time of a request is the one of the header, else the real one<br>a session ends eight hours after signing in |
| Requests may carry times in any order. | the lock counts one address in every spelling and by time<br>the lock follows the time of the request |
| A value that is not such a time answers 400. | a value that is not a time is refused |
| Without `TEST_CLOCK=1` the header is ignored. | without the test clock the header is ignored<br>`pnpm check:clone` |
| 400 `VALIDATION_ERROR`<br>401 `NOT_SIGNED_IN`<br>401 `WRONG_CREDENTIALS`<br>403 `FORBIDDEN` the role<br>403 `OWN_CASE`<br>404 `NOT_FOUND`<br>409 `INVALID_STATE`<br>409 `ALREADY_APPROVED`<br>409 `ALREADY_OWNER`<br>422 `CONSENT_EXPIRED` the client's consent is not valid<br>422 `DESK_INELIGIBLE`<br>422 `SETTLEMENT_TOO_LARGE`<br>422 `HAS_APPROVED`<br>422 `IMPORT_INVALID`<br>429 `TOO_MANY_ATTEMPTS` | `pnpm check:contract` |

## The API: routes

| Specification | Proof |
| --- | --- |
| `POST /api/session` | `pnpm check:contract`<br>signing in answers the user and sets the cookie |
| `GET /api/session`<br>`DELETE /api/session` | `pnpm check:contract`<br>a signed-out session is of no use |
| `GET /api/team` trader, approver | `pnpm check:contract`<br>the team is listed by name<br>each team sees only its own people<br>a person without a team sees no team |
| `GET /api/desks` | `pnpm check:contract`<br>the desks are those of the seed |
| `GET /api/clients` | `pnpm check:contract`<br>everybody sees the clients they may see |
| `POST /api/clients/import` | `pnpm check:contract`<br>only an administrator imports |
| `POST /api/eligibility` | `pnpm check:contract`<br>without consent nothing can be requested |
| `POST /api/cases` `Request` with `deskId` and `requestId` | `pnpm check:contract`<br>the amount says how many approvals are needed |
| `GET /api/cases?status=&deskId=&q=&mine=&page=&pageSize=` | `pnpm check:contract`<br>filters narrow together |
| `GET /api/cases/export?status=&deskId=&q=&mine=` | `pnpm check:contract`<br>the export has every page of the narrowed list |
| `GET /api/cases/{id}` | `pnpm check:contract`<br>a colleague reads the case with the current name and the kept fee |
| `POST /api/cases/{id}/approve` | `pnpm check:contract`<br>a case above 1,500,000.00 needs two approvals |
| `POST /api/cases/{id}/settle` | `pnpm check:contract`<br>a case is approved and settled<br>a case is settled in parts |
| `POST /api/cases/{id}/reject` | `pnpm check:contract`<br>a rejection keeps its reason |
| `POST /api/cases/{id}/cancel` | `pnpm check:contract`<br>a trader cancels only their own cases |
| `POST /api/cases/{id}/handover` | `pnpm check:contract`<br>the owner hands a case over<br>a trader hands over only what they own |
| `requestId` is a UUID that the caller makes once per confirmation. | a request id is a UUID of any version in any letter case<br>a requestId is a new UUID each time, also without randomUUID |
| When the same person sends it again, nothing is created; the answer is 200 with the case that exists already.<br>It says nothing about the requests of other people. | a repeated request id answers the first case, for its sender only<br>a repeated request shows the approvals so far<br>a repeated request finds a case that was handed over<br>`pnpm check:contract` |
| `reason` and `reference` have 1 to 500 characters, not only spaces. | reasons and references have one to 500 characters |
| `userId` is the id of a person of `GET /api/team`.<br>`note` has 1 to 500 characters, not only spaces; it may be missing or `null`. | a handover is checked before it is looked up<br>only people of the team receive a case<br>the owner hands a case over<br>a handover names a person and may have a note |
| `amount` of a settlement is money like that of a request. | the amount of a settlement is read like every amount |
| When it is missing or `null`, all that is left is settled. | a settlement without an amount settles all that is left |
| `status` is one status that a case can have. | takes one status that a case can have<br>the partly settled cases can be listed and exported |
| `mine` is `true` or `false`.<br>With `true` there are only the cases that the person owns now; an administrator owns none. | takes true or false for the own cases<br>the list can be narrowed to the own cases<br>the file has the own cases |
| `page` starts at 1.<br>`pageSize` is 1 to 100, 20 when it is missing. | takes pages as plain digits within their limits<br>`pnpm check:contract` |
| A page after the last one is empty. | a page after the last one is empty |
| `q` is looked for anywhere in the case's id and in the client's name. | the search looks into number and client |
| `%`, `_` and the like have no special meaning. | wildcards are ordinary characters |
| In the name, letter case and the accents of Latin, Greek and Cyrillic letters do not count, neither in `q` nor in the name | the search does not mind accents<br>letters of other scripts keep their parts<br>both ways to write an accent are the same |
| `ß` is the same as `ss`, `ø` as `o`, `ł` as `l`, `đ` as `d`, `æ` as `ae` and `œ` as `oe`. | letters without a plain form are found by their usual spelling |
| Accents alone find only a name that has them as they were typed. | marks alone find nothing<br>a name as it is stored finds its own cases |
| Of two cases with the same time, the one created later comes first. | the newest case comes first |

## The API: shapes

| Specification | Proof |
| --- | --- |
| // user<br>// client<br>// Request;<br>// Eligibility<br>// Case<br>// one person of the team;<br>// what hands a case over | `pnpm check:contract`<br>the owner hands a case over<br>a case can come back to a former owner<br>the list says who has approved<br>the list says what is settled<br>cases of stage 1 follow the new rule only while they wait |
| The CSV file of the export has the columns<br>`client`, `desk` and `createdBy` are names; `note` is the note of the last event, or empty. | `pnpm check:contract`<br>the export has every page of the narrowed list<br>the last event is the one that happened last |
