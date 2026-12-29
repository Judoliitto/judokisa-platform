# Notifications

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `NTF` |
| **Requirements** | [§6 Email](../requirements/6-integrations.md), [§6 Web Push](../requirements/6-integrations.md), [§3 Person](../requirements/3-core-entities.md) |
| **UX flows** | None |
| **Depends on** | [domain-model.md](../domain-model.md), [backend-conventions.md](../backend-conventions.md) |
| **Last updated** | 25.12.2026 |

## 1. Goal

Every feature tells people what happened through one service, so that who is told, what they are told and in which language is decided in one place.

## 2. Scope

**In scope**
- The notification service, its delivery port and the texts
- The outbox, sending, and the local inbox in Mailpit ([ADR-0012](../adr/0012-email-outbox-and-secret-links.md); built in slice 5)
- `NTF-CMP-001`, `NTF-CMP-004`, `NTF-REG-001` to `NTF-REG-004`
- `NTF-ID-007` to `NTF-ID-010`, `NTF-ID-013` and `NTF-ID-015`, for guardian links and claim invitations only

**Out of scope** (with where it is handled, or why it is left out)
- SES, what starts the sending on AWS, dead letters, alerts and bounces (#212). Until then messages leave only locally, and no screen says that a message was sent
- Web push, calendar files, notification preferences and the account's language preference: not built yet
- Raising `NTF-REG-001` to `NTF-REG-004`: the registration operations
- Raising the `NTF-ID` notifications, and making the link of `NTF-ID-007`: the account and delegation operations and the nightly job
- Sign-in codes, which the identity service sends ([identity-accounts.md](identity-accounts.md) `NTF-ID-001`)
- Other notifications: defined in their feature specs and built with the feature
- Referees as recipients of `NTF-CMP-001`: the referee feature

## 3. Data

The outbox is `OutboundMessage` (domain-model.md §8), one row per message.

| Entity | Field / derived value | Notes |
|---|---|---|
| Message (in memory) | `NTF-` ID, recipient reference, language, record IDs | No address, name or text |
| Recipient reference | an account, an entry's contact, or the invited address of an invitation | Resolved to an address when the message is stored |
| OutboundMessage | event, site address, recipient, records, language, address, status, attempts, first and next attempt | IDs only, apart from the address. Never a text, a link or a token |

## 4. API

None. No operation of its own.

### Layers

| Layer | Responsibility |
|---|---|
| Feature | Calls `notifications.notify(tx, event)` once per change or batch, with an `NTF-` ID and record IDs |
| Service | Finds the recipients, removes duplicates, groups into one message per recipient |
| Templates | Turn a message into a subject and text in Finnish and English |
| `NotificationDelivery` port | `enqueue(tx, event, messages)` stores the messages. Knows nothing of channels, so web push can use it later |
| Sender | `sendDue()` claims waiting messages, checks the recipients again, makes the text and any secret link, sends, and records the result |
| Email adapter | Sends one finished email: Mailpit locally, SES later (#212) |

A new notification adds an event, a recipient rule and templates; the service does not change.

## 5. UI states

None.

## 6. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-NTF-001` | `notify` runs inside the write transaction of the change and reads and writes only through it: a retried transaction repeats it and a rolled-back one leaves nothing to send | §6 Email, backend-conventions.md §6–7 |
| `BR-NTF-002` | Features reach recipients only through `notify`. No feature imports a delivery adapter, the delivery port or an email or push provider | §6 Email |
| `BR-NTF-003` | One `notify` gives each recipient at most one message, listing every record that concerns them. Entry contacts with the same address are one recipient, and a contact with the address of an account that is also a recipient is that account | §6 Email |
| `BR-NTF-004` | A message is in the recipient's language when it is known, otherwise in Finnish (Q116). Dates follow the message's language | §3 Account, §4.15 |
| `BR-NTF-005` | `NTF-CMP-001` goes to every entry's contact and, for a minor's entry, also to the minor if they have an account, to the minor's effective guardians and, when a Club Representative registered the entry, to that representative while they still represent the minor (BR-AUTH-021) and are not blocked (BR-ID-046). The age is taken from the exact date of birth when the notice is made, and again when it is sent (`BR-NTF-009`); an unknown date counts as a minor. A pending or rejected delegation gives nothing. The guardian link gives nothing from the 18th birthday. The contact address is separate from the link: it is used as stored on the entry, whoever it belongs to and at any age (Markus, 22.12.2026) | §3 Person, §5 Age Rules, hard rule 4 |
| `BR-NTF-006` | Messages and log lines hold identifiers and `NTF-` codes only | §7 Privacy by Design, hard rule 2 |
| `BR-NTF-007` | `NTF-REG-001` and `NTF-REG-003` go to the registrant side (registration.md `BR-REG-025`): each participant with an account, a minor's effective guardians, and the registrant while they could still register every participant (BR-AUTH-021). They also go to each entry's contact address (decision Q120). Age, delegations, club blocks and the contact address are as in `BR-NTF-005` | §4.3, hard rule 4 |
| `BR-NTF-008` | Messages are stored in the transaction of the change and sent only after it has committed. A sender takes only messages of its own site address. A failed sending never affects the change. It is tried again after 1 minute, then after a doubling wait of at most 1 hour, and given up when an attempt fails 24 hours or more after the first one (`failed`; #212 may choose a longer time for AWS). Time when no sender ran before the first attempt doesn't count. A message may in rare cases arrive twice | [ADR-0012](../adr/0012-email-outbox-and-secret-links.md) §2 |
| `BR-NTF-009` | When a message is sent, the recipient rule runs again with that moment's Finnish date. Somebody who acts for another person, or an invited address, that the rule no longer finds gets nothing (`dropped`), and one it still finds is told only of the records it finds now. No recipient is added. Two are kept whatever has changed: a person's own active account, for a message about that person, also when they have turned 18 meanwhile; and an entry's contact address as stored (`BR-NTF-005`). When a dropped account had the same address as an entry's contact, the message goes to it as the contact, about that entry only. The exceptions apply to notifications that go to an entry's own people and contact, so not to `NTF-REG-004`, which a removed Competition Manager doesn't get even as the entry's contact | Hard rule 4 |
| `BR-NTF-010` | A secret link is made when its message is sent. Only the hash of its token is stored. The token is never in the outbox, a queue, a log, an error or an API answer | [ADR-0012](../adr/0012-email-outbox-and-secret-links.md) §3, hard rule 5 |
| `BR-NTF-011` | The address on a message is erased 30 days after it was sent, dropped or given up. A message that is still waiting 30 days after it was stored, because no sender ran, becomes `failed` and loses its address too; one that a sender holds at that moment is left to a later run. The rest of the row stays | §7 Privacy by Design, Q49 |
| `BR-NTF-012` | The Mailpit adapter works only in the local environment (BR-DEV-005). Where no email adapter is set, messages are neither stored nor sent | Hard rule 2, developer-experience.md §5.8 |
| `BR-NTF-013` | `NTF-ID-007` goes to the invited address while the invitation is pending and its link has not expired, the person has no account, and whoever invited could still do it: an effective guardian or an Administrator, with an active account. An invitation at 18 goes only to an adult, and never to the address of an account of their guardian or former guardian. `NTF-ID-008` goes to whoever invited, on the same condition about them, and to nobody for an invitation at 18 | identity-accounts.md BR-ID-018 to BR-ID-020, delegations.md BR-ID-043, Q138 |
| `BR-NTF-014` | `NTF-ID-009` goes to everyone who may approve the request when it is made and still may when it is sent: the child from 13, the child's effective guardians and, only when the request waits for an Administrator (admin-tasks.md `BR-ADM-021`), the Administrators who may decide it; never the requester. Until slice 9b is built, Administrators get it about every request. The authorization layer's own rule decides. Club Representatives are added when clubs can vouch (Q134) | delegations.md BR-ID-033, BR-ID-035, authorization.md §6.3, Q213 |
| `BR-NTF-015` | `NTF-ID-010` goes only to the requester. The text tells the outcome, and for a request that was not approved the name the requester typed, while it is kept. It never tells anything of the matched Person, nor who decided or could decide. A request that ended because the child turned 18 has the same text as an expired one. An approval is told only while the link is effective, and a cancelled request is not told | delegations.md BR-ID-031, BR-ID-034 |
| `BR-NTF-016` | `NTF-ID-013` tells of a guardian link that began or ended: the child if they have an account, the guardian of the link, and the child's other effective guardians. A new link is told only while it is effective. From the child's 18th birthday only the person themselves is told of an ended one. The guardian whose link ended gets the child's first name only. A request that never became a link, and the end at 18 (`NTF-ID-015`), are not told here. Coach and helper links are added when they are built (Q135) | delegations.md §8, hard rule 4 |
| `BR-NTF-017` | `NTF-ID-015` goes to the person, if they have an account, and to the guardians whose links ended at 18. It is the only message a former guardian gets about an adult. The recipients come from the ended links, so it still reaches them when it is sent later. It is not sent if a corrected date of birth makes the person a minor again. The former guardian's text says that the person can create their own login if they don't have one, and never whether they have one or were invited | delegations.md BR-ID-041, BR-ID-043, hard rule 4 |
| `BR-NTF-018` | The subject of an `NTF-ID` message holds no name, because phones show subjects on a locked screen | §7 Privacy by Design |
| `BR-NTF-019` | `NTF-ID-016` tells a minor's effective guardians with an active account that an Administrator has invited the child to their own login, and that a guardian can cancel the invitation. It goes while the invitation is pending and still works, and also when a new invitation replaces an earlier one. It never has the invited address or tells how the address was checked. A guardian who made the invitation as a guardian isn't told, nor are the other guardians then. Built in slice 9b | admin-tasks.md BR-ADM-027, Q214, hard rule 4 |

Disabled accounts are not recipients. An entry contact is used as stored on the entry (registration.md `BR-REG-011`).

## 7. Acceptance criteria

### `AC-NTF-001` — The right people are told

Verifies: `BR-NTF-005`

```gherkin
Given a cancelled competition with entries of minors and adults and a Competition Manager
When NTF-CMP-001 is raised
Then every entry contact of a registered or waitlisted entry is a recipient
And the minors with an account, their effective guardians and registering Club Representatives, and the staff
And a guardian link gives nothing from the child's 18th birthday, nor does representing a club that the minor has left or blocked
And the contact of a withdrawn entry is not told
```

### `AC-NTF-002` — One message each

Verifies: `BR-NTF-003`, `BR-NTF-004`

```gherkin
Given a recipient that is found several times, for several entries
When the messages are made
Then they get one message that lists each entry once, in Finnish unless their language is known
```

### `AC-NTF-003` — Messages follow the transaction

Verifies: `BR-NTF-001`

```gherkin
When the write transaction is retried after a conflict
Then each message is stored once
When the change is rolled back
Then no message is stored
```

### `AC-NTF-004` — One way out

Verifies: `BR-NTF-002`

```gherkin
Given a feature module imports a delivery adapter, the port or a provider
When the tests run
Then they fail, naming the file
```

### `AC-NTF-005` — Texts in both languages

Verifies: `BR-NTF-004`, `BR-NTF-006`

```gherkin
Given a message that holds record IDs only
When it is rendered
Then it has a subject and a text in its language, Finnish or English
And an English text uses the Finnish reason when there is no English one
```

### `AC-NTF-006` — Sent after the change

Verifies: `BR-NTF-008`

```gherkin
Given Mailpit is not running
When a manager cancels a published competition
Then the cancellation succeeds and its messages wait
When Mailpit runs again and the next attempt is due
Then each recipient gets the message in Mailpit
And two senders working at the same time don't both send it
And a sender with another site address does not send it
```

### `AC-NTF-007` — Checked again before sending

Verifies: `BR-NTF-009`

```gherkin
Given a message about a child's entry waits for the child's guardian
When the child turns 18 before it is sent
Then the guardian does not get it and its status is "dropped"
And the child's own account and the entry's contact address get theirs
When the guardian's address is also the entry's contact address
Then that address gets the message, about that entry only
```

### `AC-NTF-008` — The secret link exists only in the message

Verifies: `BR-NTF-010`

```gherkin
Given Sanna invited Eetu to his own login and the message has not been sent
Then no token hash exists for the invitation
When the message is sent
Then the link in it opens the invitation
And the database holds only the hash of its token, and no log line holds the token or the address
When the invitation is revoked before the message is sent
Then nothing is sent
```

### `AC-NTF-009` — Addresses are erased

Verifies: `BR-NTF-011`

```gherkin
Given one message was sent and another was given up, both 30 days ago
And a third was stored 30 days ago and still waits
When the retention job runs
Then none has an address
And the first two keep their status and the third is "failed"
```

### `AC-NTF-010` — Mailpit only locally

Verifies: `BR-NTF-012`

```gherkin
Given the Mailpit address is set
When the API starts in preview, staging or production
Then it refuses to start and names the setting
```

### `AC-NTF-011` — Who is told of a claim invitation

Verifies: `BR-NTF-013`

```gherkin
Given Sanna invited Eetu to his own login
Then the invited address is told while the invitation is pending
And not when it was revoked, has expired or was accepted, or has waited 14 days unsent
And not when Sanna has stepped down, her account is deactivated or Eetu is 18
When Eetu accepts it
Then Sanna is told, while she could still invite him
Given Kaisa Nieminen invited him as an Administrator
Then the same holds, at any age of Eetu, while Kaisa has the role
Given an invitation at 18
Then it goes only when Eetu is an adult, never to Sanna's address, and nobody is told of its acceptance
```

### `AC-NTF-012` — Who is told of a guardian request

Verifies: `BR-NTF-014`

```gherkin
Given Tiina Koskinen asked to be Aino Koskinen's guardian
When the request is made
Then Aino (13 or older) and her effective guardians each get one message
And no Administrator does, because the family can decide
And Tiina gets none, also as an Administrator
And coaches, former guardians and disabled accounts get none
And Aino is not told before her 13th birthday or with no date of birth
When the request is decided or Aino turns 18 before the message is sent
Then nobody gets it
Given Heidi Laine asked to be the guardian of Veeti Laine (11, no login, no guardian)
Then each Administrator gets one message, except one who has a part in Veeti's family
```

### `AC-NTF-017` — Guardians are told when an Administrator invites their child

Verifies: `BR-NTF-019`

```gherkin
Given Kaisa Nieminen, an Administrator, invites Eetu Lehtinen (9) to his own login
Then Sanna, his guardian, gets a message that names Eetu and says that she can cancel the invitation
And it doesn't have the invited address
When the invitation is cancelled before the message is sent, or Sanna is no longer Eetu's guardian
Then she doesn't get it
When Sanna invites Eetu herself, or Kaisa invites Lauri Peltonen (26)
Then nobody gets this message
```

### `AC-NTF-013` — What the requester is told

Verifies: `BR-NTF-015`

```gherkin
Given Tiina Koskinen asked to be Aino Koskinen's guardian
When the request is approved, rejected or expires
Then only Tiina is told
And an approval is told only while the link is effective
And a cancelled or waiting request is not told
And the text tells nothing of Aino's record, nor who decided or could decide
And a rejection names the child as Tiina typed the name
And a request that ended because Aino turned 18 reads like an expired one
```

### `AC-NTF-014` — Who is told of a guardian link

Verifies: `BR-NTF-016`

```gherkin
Given Sanna is Iida Lehtinen's guardian
When Mikko Rantanen becomes her guardian too, or that link ends
Then Iida (if she has an account), Mikko and Sanna are told
And a new link is told only while it is effective, and a request or a coach link is not told
And Mikko, when his link ended, is told Iida's first name only
When the message is sent from Iida's 18th birthday on
Then only Iida hears of an ended link
```

### `AC-NTF-015` — The notice at 18

Verifies: `BR-NTF-017`

```gherkin
Given Sanna's and Mikko's guardian links for Iida ended because she turned 18
Then Iida (if she has an account), Sanna and Mikko are told, also when the message is sent later
And a guardian removed earlier or a request that ended that day is not counted
And nothing is sent if a corrected date of birth makes Iida a minor again
And the former guardian's text says that the person can create their own login if they have none
And it is the same whether or not the person has a login
```

### `AC-NTF-016` — No names in subjects

Verifies: `BR-NTF-018`

```gherkin
Given every case of every NTF-ID text, in Finnish and English
When it is rendered
Then no subject holds a name
```

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-CMP-001` | A published competition was cancelled (competitions.md `BR-CMP-021`); a never-published draft notifies nobody | Contacts of registered and waitlisted entries (for minors also the people in `BR-NTF-005`), referees whose invitation is invited, offered, maybe or accepted (built with the referee feature), and the competition's staff |

`NTF-CMP-004` is defined in [competitions.md](competitions.md) section 8 and built here: the Competition Managers with an active account, of a competition that the nightly job completed. One with no manager tells nobody.

The registration notifications are defined in [registration.md](registration.md) section 8 and built here:

- `NTF-REG-001` lists the new, changed, moved and withdrawn entries of the batch that concern the recipient, with their status. A moved entry (registration-organizers.md `BR-REG-119`) also shows the class it left: the code of the category and the weight class, which the event keeps, because the old class may be gone when the message is sent. A waitlisted entry (`NTF-REG-002`) is a status in that list, not a message of its own. Recipients: `BR-NTF-007`.
- `NTF-REG-003` lists the promoted entries. Recipients: `BR-NTF-007`.
- `NTF-REG-004` lists the entries that the registrant side withdrew after `registration_closes_at`. `NTF-REG-001` is raised too. Recipients: the competition's Competition Managers.

The `NTF-ID` notifications are defined in [identity-accounts.md](identity-accounts.md) section 8 and [delegations.md](delegations.md) section 8. Those built here:

- `NTF-ID-007` and `NTF-ID-008` hold the invitation. Recipients: `BR-NTF-013`.
- `NTF-ID-009` holds the request. Recipients: `BR-NTF-014`.
- `NTF-ID-016` (slice 9b) holds the invitation. Recipients: `BR-NTF-019`.
- `NTF-ID-010` holds the request. Recipients: `BR-NTF-015`.
- `NTF-ID-013` holds the link, as created or as ended. Recipients: `BR-NTF-016`.
- `NTF-ID-015` is raised once per person, with all their links that ended at 18. Recipients: `BR-NTF-017`.

The three `NTF-REG` events hold entry IDs of one competition only. Their recipients are covered by `AC-REG-021` to `AC-REG-023`, which stay open until SES delivers on AWS (#212). The outbox and the local sending are built in slice 5 (ADR-0012).

## 9. Audit, privacy and logging

No audit entries of its own: the change that raises a notification is audited. Messages hold references only. Addresses are compared inside the recipient lookup to remove duplicates, stored on the outbox row (`BR-NTF-011`) and never logged. An error from the email service is logged as a code only, because its text can repeat the address.

## 10. Edge cases

- **Nobody to tell:** nothing is handed to delivery.
- **Recipient changes before sending:** nobody is added, and people who may no longer act for the person are left out (`BR-NTF-009`). The address is the one at the time of the change, since one contact may stand for several entries. Whether a dropped account's address is an entry's contact is decided from the entry as it is when the message is sent.
- **A rule that runs twice:** a recipient rule must give the same answer when it is sent as when the change was made, unless somebody's rights have changed. A notice that a link has ended therefore finds its people from the ended link, not from a link that was active before.
- **Texts and later edits:** a text is made from the records as they are when it is sent.
- **Sent twice with a secret link:** only the link in the newer message works (ADR-0012).

## 11. Open questions

| Question | Working assumption | Affects |
|---|---|---|
| Q116 — In which language are notifications when the recipient's language is not known? (answered) | Finnish | `BR-NTF-004` |
