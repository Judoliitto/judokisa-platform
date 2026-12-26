// Who is a competitor and who has a public page (features/competitor-record.md §3, BR-REC-003).
// The page, the search and the links use these conditions, so that they agree.
import { shownResultsCondition } from "../results/shown.ts";
import type { Database } from "../route.ts";

/** Competitions whose entries and results are shown. A cancelled one is not among them. */
const SHOWN = "('published', 'completed')";

/**
 * A condition that is true when the person in the persons table under `person` is a competitor:
 * they have a registered individual entry, or a placement or counted match (BR-REC-013) of an
 * individual category, in a published or completed competition. `person` is an alias written in
 * the source code, never request data.
 */
export function competitorCondition(person: string): string {
  const match = (side: 1 | 2) => `EXISTS (
    SELECT 1 FROM matches rm
      JOIN competitions rc ON rc.id = rm.competition_id
      JOIN categories rk ON rk.id = rm.category_id
     WHERE rm.contestant${String(side)}_person_id = ${person}.id
       AND rm.status = 'finished' AND NOT rm.is_bye
       AND (rm.contestant1_person_id IS NOT NULL OR rm.contestant1_entry_id IS NOT NULL
            OR rm.contestant1_name_as_received IS NOT NULL)
       AND (rm.contestant2_person_id IS NOT NULL OR rm.contestant2_entry_id IS NOT NULL
            OR rm.contestant2_name_as_received IS NOT NULL)
       AND ${shownResultsCondition("rm")}
       AND rc.status IN ${SHOWN} AND rk.entry_type = 'individual')`;
  return `(EXISTS (
    SELECT 1 FROM entry_participants rep
      JOIN entries re ON re.id = rep.entry_id
      JOIN competitions rc ON rc.id = re.competition_id
      JOIN categories rk ON rk.id = re.category_id
     WHERE rep.person_id = ${person}.id AND re.status = 'registered'
       AND rc.status IN ${SHOWN} AND rk.entry_type = 'individual')
  OR EXISTS (
    SELECT 1 FROM placements rp
      JOIN competitions rc ON rc.id = rp.competition_id
      JOIN categories rk ON rk.id = rp.category_id
     WHERE rp.person_id = ${person}.id AND ${shownResultsCondition("rp")}
       AND rc.status IN ${SHOWN} AND rk.entry_type = 'individual')
  OR ${match(1)}
  OR ${match(2)})`;
}

/** A condition that is true when the person has a public page: competitor, visible, not erased. */
export function publicPageCondition(person: string): string {
  return `(COALESCE(${person}.public_page_visible, true) AND ${person}.erased_at IS NULL
  AND ${competitorCondition(person)})`;
}

/** Of these persons, the ones who have a public page, for linking their names. */
export async function loadPublicPageIds(
  db: Database,
  personIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (personIds.length === 0) return new Set();
  const { rows } = await db.query<{ id: string }>(
    `SELECT p.id FROM persons p WHERE p.id = ANY($1::uuid[]) AND ${publicPageCondition("p")}`,
    [personIds],
  );
  return new Set(rows.map((row) => row.id));
}
