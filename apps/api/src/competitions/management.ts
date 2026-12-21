import { authorize, type AccountPrincipal } from "@judokisa/authz";
import type { Clock, TransactionRunner, Tx } from "@judokisa/db";
import { appendAudit, type AuditEntry } from "../audit.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import { nextUpdatedAt, version } from "./version.ts";

export type ManagedCompetition = NonNullable<Awaited<ReturnType<typeof loadManagedCompetition>>>;
export type ManagementResult =
  | { outcome: "not_found" }
  | { outcome: "forbidden" }
  | { outcome: "version_mismatch"; etag: string }
  | { outcome: "ok"; competition: ManagedCompetition };

async function snapshot(tx: Tx, id: string, now: Date): Promise<ManagementResult> {
  const competition = await loadManagedCompetition(tx, id, now);
  return competition ? { outcome: "ok", competition } : { outcome: "not_found" };
}

export function readCompetition(transactions: TransactionRunner, clock: Clock, id: string) {
  // Use the runner's repeatable-read snapshot so the ETag and all child lists agree.
  return transactions.write("competition.read", (tx) => snapshot(tx, id, clock.now()));
}

interface CompetitionEdit {
  competitionId: string;
  ifMatch: string;
  actor: AccountPrincipal;
  action: string;
  auditAction: AuditEntry["action"]; // The operation’s x-audit event name.
  auditCategoryId?: string;
  changesChildren?: boolean;
  // Category writes compare their own version before entering this helper.
  change: (tx: Tx, now: Date) => Promise<Pick<AuditEntry, "before" | "after">>;
}

class ForbiddenLevelChange extends Error {}

/**
 * For edits using the competition's version (BR-API-004, BR-PRV-008). The operation
 * validates and writes its fields in change(), returning just the audit delta. Even
 * a child-only edit touches the parent so concurrent saves conflict and retry the
 * version check.
 */
export function editCompetition(
  transactions: TransactionRunner,
  clock: Clock,
  edit: CompetitionEdit,
): Promise<ManagementResult> {
  return transactions
    .write(edit.action, (tx) => saveCompetitionEdit(tx, clock, edit))
    .catch((error: unknown) => {
      if (error instanceof ForbiddenLevelChange) return { outcome: "forbidden" as const };
      throw error;
    });
}

/** Run an edit inside a transaction that also checks a category version or records a replay. */
export async function saveCompetitionEdit(
  tx: Tx,
  clock: Clock,
  edit: CompetitionEdit,
): Promise<ManagementResult> {
  const { competitionId, ifMatch, actor, auditCategoryId } = edit;
  const {
    rows: [current],
  } = await tx.query<{ updated_at: Date; level: string }>(
    "SELECT updated_at, level FROM competitions WHERE id = $1",
    [competitionId],
  );
  if (!current) return { outcome: "not_found" };
  const etag = version(current.updated_at);
  if (ifMatch !== etag) return { outcome: "version_mismatch", etag };

  const now = clock.now();
  const bumpRevision = () =>
    tx.query("UPDATE competitions SET updated_at = $2 WHERE id = $1", [
      competitionId,
      nextUpdatedAt(current.updated_at, now),
    ]);
  // Child editors write the parent before touching child rows so PostgreSQL
  // retries concurrent edits before either writer can hit a unique child key.
  if (edit.changesChildren) await bumpRevision();
  const { before, after } = await edit.change(tx, now);
  if (!edit.changesChildren) await bumpRevision();
  const {
    rows: [saved],
  } = await tx.query<{ level: string }>("SELECT level FROM competitions WHERE id = $1", [
    competitionId,
  ]);
  if (!saved) throw new Error("Competition missing during edit");
  // BR-CMP-007. Check the actual transition on every attempt. Throw to roll
  // back the whole patch, including any other fields changed alongside level.
  if (
    (current.level === "KV") !== (saved.level === "KV") &&
    !authorize(actor, "competition.create_kv", { competitionId }).allowed
  ) {
    throw new ForbiddenLevelChange();
  }
  await appendAudit(tx, {
    occurredAt: now,
    actorAccountId: actor.accountId,
    action: edit.auditAction,
    entityType: auditCategoryId ? "category" : "competition",
    entityId: auditCategoryId ?? competitionId,
    before,
    after,
  });
  return snapshot(tx, competitionId, now);
}
