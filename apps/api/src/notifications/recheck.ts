// Who may still be told when a message is sent, and of which records (BR-NTF-009, hard rule 4).
import type { Tx } from "@judokisa/db";
import {
  isEntryKind,
  sameRecipient,
  type NotificationMessage,
  type RecipientRef,
  type RecordRefs,
} from "./message.ts";

interface Stored {
  readonly recipient: RecipientRef;
  readonly records: RecordRefs;
  readonly address: string;
}

/**
 * The entries an account is told of without acting for anybody: its own person takes part, or the
 * message's address is the entry's contact address.
 */
async function entriesKept(tx: Tx, accountId: string, { records, address }: Stored) {
  const entryIds = Object.entries(records).flatMap(([kind, ids]) => (isEntryKind(kind) ? ids : []));
  if (!entryIds.length) return new Set<string>();
  const { rows } = await tx.query<{ id: string; contact_email: string | null; own: boolean }>(
    `SELECT e.id, e.contact_email,
            EXISTS (
              SELECT 1 FROM entry_participants ep
                JOIN accounts a ON a.person_id = ep.person_id AND a.status = 'active'
               WHERE ep.entry_id = e.id AND a.id = $2) AS own
       FROM entries e WHERE e.id = ANY($1::uuid[])`,
    [entryIds, accountId],
  );
  return new Set(
    rows
      .filter((row) => row.own || row.contact_email?.toLowerCase() === address.toLowerCase())
      .map((row) => row.id),
  );
}

/**
 * The stored records that the recipient is still told of, or null if the message is dropped.
 * `foundNow` is what the recipient rule finds at the time of sending. Never adds a recipient or a
 * record. The two exceptions of BR-NTF-009 apply only where the rule tells the entries' own
 * participants and contacts (`tellsEntrySide`): an address that was told as the competition's
 * manager is not told as a contact instead.
 */
export async function recordsStillTold(
  tx: Tx,
  stored: Stored,
  foundNow: readonly NotificationMessage[],
  tellsEntrySide: boolean,
): Promise<RecordRefs | null> {
  const { recipient, records } = stored;
  // An entry's contact address, as stored: whoever it belongs to and at any age (BR-NTF-005).
  if (recipient.kind === "entry_contact") return records;

  const now = foundNow.find((message) => sameRecipient(message.recipient, recipient))?.records;
  const kept =
    recipient.kind === "account" && tellsEntrySide
      ? await entriesKept(tx, recipient.accountId, stored)
      : new Set<string>();
  const told = Object.entries(records).map(([kind, ids]): [string, string[]] => [
    kind,
    ids.filter(
      (id) =>
        now?.[kind]?.includes(id) ||
        // The competition goes with an entry that is kept.
        (isEntryKind(kind) ? kept.has(id) : kept.size > 0),
    ),
  ]);
  return told.some(([, ids]) => ids.length > 0) ? Object.fromEntries(told) : null;
}
