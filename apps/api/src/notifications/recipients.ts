// The accounts an entry concerns, shared by the notifications about entries. Only active
// accounts are found. Whoever acts for someone else is found only while they still may
// (BR-AUTH-021, hard rule 4).
import type { Tx } from "@judokisa/db";
import { ageOn } from "../principal.ts";

/** An account and the entry that concerns it. The address is only for removing duplicates. */
export interface EntryAccount {
  readonly account_id: string;
  readonly entry_id: string;
  readonly email: string | null;
}
type Row = EntryAccount & { birth: string | null } & Record<string, unknown>;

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

/** The effective guardians of the minors: an active link, until the 18th birthday. */
export async function guardians(
  tx: Tx,
  entryIds: readonly string[],
  today: string,
): Promise<EntryAccount[]> {
  const { rows } = await tx.query<Row>(
    `SELECT a.id AS account_id, ep.entry_id, i.email, c.date_of_birth::text AS birth
       FROM entry_participants ep
       JOIN persons c ON c.id = ep.person_id
       JOIN guardian_delegations d ON d.child_person_id = c.id AND d.status = 'active'
       JOIN accounts a ON a.person_id = d.guardian_person_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ep.entry_id = ANY($1::uuid[])`,
    [entryIds],
  );
  return rows.filter((row) => isMinor(row.birth, today));
}

/**
 * The account that made each entry, once per participant, with the relationships it has to
 * that participant now. `represents`: a representative of a club where the participant is a
 * confirmed member and which they have not blocked (BR-ID-046).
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
              SELECT 1 FROM guardian_delegations d
               WHERE d.guardian_person_id = a.person_id AND d.child_person_id = c.id
                 AND d.status = 'active') AS guardian,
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
                 AND s.role = 'competition_manager' AND s.removed_at IS NULL)
             OR EXISTS (
              SELECT 1 FROM federation_roles f
               WHERE f.account_id = a.id AND f.role = 'administrator')) AS staff
       FROM entries e
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons c ON c.id = ep.person_id
       JOIN accounts a ON a.id = e.registered_by_account_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE e.id = ANY($1::uuid[])`,
    [entryIds],
  );
  return rows.map((row) => ({ ...row, minor: isMinor(row.birth, today) }));
}

/**
 * The registrant side of the entries (BR-REG-025): the participants with an account, the
 * minors' guardians, and the registrant while they could still register every participant.
 */
export async function registrantSide(
  tx: Tx,
  entryIds: readonly string[],
  today: string,
): Promise<EntryAccount[]> {
  const registered = await registrants(tx, entryIds, today);
  const ended = new Set(
    registered
      .filter((row) => !(row.self || (row.guardian && row.minor) || row.represents || row.staff))
      .map((row) => row.entry_id),
  );
  return [
    ...registered.filter((row) => !ended.has(row.entry_id)),
    ...(await participants(tx, entryIds, today)),
    ...(await guardians(tx, entryIds, today)),
  ];
}
