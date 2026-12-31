import type { AccountPrincipal } from "@judokisa/authz";
import type { Clock, TransactionRunner, Tx } from "@judokisa/db";
import { finnishToday } from "../principal.ts";
import type { Database, Services } from "../route.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import { editCompetition, type ManagedCompetition } from "./management.ts";
import { nextUpdatedAt } from "./version.ts";

type Reason = NonNullable<ManagedCompetition["cancellationReason"]>;
type Change = { kind: "publish" } | { kind: "complete" } | { kind: "cancel"; reason: Reason };

const auditActions = {
  publish: "competition_published",
  cancel: "competition_cancelled",
  complete: "competition_completed",
} as const;

export class InvalidStatusChange extends Error {}

export class CompetitionNotEnded extends Error {}

export class PublishIncomplete extends Error {
  readonly missing: ManagedCompetition["setupChecklist"];
  constructor(missing: ManagedCompetition["setupChecklist"]) {
    super("publish_incomplete");
    this.missing = missing;
  }
}

async function publish(tx: Tx, current: ManagedCompetition, now: Date) {
  if (current.status !== "draft") throw new InvalidStatusChange();
  if (current.setupChecklist.length) throw new PublishIncomplete(current.setupChecklist);

  await tx.query("UPDATE competitions SET status = 'published', published_at = $2 WHERE id = $1", [
    current.id,
    now,
  ]);
  return {
    before: { status: current.status, publishedAt: current.publishedAt },
    after: { status: "published", publishedAt: now.toISOString() },
  };
}

async function cancel(
  tx: Tx,
  current: ManagedCompetition,
  now: Date,
  accountId: string,
  reason: Reason,
) {
  if (current.status !== "draft" && current.status !== "published") throw new InvalidStatusChange();

  // Registration closes by status. Preserve published_at for public visibility (BR-CMP-001).
  await tx.query(
    `UPDATE competitions SET status = 'cancelled', cancelled_at = $2, cancelled_by_account_id = $3,
            cancellation_reason_fi = $4, cancellation_reason_en = $5 WHERE id = $1`,
    [current.id, now, accountId, reason.fi, reason.en],
  );
  return {
    before: {
      status: current.status,
      cancelledAt: null,
      cancelledByAccountId: null,
      cancellationReason: null,
    },
    after: {
      status: "cancelled",
      cancelledAt: now.toISOString(),
      cancelledByAccountId: accountId,
      cancellationReason: reason,
    },
  };
}

async function complete(tx: Tx, current: ManagedCompetition, now: Date, accountId: string) {
  if (current.status !== "published") throw new InvalidStatusChange();
  // BR-CMP-022: from the end date in Finnish time. ISO dates compare as strings.
  if (finnishToday(now) < current.endsOn) throw new CompetitionNotEnded();

  return markCompleted(tx, current.id, now, accountId);
}

/** The change itself, for a published competition. `accountId` is null when the job completes it. */
async function markCompleted(tx: Tx, competitionId: string, now: Date, accountId: string | null) {
  // Registration closes by status (registrationState).
  await tx.query(
    `UPDATE competitions SET status = 'completed', completed_at = $2, completed_by_account_id = $3
      WHERE id = $1`,
    [competitionId, now, accountId],
  );
  return {
    before: { status: "published", completedAt: null, completedByAccountId: null },
    after: { status: "completed", completedAt: now.toISOString(), completedByAccountId: accountId },
  };
}

/** BR-CMP-022: published, and `ends_on` at least 7 days before the Finnish date $1. */
const overdue = "status = 'published' AND ends_on <= $1::date - 7";

/** The competitions that nobody has completed in time, for the nightly job. */
export async function findOverdueCompetitions(db: Database, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM competitions WHERE ${overdue} ORDER BY ends_on, id`,
    [finnishToday(now)],
  );
  return rows.map(({ id }) => id);
}

export interface OverdueCompetition extends Record<string, unknown> {
  readonly id: string;
  readonly updatedAt: Date;
}

export async function lockOverdueCompetitions(tx: Tx, ids: readonly string[], now: Date) {
  // Locked by the primary key alone, as Aurora DSQL needs it. The condition is read with the
  // locked row, so a competition that a manager has completed meanwhile is left out.
  const { rows } = await tx.query<OverdueCompetition & { due: boolean }>(
    `SELECT id, updated_at AS "updatedAt", ${overdue} AS due FROM competitions
      WHERE id = ANY($2::uuid[]) FOR UPDATE`,
    [finnishToday(now), ids],
  );
  return rows.filter((row) => row.due);
}

/** Completes with no completing account, and moves the version on as an edit does. */
export async function completeOverdueCompetition(
  tx: Tx,
  { id, updatedAt }: OverdueCompetition,
  now: Date,
) {
  const delta = await markCompleted(tx, id, now, null);
  await tx.query("UPDATE competitions SET updated_at = $2 WHERE id = $1", [
    id,
    nextUpdatedAt(updatedAt, now),
  ]);
  return { action: auditActions.complete, ...delta };
}

interface Edit {
  actor: AccountPrincipal;
  competitionId: string;
  ifMatch: string;
}

export function changeStatus(
  transactions: TransactionRunner,
  clock: Clock,
  edit: Edit,
  change: Change,
  notifications: Services["notifications"],
) {
  return editCompetition(transactions, clock, {
    ...edit,
    action: "competition.change_status",
    auditAction: auditActions[change.kind],
    change: async (tx, now) => {
      const current = await loadManagedCompetition(tx, edit.competitionId, now);
      if (!current) throw new Error("Competition missing during edit");
      if (change.kind === "publish") return publish(tx, current, now);
      if (change.kind === "complete") return complete(tx, current, now, edit.actor.accountId);

      const delta = await cancel(tx, current, now, edit.actor.accountId, change.reason);
      if (current.status === "published") {
        await notifications.notify(tx, { id: "competitionCancelled", competitionId: current.id });
      }
      return delta;
    },
  });
}
