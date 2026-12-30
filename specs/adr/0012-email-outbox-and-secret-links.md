# ADR-0012: Email outbox and secret links

| | |
|---|---|
| **Status** | Accepted (23.12.2026): a small outbox, Mailpit locally, and secret links made when the message is sent. The AWS part is decided in #212 |
| **Date** | 23.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | features/notifications.md, domain-model.md §8, developer-experience.md §4–§5, #212 |

## Context

The notification service finds who is told and what they are told, but nothing sends the messages. Slice 5 needs one of them locally: a guardian invites a child to their own login (`AC-ID-007`), and the child needs the link.

Two things are hard. A message must not be sent if the change is rolled back, and it must not get lost if sending fails. And an invitation link is a secret: **whoever has it can take the child's account.** Only a hash of its token may be stored, but the message is sent after the request that created the invitation has ended.

This ADR decides both once, so that Amazon SES (#212) can be added later without changing the features.

## Decision drivers

1. No lost, invented or misdirected messages. Age and guardian rules hold when the message leaves (hard rule 4).
2. No plain token in the database, a queue, backups or logs (hard rules 2 and 5).
3. The same code locally and on AWS, apart from the last step.
4. Little to build in slice 5.

## 1. Where local messages are read

| Option | For | Against |
|---|---|---|
| **Mailpit** | Already started by `pnpm bootstrap`. Shows the message as an email, with working links. Has search and an API for tests. MIT licence | Not inside our own site |
| Our own page at `/_dev` | One address | A page and an API operation that show secret links, which we must build, test and keep out of production. Its messages disappear when the API restarts |

**Mailpit.** It needs less code and adds no operation that could leak links. The adapter calls Mailpit's HTTP API with `fetch`, so no email library is needed.

## 2. From the change to the message

| Option | For | Against |
|---|---|---|
| Send in memory after the commit | Least code | A crash or a stopped Mailpit loses the message. Doesn't fit AWS: Lambda freezes the process after the response |
| **A small outbox table** | The message is saved with the change. Sending is retried. #212 keeps the table and the sending code | One table, and something must start the sending |
| A full queue now | Closest to AWS | Needs a local copy of SQS for no benefit yet |

**A small outbox.** `enqueue` writes one row per recipient in the transaction of the change. A separate function, `sendDue`, sends the waiting rows after the commit. Locally the API process calls it every second. That works because a local process keeps running. On AWS something else must start it, which #212 decides.

`sendDue` works in three steps:

1. **Claim,** in one transaction: take waiting rows, hold them for 5 minutes, check the recipients again, make the text, and make the secret link if there is one.
2. **Send,** outside any transaction, with a time limit of 30 seconds per message. A claim takes only as many rows as fit well inside the hold, so no other sender takes a message that is still being sent.
3. **Record** the result: sent, or the time of the next attempt (`BR-NTF-008`), which replaces the hold.

Each row holds the site address of the API that stored it. Links use that address, and a sender claims only rows of its own address. Checkouts that share one local database therefore don't send each other's messages. On AWS each environment has one address.

Two senders can't claim the same row, because the second one gets a transaction conflict. If the process dies between steps 2 and 3, the message is sent again. A message can therefore arrive twice, but it is not lost.

## 3. The secret link

| Option | What is exposed | Verdict |
|---|---|---|
| Plain token in the outbox row | Anyone who can read the database or a backup can take the account while the invitation is valid | Rejected |
| Encrypted token in the outbox row | Nothing without the key. But the key must be stored, rotated and guarded, and ciphertext stays in backups | Works, more to look after |
| Token calculated from a server key and the invitation ID | Nothing in the database. But **the key alone opens every pending invitation**, also later ones | Works, one very valuable secret |
| Send inside the request, before the token is forgotten | Nothing stored. But a failed sending can't be retried, and this message would bypass the outbox | Rejected |
| **Make the token when the message is sent** | Nothing stored except the hash. The token is in the memory of the sending process and in the message | **Chosen** |

**The token is made in step 1, just before sending.** Creating an invitation saves the invitation and an ActionToken row without a hash. Until the message leaves, no link exists that anyone could use. When the row is claimed, the sender makes a random token, saves its hash, and puts the plain token only in the message.

**The 14 days start when the message is sent** (BR-ID-019): the sender sets the expiry together with the hash, and a retry sets both again. Creating the invitation also sets an expiry of 14 days, so that an invitation whose message never left ends too.

What remains exposed, whichever option is chosen: the link is readable in the recipient's inbox, by the email provider, and locally in Mailpit. That is the nature of a link sent by email. The invitation is therefore single-use, ends after 14 days and can be revoked.

**The cost:** a retried sending makes a new token. If the first message did arrive after all, its link no longer works, but the link in the second message does. This needs a crash or a timeout at the wrong moment.

Links that must keep working across several messages, such as the referees' (§4.14), get one ActionToken row per message instead. The referee feature decides that.

## Consequences

- #212 replaces the last step (SES instead of Mailpit) and what starts the sending. It adds bounces, a dead-letter queue and alerts. If it uses SQS, the queue carries row IDs only, never a text, an address or a token.
- The API that creates an invitation can never return its link, not even to the guardian or an Administrator.
- Before the first real message, two things must be in place: the erasure of addresses, and a guard in preview and staging against sending to made-up addresses. The guard belongs to #212.

## Things to verify

- When building: claiming with two senders, on PostgreSQL. The same tests passed on Aurora DSQL on 29.12.2026 (#907).
- In #212: what starts `sendDue` on AWS, and how fast a message leaves.

## Sources

Read on 23.12.2026. The Mailpit API was read from the version pinned in `compose.yaml` (v1.35.1).

- Mailpit: [API](https://mailpit.axllent.org/docs/api-v1/), [search](https://mailpit.axllent.org/docs/usage/search-filters/), [reading messages in tests](https://mailpit.axllent.org/docs/integration/), [settings](https://mailpit.axllent.org/docs/configuration/runtime-options/), [licence](https://github.com/axllent/mailpit/blob/develop/LICENSE)
- [ADR-0003](0003-database.md) for conflicts, [ADR-0011](0011-scheduled-jobs.md) for jobs and why a timer doesn't work on Lambda
