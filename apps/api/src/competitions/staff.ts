// Competition staff (features/competition-staff-video.md BR-CMP-024, BR-CMP-025). A role is a
// competition_staff row; the principal reads the active rows at every request, so a role takes
// effect, and a removal ends it, at the account's next request.
import { authorize, type AccountPrincipal } from "@judokisa/authz";
import { uuidv7Generator, type Clock, type TransactionRunner } from "@judokisa/db";
import {
  activeAccount,
  findAssignment,
  insertAssignment,
  loadMember,
  lockCompetition,
  markRemoved,
  reopenAssignment,
  replacePrimaryContact,
} from "./staff-repository.ts";
import type { StaffRole, StaffMember } from "./staff-types.ts";
import { appendAudit } from "../audit.ts";
import {
  previousCreation,
  rememberCreation,
  replayWindow,
  type CreationKey,
} from "./creation-repository.ts";

/** The roles a Competition Manager gives and removes in their own competition (Q82). */
const MANAGER_ASSIGNABLE: ReadonlySet<StaffRole> = new Set([
  "competition_responsible",
  "judoshiai_operator",
  "video_operator",
]);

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

    if (!(await activeAccount(tx, addition.accountId))) return { outcome: "unknown_account" };
    const existing = await findAssignment(tx, competitionId, addition);
    if (existing && !existing.removed) return { outcome: "role_exists" };

    const nextId = uuidv7Generator(clock);
    const id = existing?.id ?? nextId();
    if (existing) {
      // One row per account and role (the table's unique key): giving a removed role again
      // reopens its row. The audit log keeps the earlier removal.
      await reopenAssignment(tx, id, actor.accountId);
    } else {
      await insertAssignment(tx, id, competitionId, addition, actor.accountId);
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
    const result = saved.member;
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
    if (!found || !(await lockCompetition(tx, found.competitionId))) {
      return { outcome: "not_found" };
    }
    // Read again after taking the competition row, so a concurrent change retries here.
    const row = await loadMember(tx, staffId);
    if (!row) return { outcome: "not_found" };
    if (!mayAssign(actor, row.competitionId, row.member.role)) return { outcome: "forbidden" };
    if (row.removed) return { outcome: "already_removed" };

    const now = clock.now();
    const wasPrimary = row.member.isPrimaryContact;
    // Removing the primary contact clears it (BR-CMP-024).
    await markRemoved(tx, staffId, now);
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId: actor.accountId,
      action: "competition_staff_removed",
      entityType: "competition_staff",
      entityId: staffId,
      before: {
        competitionId: row.competitionId,
        accountId: row.member.accountId,
        role: row.member.role,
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
      if (!found || !(await lockCompetition(tx, found.competitionId))) {
        return { outcome: "not_found" };
      }
      const row = await loadMember(tx, staffId);
      if (!row) return { outcome: "not_found" };
      const competitionId = row.competitionId;
      if (!assignsEveryRole(actor, competitionId)) return { outcome: "forbidden" };
      if (row.removed || row.member.role !== "competition_manager")
        return { outcome: "not_a_manager" };
      if (row.member.isPrimaryContact) return { outcome: "ok", competitionId };

      const previous = await replacePrimaryContact(tx, competitionId, staffId);
      await appendAudit(tx, {
        occurredAt: clock.now(),
        actorAccountId: actor.accountId,
        action: "competition_primary_contact_set",
        entityType: "competition",
        entityId: competitionId,
        before: { primaryContactStaffId: previous },
        after: { primaryContactStaffId: staffId },
      });
      return { outcome: "ok", competitionId };
    },
  );
}
