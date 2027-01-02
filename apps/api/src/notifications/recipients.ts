// Who an entry concerns, shared by the notifications about entries. Only active
// accounts are found. Whoever acts for someone else is found only while they still may
// (BR-AUTH-021, hard rule 4).
import { grantsOf } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { effectiveDelegation } from "../delegations/effective.ts";
import { ageOn } from "../principal.ts";
import type { RecipientRef } from "./message.ts";

/** An account and the entry that concerns it. The address is only for removing duplicates. */
export interface EntryAccount {
  readonly account_id: string;
  readonly entry_id: string;
  readonly email: string | null;
}
/** A recipient and the entry that concerns them, if any. */
export interface EntryRecipient {
  readonly recipient: RecipientRef;
  readonly entryId: string | null;
}
type Row = EntryAccount & { birth: string | null } & Record<string, unknown>;

/** The roles on a competition that let their holder register anyone in it (BR-REG-025). */
const REGISTERING_ROLES = [...grantsOf("registration.create")].flatMap(([role, scope]) =>
  scope === "competition" ? [role] : [],
);

/** By the exact date of birth. An unknown one counts as a minor. */
const isMinor = (birth: string | null, today: string) => (ageOn(birth, today) ?? 0) < 18;

/** The participants who have an account themselves. */
export async function participants(tx: Tx, entryIds: readonly string[], today: string) {
  const { rows } = await tx.query<Row>(
    `SELECT a.id AS account_id, ep.entry_id, i.email, c.date_of_birth::text AS birth
       FROM entry_participants ep
       JOIN persons c ON c.id = ep.person_id
       JOIN accounts a ON a.person_id = c.id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ep.entry_id = ANY($1::uuid[])`,
    [entryIds],
  );
  return rows.map((row) => ({ ...row, minor: isMinor(row.birth, today) }));
}

/** The effective guardians of the minors, until the 18th birthday. */
export async function guardians(
  tx: Tx,
  entryIds: readonly string[],
  today: string,
): Promise<EntryAccount[]> {
  const { rows } = await tx.query<EntryAccount & Record<string, unknown>>(
    `SELECT a.id AS account_id, ep.entry_id, i.email
       FROM entry_participants ep
       JOIN persons c ON c.id = ep.person_id
       JOIN delegations d ON d.subject_person_id = c.id
        AND ${effectiveDelegation("guardian", { link: "d", subject: "c", today: "$2" })}
       JOIN accounts a ON a.person_id = d.delegate_person_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ep.entry_id = ANY($1::uuid[])`,
    [entryIds, today],
  );
  return rows;
}

/**
 * The account that made each entry, once per participant, with the relationships it has to
 * that participant now. `guardian`: an effective one. `represents`: a representative of a club
 * where the participant is a confirmed member and which they have not blocked (BR-ID-046).
 */
export async function registrants(tx: Tx, entryIds: readonly string[], today: string) {
  const { rows } = await tx.query<
    Row & {
      registered_via: string;
      self: boolean;
      guardian: boolean;
      represents: boolean;
      staff: boolean;
    }
  >(
    `SELECT a.id AS account_id, e.id AS entry_id, i.email, c.date_of_birth::text AS birth,
            e.registered_via, a.person_id = c.id AS self,
            EXISTS (
              SELECT 1 FROM delegations d
               WHERE d.delegate_person_id = a.person_id AND d.subject_person_id = c.id
                 AND ${effectiveDelegation("guardian", { link: "d", subject: "c", today: "$2" })}) AS guardian,
            EXISTS (
              SELECT 1 FROM club_memberships r
                JOIN club_memberships m ON m.club_id = r.club_id
               WHERE r.person_id = a.person_id AND r.status = 'confirmed' AND r.representative
                 AND m.person_id = c.id AND m.status = 'confirmed'
                 AND NOT EXISTS (
                   SELECT 1 FROM person_club_blocks b
                    WHERE b.person_id = c.id AND b.club_id = r.club_id)) AS represents,
            (EXISTS (
              SELECT 1 FROM competition_staff s
               WHERE s.account_id = a.id AND s.competition_id = e.competition_id
                 AND s.role = ANY($3::text[]) AND s.removed_at IS NULL)
             OR EXISTS (
              SELECT 1 FROM federation_roles f
               WHERE f.account_id = a.id AND f.role = 'administrator')) AS staff
       FROM entries e
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons c ON c.id = ep.person_id
       JOIN accounts a ON a.id = e.registered_by_account_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE e.id = ANY($1::uuid[])`,
    [entryIds, today, REGISTERING_ROLES],
  );
  return rows.map((row) => ({ ...row, minor: isMinor(row.birth, today) }));
}

/**
 * The registrant side of the entries (BR-REG-025): the participants with an account, the
 * minors' guardians, and the registrant while they could still register every participant.
 * And the entries' contacts.
 */
export async function registrantSideAndContacts(
  tx: Tx,
  entryIds: readonly string[],
  today: string,
) {
  const registered = await registrants(tx, entryIds, today);
  const ended = new Set(
    registered
      .filter((row) => !(row.self || row.guardian || row.represents || row.staff))
      .map((row) => row.entry_id),
  );
  return withContacts(tx, entryIds, [
    ...registered.filter((row) => !ended.has(row.entry_id)),
    ...(await participants(tx, entryIds, today)),
    ...(await guardians(tx, entryIds, today)),
  ]);
}

/**
 * The accounts and the entries' contact addresses, as stored on the entries (BR-REG-011).
 * Contacts with the same address are one recipient, and a contact whose address is that of an
 * account here is that account (BR-NTF-003). Addresses never leave this function.
 */
export async function withContacts(
  tx: Tx,
  entryIds: readonly string[],
  accounts: readonly (Omit<EntryAccount, "entry_id"> & { readonly entry_id: string | null })[],
): Promise<EntryRecipient[]> {
  const { rows: contacts } = await tx.query<{ id: string; contact_email: string }>(
    `SELECT id, contact_email FROM entries
      WHERE id = ANY($1::uuid[]) AND contact_email IS NOT NULL ORDER BY id`,
    [entryIds],
  );
  const byAddress = new Map<string, RecipientRef>();
  const found = accounts.map(({ account_id, entry_id, email }): EntryRecipient => {
    const recipient: RecipientRef = { kind: "account", accountId: account_id };
    if (email) byAddress.set(email.toLowerCase(), recipient);
    return { recipient, entryId: entry_id };
  });
  for (const contact of contacts) {
    const address = contact.contact_email.toLowerCase();
    const recipient = byAddress.get(address) ?? { kind: "entry_contact", entryId: contact.id };
    byAddress.set(address, recipient);
    found.push({ recipient, entryId: contact.id });
  }
  return found;
}
