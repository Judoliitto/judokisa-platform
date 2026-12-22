import { isUuidV7, type Tx } from "@judokisa/db";
import type { Database } from "../route.ts";
import { foldSql, fold } from "../search.ts";
import { STAFF_ROLES, type StaffRole, type StaffMember } from "./staff-types.ts";

/** Scope facts of a staff row (authorization.md §5.1): its competition. Removed rows too. */
export async function staffRowScope(db: Database, id: string) {
  if (!isUuidV7(id)) return null;
  const { rows } = await db.query<{ competition_id: string }>(
    "SELECT competition_id FROM competition_staff WHERE id = $1",
    [id],
  );
  return rows[0] ? { competitionId: rows[0].competition_id } : null;
}

type StaffRow = {
  id: string;
  account_id: string;
  role: StaffRole;
  is_primary_contact: boolean | null;
  first_name: string;
  last_name: string;
};

const collator = new Intl.Collator("fi");
const roleOrder = (role: StaffRole) => STAFF_ROLES.indexOf(role);

function member(row: StaffRow): StaffMember {
  return {
    id: row.id,
    accountId: row.account_id,
    name: `${row.first_name} ${row.last_name}`,
    role: row.role,
    isPrimaryContact: row.is_primary_contact === true,
  };
}

/** BR-CMP-025. Current rows by role, then by name. Names and roles only, no contact details. */
export async function listStaff(db: Database, competitionId: string): Promise<StaffMember[]> {
  const { rows } = await db.query<StaffRow>(
    `SELECT s.id, s.account_id, s.role, s.is_primary_contact, p.first_name, p.last_name
       FROM competition_staff s
       JOIN accounts a ON a.id = s.account_id
       JOIN persons p ON p.id = a.person_id
      WHERE s.competition_id = $1 AND s.removed_at IS NULL`,
    [competitionId],
  );
  return rows
    .sort(
      (a, b) =>
        roleOrder(a.role) - roleOrder(b.role) ||
        collator.compare(a.last_name, b.last_name) ||
        collator.compare(a.first_name, b.first_name) ||
        a.id.localeCompare(b.id),
    )
    .map(member);
}

export interface StaffCandidate {
  accountId: string;
  name: string;
  clubName: string | null;
  birthYear: number | null;
}

export const CANDIDATE_LIMIT = 20;

/**
 * Active accounts by exact notification email, or by name (every word of the text found in the
 * name, case and accents folded). Name, club and birth year only (BR-CMP-024). The text is
 * personal data: it goes only into query parameters, never into a log.
 */
export async function searchCandidates(db: Database, text: string): Promise<StaffCandidate[]> {
  const params: string[] = [];
  let match: string;
  if (text.includes("@")) {
    params.push(text.toLowerCase());
    match = "lower(i.email) = $1";
  } else {
    const name = foldSql("p.first_name || ' ' || p.last_name");
    match = fold(text)
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => {
        params.push(word);
        return `strpos(${name}, $${String(params.length)}) > 0`;
      })
      .join(" AND ");
  }
  const { rows } = await db.query<{
    account_id: string;
    first_name: string;
    last_name: string;
    birth_year: number | null;
    club_name: string | null;
  }>(
    `SELECT a.id AS account_id, p.first_name, p.last_name,
            EXTRACT(YEAR FROM p.date_of_birth)::integer AS birth_year,
            (SELECT min(c.display_name) FROM club_memberships m JOIN clubs c ON c.id = m.club_id
              WHERE m.person_id = p.id AND m.status = 'confirmed') AS club_name
       FROM accounts a
       JOIN persons p ON p.id = a.person_id
       JOIN local_identities i ON i.id = a.local_subject
      WHERE a.status = 'active' AND ${match}
      ORDER BY p.last_name, p.first_name, a.id
      LIMIT ${String(CANDIDATE_LIMIT)}`,
    params,
  );
  return rows.map((row) => ({
    accountId: row.account_id,
    name: `${row.first_name} ${row.last_name}`,
    clubName: row.club_name,
    birthYear: row.birth_year,
  }));
}

/**
 * Staff writers of one competition all update its row first, so concurrent writers conflict
 * and the retry decides again (backend-conventions.md §5): one role per account, one primary
 * contact. The version (updated_at) stays: the staff list is not part of the competition.
 */
export async function lockCompetition(tx: Tx, competitionId: string) {
  const result = await tx.query("UPDATE competitions SET updated_at = updated_at WHERE id = $1", [
    competitionId,
  ]);
  return result.rowCount === 1;
}

export async function loadMember(tx: Tx, id: string) {
  const { rows } = await tx.query<StaffRow & { competition_id: string; removed: boolean }>(
    `SELECT s.id, s.account_id, s.competition_id, s.role, s.is_primary_contact,
            s.removed_at IS NOT NULL AS removed, p.first_name, p.last_name
       FROM competition_staff s
       JOIN accounts a ON a.id = s.account_id
       JOIN persons p ON p.id = a.person_id
      WHERE s.id = $1`,
    [id],
  );
  const row = rows[0];
  return row && { member: member(row), competitionId: row.competition_id, removed: row.removed };
}

export async function activeAccount(tx: Tx, accountId: string) {
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM accounts WHERE id = $1 AND status = 'active'",
    [accountId],
  );
  return rows.length > 0;
}

export async function findAssignment(
  tx: Tx,
  competitionId: string,
  addition: { accountId: string; role: StaffRole },
) {
  const { rows } = await tx.query<{ id: string; removed: boolean }>(
    `SELECT id, removed_at IS NOT NULL AS removed FROM competition_staff
      WHERE account_id = $1 AND competition_id = $2 AND role = $3`,
    [addition.accountId, competitionId, addition.role],
  );
  return rows[0];
}

export async function reopenAssignment(tx: Tx, id: string, assignedBy: string) {
  await tx.query(
    `UPDATE competition_staff
            SET removed_at = NULL, is_primary_contact = false, assigned_by_account_id = $2
          WHERE id = $1`,
    [id, assignedBy],
  );
}

export async function insertAssignment(
  tx: Tx,
  id: string,
  competitionId: string,
  addition: { accountId: string; role: StaffRole },
  assignedBy: string,
) {
  await tx.query(
    `INSERT INTO competition_staff
           (id, account_id, competition_id, role, is_primary_contact, assigned_by_account_id)
         VALUES ($1, $2, $3, $4, false, $5)`,
    [id, addition.accountId, competitionId, addition.role, assignedBy],
  );
}

export async function markRemoved(tx: Tx, staffId: string, now: Date) {
  await tx.query(
    "UPDATE competition_staff SET removed_at = $2, is_primary_contact = false WHERE id = $1",
    [staffId, now],
  );
}

export async function replacePrimaryContact(tx: Tx, competitionId: string, staffId: string) {
  const { rows: previous } = await tx.query<{ id: string }>(
    `SELECT id FROM competition_staff
        WHERE competition_id = $1 AND is_primary_contact = true AND removed_at IS NULL`,
    [competitionId],
  );
  await tx.query(
    `UPDATE competition_staff SET is_primary_contact = (id = $2)
        WHERE competition_id = $1 AND (is_primary_contact = true OR id = $2)`,
    [competitionId, staffId],
  );

  return previous[0]?.id ?? null;
}
