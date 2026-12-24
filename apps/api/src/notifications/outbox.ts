// The email outbox (ADR-0012 §2): the rows of `outbound_messages`, from storing to the result.
// sender.ts decides what happens to them. A row holds IDs and the address, never a text, a link
// or a token.
import { uuidv7Generator, type Clock, type Tx } from "@judokisa/db";
import { insertRows } from "../competitions/creation-repository.ts";
import type { NotificationDelivery } from "./delivery.ts";
import type { NotificationEvent, NotificationId } from "./events.ts";
import {
  recipientId,
  recipientRef,
  type Language,
  type NotificationMessage,
  type RecipientRef,
  type RecordRefs,
} from "./message.ts";

const dayMs = 24 * 60 * 60 * 1000;
/** BR-NTF-011: how long an address is kept, and how long a message may wait for a sender. */
export const addressKeptMs = 30 * dayMs;
/** How long a claimed message is kept from other senders. */
export const holdMs = 5 * 60 * 1000;

/** The addresses at the time of the change: they may change before the message is sent. */
async function addressesOf(tx: Tx, messages: readonly NotificationMessage[]) {
  const sources: Readonly<Record<RecipientRef["kind"], string>> = {
    account: `SELECT a.id, i.email FROM accounts a
                JOIN local_identities i ON i.id = a.local_subject WHERE a.id = ANY($1::uuid[])`,
    entry_contact: "SELECT id, contact_email AS email FROM entries WHERE id = ANY($1::uuid[])",
    invitation: "SELECT id, email FROM claim_invitations WHERE id = ANY($1::uuid[])",
  };
  const addresses = new Map<string, string>();
  for (const kind of ["account", "entry_contact", "invitation"] as const) {
    const ids = messages.flatMap(({ recipient }) =>
      recipient.kind === kind ? [recipientId(recipient)] : [],
    );
    if (!ids.length) continue;
    const { rows } = await tx.query<{ id: string; email: string | null }>(sources[kind], [ids]);
    for (const { id, email } of rows) if (email) addresses.set(`${kind}:${id}`, email);
  }
  return addresses;
}

/** Stores one row per recipient, for the sender with the same `siteUrl`. */
export function outboxDelivery(deps: {
  readonly clock: Clock;
  /** The web address of this stack, e.g. "http://localhost:5173". */
  readonly siteUrl: string;
}): NotificationDelivery {
  const nextId = uuidv7Generator(deps.clock);
  return {
    async enqueue(tx, event, messages) {
      const now = deps.clock.now();
      const eventId = nextId();
      const addresses = await addressesOf(tx, messages);
      const rows = messages.flatMap(({ recipient, records, language, notificationId }) => {
        const id = recipientId(recipient);
        const address = addresses.get(`${recipient.kind}:${id}`);
        // An account without an address can't be told by email.
        if (address === undefined) return [];
        return [
          [
            nextId(),
            eventId,
            notificationId,
            JSON.stringify(event),
            deps.siteUrl,
            JSON.stringify(records),
            language,
            "email",
            recipient.kind,
            id,
            address,
            "queued",
            now,
            now,
            now,
          ],
        ];
      });
      if (!rows.length) return;
      await insertRows(
        tx,
        `INSERT INTO outbound_messages
           (id, event_id, notification_id, event, site_url, records, language, channel,
            recipient_kind, recipient_id, recipient_email, status, next_attempt_at,
            created_at, updated_at)`,
        rows,
      );
    },
  };
}

/** A message that waits, as it was before this attempt. */
export interface DueMessage {
  readonly id: string;
  readonly event: NotificationEvent;
  readonly message: NotificationMessage<NotificationId>;
  readonly address: string;
  /** Earlier attempts. Also proves whose hold a row has: every claim adds one. */
  readonly attempts: number;
  readonly firstAttemptAt: Date | null;
}

/** The message of this site that has been due the longest, if any. */
export async function findDueMessage(
  tx: Tx,
  siteUrl: string,
  now: Date,
): Promise<DueMessage | undefined> {
  const {
    rows: [row],
  } = await tx.query<{
    id: string;
    notification_id: NotificationId;
    event: string;
    records: string;
    language: Language;
    recipient_kind: RecipientRef["kind"];
    recipient_id: string;
    recipient_email: string;
    attempts: number;
    first_attempt_at: Date | null;
  }>(
    `SELECT id, notification_id, event, records, language, recipient_kind, recipient_id,
            recipient_email, attempts, first_attempt_at
       FROM outbound_messages
      WHERE status = 'queued' AND channel = 'email' AND site_url = $1 AND next_attempt_at <= $2
        AND recipient_email IS NOT NULL AND created_at > $3
      ORDER BY next_attempt_at, id LIMIT 1`,
    [siteUrl, now, new Date(now.getTime() - addressKeptMs)],
  );
  if (!row) return undefined;
  return {
    id: row.id,
    event: JSON.parse(row.event) as NotificationEvent,
    message: {
      notificationId: row.notification_id,
      recipient: recipientRef(row.recipient_kind, row.recipient_id),
      language: row.language,
      records: JSON.parse(row.records) as RecordRefs,
    },
    address: row.recipient_email,
    attempts: row.attempts,
    firstAttemptAt: row.first_attempt_at,
  };
}

/** What becomes of a waiting message. */
export type Outcome =
  /** Held by a sender, or waiting for the next attempt. */
  | { readonly status: "queued"; readonly nextAttemptAt: Date }
  | { readonly status: "sent"; readonly providerMessageId: string | null }
  | { readonly status: "failed" | "dropped" };

/**
 * Writes the outcome, but only if nobody has claimed or finished the message since it had
 * `was` attempts. Returns whether it was written.
 */
export async function updateMessage(
  tx: Tx,
  id: string,
  attempts: { readonly was: number; readonly now: number },
  firstAttemptAt: Date | null,
  outcome: Outcome,
  now: Date,
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE outbound_messages
        SET status = $3, attempts = $4, first_attempt_at = $5, next_attempt_at = $6,
            finished_at = $7, provider_message_id = $8, updated_at = $9
      WHERE id = $1 AND status = 'queued' AND attempts = $2`,
    [
      id,
      attempts.was,
      outcome.status,
      attempts.now,
      firstAttemptAt,
      outcome.status === "queued" ? outcome.nextAttemptAt : null,
      outcome.status === "queued" ? null : now,
      outcome.status === "sent" ? outcome.providerMessageId : null,
      now,
    ],
  );
  return rowCount === 1;
}
