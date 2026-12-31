// Promotion from the waiting list: automatic (features/registration.md BR-REG-015), and what it
// shares with promoting by hand (promote-entry.ts).
import type { Tx } from "@judokisa/db";
import { appendAudits } from "../audit.ts";
import type { Services } from "../route.ts";
import { changeCounts } from "./counts.ts";
import { changesOpen } from "./entry-rules.ts";

interface Promotion {
  readonly competitionId: string;
  /** Whose change freed the place or made promotion automatic. */
  readonly actorAccountId: string;
  readonly now: Date;
}

export interface Capacity {
  /** Null is no limit. */
  max: number | null;
  registered: number;
}

/** Free places. Zero or less is full: a lowered capacity can be below the registered count. */
export const places = ({ max, registered }: Capacity) =>
  max === null ? Infinity : max - registered;

/** Whether a changed `max_entries` may give room to someone. */
export function capacityRaised(before: number | null, after: number | null): boolean {
  return before !== null && (after === null || after > before);
}

/** The competition's capacity, and whether its waiting list is promoted automatically now. */
export async function loadWaitlist(
  tx: Tx,
  competitionId: string,
  now: Date,
): Promise<(Capacity & { readonly automatic: boolean }) | undefined> {
  const { rows } = await tx.query<{
    max: number | null;
    registered: number;
    promotes: boolean;
    changesCloseAt: Date | null;
  }>(
    `SELECT max_entries AS max, registered_count AS registered,
            status = 'published' AND waitlist_promotion = 'automatic' AS promotes,
            COALESCE(changes_allowed_until, registration_closes_at) AS "changesCloseAt"
       FROM competitions WHERE id = $1`,
    [competitionId],
  );
  const [row] = rows;
  if (!row) return undefined;
  const { max, registered, promotes } = row;
  return { max, registered, automatic: promotes && changesOpen(row, now) };
}

/**
 * Registers the earliest waitlisted entries that have a free place in the competition and in
 * their category. Call it in the transaction that frees a place or makes promotion automatic,
 * after its other writes: otherwise a new entry could take the place first. Does nothing in
 * manual mode, after the changes deadline, or when the competition is not published.
 */
export async function promoteWaitlisted(
  tx: Tx,
  notifications: Services["notifications"],
  { competitionId, actorAccountId, now }: Promotion,
): Promise<void> {
  const competition = await loadWaitlist(tx, competitionId, now);
  if (!competition?.automatic) return;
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
  if (promoted.length)
    await registerWaitlisted(tx, notifications, promoted, { competitionId, actorAccountId, now });
}

/**
 * Registers these waitlisted entries, at least one, and tells the registrant side. The caller has
 * checked in the same transaction that there is room. The counts are written, so of two
 * simultaneous promotions one conflicts, is retried and checks again (BR-REG-014).
 */
export async function registerWaitlisted(
  tx: Tx,
  notifications: Services["notifications"],
  promoted: readonly { readonly id: string; readonly categoryId: string }[],
  { competitionId, actorAccountId, now, via }: Promotion & { readonly via?: "staff" },
): Promise<void> {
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
      ...(via === undefined ? {} : { via }),
      action: "entry_promoted",
      entityType: "entry",
      entityId,
      before: { status: "waitlisted" },
      after: { status: "registered" },
    })),
  );
  await notifications.notify(tx, { id: "entriesPromoted", entryIds });
}
