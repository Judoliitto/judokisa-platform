// Automatic promotion from the waiting list (features/registration.md BR-REG-015).
import type { Tx } from "@judokisa/db";
import { appendAudits } from "../audit.ts";
import type { Services } from "../route.ts";
import { changeCounts } from "./counts.ts";

interface Promotion {
  readonly competitionId: string;
  /** Whose change freed the place. */
  readonly actorAccountId: string;
  readonly now: Date;
}

interface Capacity {
  /** Null is no limit. */
  max: number | null;
  registered: number;
}

const places = ({ max, registered }: Capacity) => (max === null ? Infinity : max - registered);

/** Whether a changed `max_entries` may give room to someone. */
export function capacityRaised(before: number | null, after: number | null): boolean {
  return before !== null && (after === null || after > before);
}

/**
 * Registers the earliest waitlisted entries that have a free place in the competition and in
 * their category. Call it in the transaction that frees a place, after its other writes:
 * otherwise a new entry could take the place first. Does nothing in manual mode, after the
 * changes deadline, or when the competition is not published.
 */
export async function promoteWaitlisted(
  tx: Tx,
  notifications: Services["notifications"],
  { competitionId, actorAccountId, now }: Promotion,
): Promise<void> {
  const {
    rows: [competition],
  } = await tx.query<{ max: number | null; registered: number }>(
    `SELECT max_entries AS max, registered_count AS registered FROM competitions
      WHERE id = $1 AND status = 'published' AND waitlist_promotion = 'automatic'
        AND COALESCE(changes_allowed_until, registration_closes_at) > $2`,
    [competitionId, now],
  );
  if (!competition) return;
  const { rows: waitlisted } = await tx.query<{
    id: string;
    categoryId: string;
    max: number | null;
    registered: number;
  }>(
    `SELECT e.id, e.category_id AS "categoryId", c.max_entries AS max,
            c.registered_count AS registered
       FROM entries e JOIN categories c ON c.id = e.category_id
      WHERE e.competition_id = $1 AND e.status = 'waitlisted'
      ORDER BY e.waitlisted_at, e.id`,
    [competitionId],
  );

  let free = places(competition);
  const freeIn = new Map(waitlisted.map((entry) => [entry.categoryId, places(entry)]));
  const promoted = waitlisted.filter(({ categoryId }) => {
    const inCategory = freeIn.get(categoryId) ?? 0;
    if (free <= 0 || inCategory <= 0) return false;
    free -= 1;
    freeIn.set(categoryId, inCategory - 1);
    return true;
  });
  if (!promoted.length) return;

  const entryIds = promoted.map(({ id }) => id);
  await changeCounts(
    tx,
    competitionId,
    promoted.map(({ categoryId }) => ({ categoryId, change: 1 })),
  );
  // A later version also on a stopped clock, as nextUpdatedAt gives.
  await tx.query(
    `UPDATE entries SET status = 'registered', waitlisted_at = NULL,
            updated_at = GREATEST($2::timestamptz, updated_at + interval '1 millisecond')
      WHERE id = ANY($1::uuid[])`,
    [entryIds, now],
  );
  await appendAudits(
    tx,
    entryIds.map((entityId) => ({
      occurredAt: now,
      actorAccountId,
      action: "entry_promoted",
      entityType: "entry",
      entityId,
      before: { status: "waitlisted" },
      after: { status: "registered" },
    })),
  );
  await notifications.notify(tx, { id: "NTF-REG-003", entryIds });
}
