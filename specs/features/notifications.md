# Notifications

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `NTF` |
| **Requirements** | [§6 Email](../requirements/6-integrations.md), [§6 Web Push](../requirements/6-integrations.md), [§3 Person](../requirements/3-core-entities.md) |
| **UX flows** | None |
| **Depends on** | [domain-model.md](../domain-model.md), [backend-conventions.md](../backend-conventions.md) |
| **Last updated** | 23.12.2026 |

## 1. Goal

Every feature tells people what happened through one service, so that who is told, what they are told and in which language is decided in one place.

## 2. Scope

**In scope**
- The notification service, its delivery port and the texts
- `NTF-CMP-001`, `NTF-REG-001` to `NTF-REG-004`

**Out of scope** (with where it is handled, or why it is left out)
- Outbox, SES, a local mail adapter, queue, retries, dead letters and bounces (#212). Until then the only adapter sends and stores nothing, and no screen says that a message was sent
- Web push, calendar files, notification preferences and the account's language preference: not built yet
- Raising `NTF-REG-001` to `NTF-REG-004`: the registration operations
- Sign-in codes, which the identity service sends ([identity-accounts.md](identity-accounts.md) `NTF-ID-001`)
- Other notifications: defined in their feature specs and built with the feature
- Referees as recipients of `NTF-CMP-001`: the referee feature

## 3. Data

No tables of its own. The outbox (`OutboundMessage`, domain-model.md) comes with #212.

| Entity | Field / derived value | Notes |
|---|---|---|
| Message (in memory) | `NTF-` ID, recipient reference, language, record IDs | No address, name or text |
| Recipient reference | an account, or an entry's contact | Resolved to an address by the delivery adapter |

## 4. API

None. No operation of its own.

### Layers

| Layer | Responsibility |
|---|---|
| Feature | Calls `notifications.notify(tx, event)` once per change or batch, with an `NTF-` ID and record IDs |
| Service | Finds the recipients, removes duplicates, groups into one message per recipient |
| Templates | Turn a message into a subject and text in Finnish and English |
| `NotificationDelivery` port | `enqueue(tx, messages)`. Knows nothing of channels, so web push can use it later |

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
| `BR-NTF-005` | `NTF-CMP-001` goes to every entry's contact and, for a minor's entry, also to the minor if they have an account, to the minor's effective guardians and, when a Club Representative registered the entry, to that representative while they still represent the minor (BR-AUTH-021) and are not blocked (BR-ID-046). The age is taken from the exact date of birth when the notice is made; an unknown date counts as a minor. A pending or rejected delegation gives nothing. The guardian link gives nothing from the 18th birthday. The contact address is separate from the link: it is used as stored on the entry, whoever it belongs to and at any age (Markus, 22.12.2026) | §3 Person, §5 Age Rules, hard rule 4 |
| `BR-NTF-006` | Messages and log lines hold identifiers and `NTF-` codes only | §7 Privacy by Design, hard rule 2 |
| `BR-NTF-007` | `NTF-REG-001` and `NTF-REG-003` go to the registrant side (registration.md `BR-REG-025`): each participant with an account, a minor's effective guardians, and the registrant while they could still register every participant (BR-AUTH-021). They also go to each entry's contact address (Q120). Age, delegations, club blocks and the contact address are as in `BR-NTF-005` | §4.3, hard rule 4 |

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

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-CMP-001` | A published competition was cancelled (competitions.md `BR-CMP-021`); a never-published draft notifies nobody | Contacts of registered and waitlisted entries (for minors also the people in `BR-NTF-005`), referees whose invitation is invited, offered, maybe or accepted (built with the referee feature), and the competition's staff |

The registration notifications are defined in [registration.md](registration.md) section 8 and built here:

- `NTF-REG-001` lists the new, changed and withdrawn entries of the batch that concern the recipient, with their status. A waitlisted entry (`NTF-REG-002`) is a status in that list, not a message of its own. Recipients: `BR-NTF-007`.
- `NTF-REG-003` lists the promoted entries. Recipients: `BR-NTF-007`.
- `NTF-REG-004` lists the entries that the registrant side withdrew after `registration_closes_at`. `NTF-REG-001` is raised too. Recipients: the competition's Competition Managers.

The three `NTF-REG` events hold entry IDs of one competition only. Their recipients are covered by `AC-REG-021` to `AC-REG-023`, which stay open until delivery works (#212).

## 9. Audit, privacy and logging

No audit entries of its own: the change that raises a notification is audited. Messages hold references only. Addresses are compared inside the recipient lookup to remove duplicates and are never returned or logged.

## 10. Edge cases

- **Nobody to tell:** nothing is handed to delivery.
- **Recipient changes before sending:** the recipients and their addresses are those at the time of the change. The adapter resolves addresses in `enqueue`, since one contact may stand for several entries.
- **Texts and later edits:** a text is made from the records as they are when rendered; #212 decides when that is.

## 11. Open questions

| Question | Working assumption | Affects |
|---|---|---|
| Q116 — In which language are notifications when the recipient's language is not known? | Finnish | `BR-NTF-004` |
| Q120 — Does an entry's contact address also get confirmations and promotions? | Yes, besides the registrant side | `BR-NTF-007` |
