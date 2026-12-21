// Competition staff (features/competition-staff-video.md BR-CMP-024, BR-CMP-025). A role is a
// competition_staff row; the principal reads the active rows at every request, so a role takes
// effect, and a removal ends it, at the account's next request.
import { authorize, type AccountPrincipal } from "@judokisa/authz";
import {
  isUuidV7,
  uuidv7Generator,
  type Clock,
  type TransactionRunner,
  type Tx,
} from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import type { Database } from "../route.ts";
import { foldSql, fold } from "../search.ts";
import {
  previousCreation,
  rememberCreation,
  replayWindow,
  type CreationKey,
} from "./creation-repository.ts";

export const STAFF_ROLES = [
  "competition_manager",
  "competition_responsible",
  "judoshiai_operator",
  "video_operator",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** The roles a Competition Manager gives and removes in their own competition (Q82). */
const MANAGER_ASSIGNABLE: ReadonlySet<StaffRole> = new Set([
  "competition_responsible",
  "judoshiai_operator",
  "video_operator",
]);

export interface StaffMember {
  id: string;
  accountId: string;
  name: string;
  role: StaffRole;
  isPrimaryContact: boolean;
}

/**
 * BR-CMP-024. Holders of `competition_staff.assign` with scope `all` give every role and set
 * the primary contact; one who holds it only through a Competition Manager role does neither
 * for manager rows. The router has already allowed the action itself.
 */
export function assignsEveryRole(actor: AccountPrincipal, competitionId: string): boolean {
  const decision = authorize(actor, "competition_staff.assign", { competitionId });
  return decision.allowed && decision.scope === "all";
}

export function mayAssign(actor: AccountPrincipal, competitionId: string, role: StaffRole) {
  return MANAGER_ASSIGNABLE.has(role) || assignsEveryRole(actor, competitionId);
}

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
async function lockCompetition(tx: Tx, competitionId: string) {
  const result = await tx.query("UPDATE competitions SET updated_at = updated_at WHERE id = $1", [
    competitionId,
  ]);
  return result.rowCount === 1;
}

async function loadMember(tx: Tx, id: string) {
  const { rows } = await tx.query<StaffRow & { competition_id: string; removed: boolean }>(
    `SELECT s.id, s.account_id, s.competition_id, s.role, s.is_primary_contact,
            s.removed_at IS NOT NULL AS removed, p.first_name, p.last_name
       FROM competition_staff s
       JOIN accounts a ON a.id = s.account_id
       JOIN persons p ON p.id = a.person_id
      WHERE s.id = $1`,
    [id],
  );
  return rows[0];
}

export type AddResult =
  | { outcome: "created"; member: StaffMember }
  | { outcome: "not_found" | "unknown_account" | "role_exists" | "idempotency_key_reused" };

export function addStaff(
  transactions: TransactionRunner,
  clock: Clock,
  actor: AccountPrincipal,
  competitionId: string,
  addition: { accountId: string; role: StaffRole },
  requestKey: string,
): Promise<AddResult> {
  const operation = "competition_staff.add";
  const key: CreationKey = { actorAccountId: actor.accountId, operation, key: requestKey };
  const request = JSON.stringify([competitionId, addition.accountId, addition.role]);
  return transactions.write(operation, async (tx): Promise<AddResult> => {
    const now = clock.now();
    const previous = await previousCreation(tx, key);
    if (previous && now.getTime() - previous.updated_at.getTime() < replayWindow) {
      if (previous.request_body !== request) return { outcome: "idempotency_key_reused" };
      return { outcome: "created", member: JSON.parse(previous.response_body) as StaffMember };
    }
    if (!(await lockCompetition(tx, competitionId))) return { outcome: "not_found" };

    const {
      rows: [account],
    } = await tx.query<{ id: string }>(
      "SELECT id FROM accounts WHERE id = $1 AND status = 'active'",
      [addition.accountId],
    );
    if (!account) return { outcome: "unknown_account" };

    const {
      rows: [existing],
    } = await tx.query<{ id: string; removed: boolean }>(
      `SELECT id, removed_at IS NOT NULL AS removed FROM competition_staff
        WHERE account_id = $1 AND competition_id = $2 AND role = $3`,
      [addition.accountId, competitionId, addition.role],
    );
    if (existing && !existing.removed) return { outcome: "role_exists" };

    const nextId = uuidv7Generator(clock);
    const id = existing?.id ?? nextId();
    if (existing) {
      // One row per account and role (the table's unique key): giving a removed role again
      // reopens its row. The audit log keeps the earlier removal.
      await tx.query(
        `UPDATE competition_staff
            SET removed_at = NULL, is_primary_contact = false, assigned_by_account_id = $2
          WHERE id = $1`,
        [id, actor.accountId],
      );
    } else {
      await tx.query(
        `INSERT INTO competition_staff
           (id, account_id, competition_id, role, is_primary_contact, assigned_by_account_id)
         VALUES ($1, $2, $3, $4, false, $5)`,
        [id, addition.accountId, competitionId, addition.role, actor.accountId],
      );
    }
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId: actor.accountId,
      action: "competition_staff_added",
      entityType: "competition_staff",
      entityId: id,
      before: null,
      after: { competitionId, accountId: addition.accountId, role: addition.role },
    });
    const saved = await loadMember(tx, id);
    if (!saved) throw new Error("Staff row missing after insert");
    const result = member(saved);
    await rememberCreation(tx, key, nextId, previous?.id, request, JSON.stringify(result), now);
    return { outcome: "created", member: result };
  });
}

export type RemoveResult = { outcome: "removed" | "not_found" | "forbidden" | "already_removed" };

export function removeStaff(
  transactions: TransactionRunner,
  clock: Clock,
  actor: AccountPrincipal,
  staffId: string,
): Promise<RemoveResult> {
  return transactions.write("competition_staff.remove", async (tx): Promise<RemoveResult> => {
    const found = await loadMember(tx, staffId);
    if (!found || !(await lockCompetition(tx, found.competition_id))) {
      return { outcome: "not_found" };
    }
    // Read again after taking the competition row, so a concurrent change retries here.
    const row = await loadMember(tx, staffId);
    if (!row) return { outcome: "not_found" };
    if (!mayAssign(actor, row.competition_id, row.role)) return { outcome: "forbidden" };
    if (row.removed) return { outcome: "already_removed" };

    const now = clock.now();
    const wasPrimary = row.is_primary_contact === true;
    // Removing the primary contact clears it (BR-CMP-024).
    await tx.query(
      "UPDATE competition_staff SET removed_at = $2, is_primary_contact = false WHERE id = $1",
      [staffId, now],
    );
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId: actor.accountId,
      action: "competition_staff_removed",
      entityType: "competition_staff",
      entityId: staffId,
      before: {
        competitionId: row.competition_id,
        accountId: row.account_id,
        role: row.role,
        isPrimaryContact: wasPrimary,
        removedAt: null,
      },
      after: { isPrimaryContact: false, removedAt: now.toISOString() },
    });
    return { outcome: "removed" };
  });
}

export type PrimaryResult =
  | { outcome: "ok"; competitionId: string }
  | { outcome: "not_found" | "forbidden" | "not_a_manager" };

export function setPrimaryContact(
  transactions: TransactionRunner,
  clock: Clock,
  actor: AccountPrincipal,
  staffId: string,
): Promise<PrimaryResult> {
  return transactions.write(
    "competition_staff.primary_contact",
    async (tx): Promise<PrimaryResult> => {
      const found = await loadMember(tx, staffId);
      if (!found || !(await lockCompetition(tx, found.competition_id))) {
        return { outcome: "not_found" };
      }
      const row = await loadMember(tx, staffId);
      if (!row) return { outcome: "not_found" };
      const competitionId = row.competition_id;
      if (!assignsEveryRole(actor, competitionId)) return { outcome: "forbidden" };
      if (row.removed || row.role !== "competition_manager") return { outcome: "not_a_manager" };
      if (row.is_primary_contact === true) return { outcome: "ok", competitionId };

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
      await appendAudit(tx, {
        occurredAt: clock.now(),
        actorAccountId: actor.accountId,
        action: "competition_primary_contact_set",
        entityType: "competition",
        entityId: competitionId,
        before: { primaryContactStaffId: previous[0]?.id ?? null },
        after: { primaryContactStaffId: staffId },
      });
      return { outcome: "ok", competitionId };
    },
  );
}
