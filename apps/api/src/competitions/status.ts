import type { AccountPrincipal } from "@judokisa/authz";
import type { Clock, TransactionRunner, Tx } from "@judokisa/db";
import { finnishToday } from "../principal.ts";
import type { Services } from "../route.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import { editCompetition, type ManagedCompetition } from "./management.ts";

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

  // Registration closes by status (registrationState).
  await tx.query(
    `UPDATE competitions SET status = 'completed', completed_at = $2, completed_by_account_id = $3
      WHERE id = $1`,
    [current.id, now, accountId],
  );
  return {
    before: { status: current.status, completedAt: null, completedByAccountId: null },
    after: { status: "completed", completedAt: now.toISOString(), completedByAccountId: accountId },
  };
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
        await notifications.notify(tx, { id: "NTF-CMP-001", competitionId: current.id });
      }
      return delta;
    },
  });
}
