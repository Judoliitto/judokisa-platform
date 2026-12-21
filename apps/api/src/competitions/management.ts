import type { Clock, TransactionRunner, Tx } from "@judokisa/db";
import { appendAudit, type AuditEntry } from "../audit.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import { nextUpdatedAt, version } from "./version.ts";

export type ManagedCompetition = NonNullable<Awaited<ReturnType<typeof loadManagedCompetition>>>;
export type ManagementResult =
  | { outcome: "not_found" }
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
  actorAccountId: string;
  action: string;
  change: (tx: Tx, now: Date) => Promise<Pick<AuditEntry, "before" | "after">>;
}

/**
 * For edits using the competition's version (BR-API-004, BR-PRV-008). The operation
 * validates and writes its fields in change(), returning just the audit delta. Even
 * a child-only edit touches the parent so concurrent saves conflict and retry the
 * version check. Category edits with their own version use appendAudit directly.
 */
export function editCompetition(
  transactions: TransactionRunner,
  clock: Clock,
  edit: CompetitionEdit,
): Promise<ManagementResult> {
  const { action, competitionId, ifMatch, actorAccountId } = edit;
  return transactions.write(action, async (tx) => {
    const {
      rows: [current],
    } = await tx.query<{ updated_at: Date }>("SELECT updated_at FROM competitions WHERE id = $1", [
      competitionId,
    ]);
    if (!current) return { outcome: "not_found" };
    const etag = version(current.updated_at);
    if (ifMatch !== etag) return { outcome: "version_mismatch", etag };

    const now = clock.now();
    const { before, after } = await edit.change(tx, now);
    await tx.query("UPDATE competitions SET updated_at = $2 WHERE id = $1", [
      competitionId,
      nextUpdatedAt(current.updated_at, now),
    ]);
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId,
      action,
      entityType: "competition",
      entityId: competitionId,
      before,
      after,
    });
    return snapshot(tx, competitionId, now);
  });
}
