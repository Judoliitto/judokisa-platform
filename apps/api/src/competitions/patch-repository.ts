import { uuidv7Generator, type Tx } from "@judokisa/db";
import type { ManagedCompetition } from "./management.ts";

// BR-CMP-013. Share a write with concurrent changes to the earlier competition's
// date. Otherwise two individually valid snapshots could commit an invalid link.
export async function editionsInOrder(tx: Tx, next: ManagedCompetition) {
  if (next.previousEditionId !== null) {
    if (next.previousEditionId === next.id) return false;
    const previous = await tx.query(
      "UPDATE competitions SET starts_on = starts_on WHERE id = $1 AND starts_on < $2",
      [next.previousEditionId, next.startsOn],
    );
    if (!previous.rowCount) return false;
  }
  const later = await tx.query(
    "SELECT id FROM competitions WHERE previous_edition_id = $1 AND starts_on <= $2 LIMIT 1",
    [next.id, next.startsOn],
  );
  return later.rows.length === 0;
}

// A concurrent rename or creation can claim a free slug after our snapshot.
// Retry the whole edit to recompute the draft suffix or reject the explicit slug.
class SlugConflict extends Error {
  readonly code = "40001";
}

export async function saveSettings(tx: Tx, current: ManagedCompetition, next: ManagedCompetition) {
  // Update only changed columns. In particular, do not round-trip an untouched
  // timestamp through Date (millisecond precision) or normalize a stored text.
  const columns = (row: ManagedCompetition) => ({
    name: row.name,
    slug: row.slug,
    level: row.level,
    area: row.area,
    starts_on: row.startsOn,
    ends_on: row.endsOn,
    registration_opens_at: row.registrationOpensAt,
    registration_closes_at: row.registrationClosesAt,
    changes_allowed_until: row.changesAllowedUntil,
    max_entries: row.maxEntries,
    waitlist_promotion: row.waitlistPromotion,
    weigh_in_fi: row.weighIn?.fi ?? null,
    weigh_in_en: row.weighIn?.en ?? null,
    entry_fee_fi: row.entryFee?.fi ?? null,
    entry_fee_en: row.entryFee?.en ?? null,
    payment_instructions_fi: row.paymentInstructions?.fi ?? null,
    payment_instructions_en: row.paymentInstructions?.en ?? null,
    referee_reply_days: row.refereeReplyDays,
    open_call: row.openCall,
    previous_edition_id: row.previousEditionId,
  });
  const before = columns(current);
  const after = columns(next);
  const changed = (Object.keys(after) as (keyof typeof after)[]).filter(
    (key) => before[key] !== after[key],
  );
  if (!changed.length) return;
  const assignments = changed.map((key, index) => key + " = $" + String(index + 2));
  try {
    await tx.query(`UPDATE competitions SET ${assignments.join(", ")} WHERE id = $1`, [
      next.id,
      ...changed.map((key) => after[key]),
    ]);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      error.constraint === "competitions_slug_key"
    )
      throw new SlugConflict();
    throw error;
  }
}

export async function saveLogistics(
  tx: Tx,
  next: ManagedCompetition,
  replaceNeeds: boolean,
  now: Date,
) {
  await tx.query(
    `UPDATE competitions SET venue_name = $2, street_address = $3, city = $4,
      tatami_count = $5, match_duration_minutes = $6, referee_target = $7 WHERE id = $1`,
    [
      next.id,
      next.venueName,
      next.streetAddress,
      next.city,
      next.tatamiCount,
      next.matchDurationMinutes,
      next.refereeTarget,
    ],
  );
  if (!replaceNeeds) return;
  await tx.query("DELETE FROM competition_referee_needs WHERE competition_id = $1", [next.id]);
  if (!next.refereeNeed.length) return;
  const nextId = uuidv7Generator({ now: () => now });
  const values: unknown[] = [next.id, now];
  const tuples = next.refereeNeed.map(({ minLicenseLevel, minCount }) => {
    const n = values.push(nextId(), minLicenseLevel, minCount);
    return `($${String(n - 2)}, $1, $${String(n - 1)}, $${String(n)}, $2, $2)`;
  });
  await tx.query(
    `INSERT INTO competition_referee_needs
       (id, competition_id, min_license_level, min_count, created_at, updated_at)
       VALUES ${tuples.join(", ")}`,
    values,
  );
}
