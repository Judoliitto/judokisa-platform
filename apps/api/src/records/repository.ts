// SQL of a person's record: every entry, and every match and placement of the shown results,
// linked to them. What counts is decided in calculate.ts (BR-REC-013, BR-REC-019).
import { shownResultsCondition } from "../results/shown.ts";
import type { Database } from "../route.ts";
import { calculateRecord, type CompetitorRecord, type RecordFacts } from "./calculate.ts";

/**
 * The fields of a `ResultPlace`, from a row of `table` joined with `placeJoins`. A class of the
 * results that matches no category stands for one, under the name received (BR-RES-022).
 */
const placeFields = (table: string) => `'competitionId', c.id, 'competitionSlug', c.slug,
  'competitionName', c.name, 'date', c.starts_on::text, 'competitionStatus', c.status,
  'categoryId', COALESCE(k.id, rk.id), 'categoryCode', COALESCE(k.code, rk.name_as_received),
  'categoryNameFi', COALESCE(k.name_fi, rk.name_as_received), 'categoryNameEn', k.name_en,
  'entryType', COALESCE(k.entry_type, 'individual'), 'weightClass', ${table}.weight_class`;

const placeJoins = (table: "m" | "p") => `JOIN competitions c ON c.id = ${table}.competition_id
  LEFT JOIN categories k ON k.id = ${table}.category_id
  LEFT JOIN result_classes rk ON rk.id = ${table}.result_class_id`;

const contestantObject = (side: 1 | 2) => {
  const column = `m.contestant${String(side)}`;
  return `json_build_object('ref', ${column}_ref, 'personId', ${column}_person_id,
    'entryId', ${column}_entry_id, 'name', ${column}_name_as_received,
    'club', ${column}_club_as_received)`;
};

const scoreObject = (side: 1 | 2) => {
  const column = `m.contestant${String(side)}`;
  return `json_build_object('ippon', ${column}_ippon, 'wazaAri', ${column}_waza_ari,
    'yuko', ${column}_yuko, 'shido', COALESCE(${column}_shido, 0),
    'hansokuMake', COALESCE(${column}_hansoku_make, false))`;
};

/** A match with score data has these on both sides. */
const HAS_SCORE = [1, 2]
  .flatMap((side) => ["ippon", "waza_ari", "yuko"].map((of) => `m.contestant${String(side)}_${of}`))
  .map((column) => `${column} IS NOT NULL`)
  .join(" AND ");

/** Contestant 1 is blue and 2 white (BR-RES-012). */
const MATCHES = `SELECT json_build_object('matchId', m.id, 'status', m.status, 'isBye', m.is_bye,
    'round', m.round, 'sequence', m.sequence,
    'winner', CASE m.winner WHEN 1 THEN 'blue' WHEN 2 THEN 'white' END,
    'winReason', m.win_reason, 'techniqueType', m.technique_type,
    'score', CASE WHEN ${HAS_SCORE}
      THEN json_build_object('blue', ${scoreObject(1)}, 'white', ${scoreObject(2)}) END,
    'contestants', json_build_object('blue', ${contestantObject(1)},
                                     'white', ${contestantObject(2)}),
    'ownSide', CASE WHEN m.contestant1_person_id = $1 THEN 'blue' ELSE 'white' END,
    ${placeFields("m")}) AS fact
  FROM matches m
  ${placeJoins("m")}
 WHERE (m.contestant1_person_id = $1 OR m.contestant2_person_id = $1)
   AND COALESCE(k.id, rk.id) IS NOT NULL AND ${shownResultsCondition("m")}`;

const PLACEMENTS = `SELECT json_build_object('position', p.position, 'club', p.club_as_received,
    ${placeFields("p")}) AS fact
  FROM placements p
  ${placeJoins("p")}
 WHERE p.person_id = $1
   AND COALESCE(k.id, rk.id) IS NOT NULL AND ${shownResultsCondition("p")}`;

const ENTRIES = `SELECT json_build_object('entryStatus', e.status, 'club', cl.display_name,
    'competitionHasResults',
      EXISTS (SELECT 1 FROM matches rm
               WHERE rm.competition_id = c.id AND rm.status = 'finished' AND NOT rm.is_bye
                 AND ${shownResultsCondition("rm")})
      OR EXISTS (SELECT 1 FROM placements rp
                  WHERE rp.competition_id = c.id AND ${shownResultsCondition("rp")}),
    'competitionId', c.id, 'competitionSlug', c.slug, 'competitionName', c.name,
    'date', c.starts_on::text, 'competitionStatus', c.status, 'categoryId', k.id,
    'categoryCode', k.code, 'categoryNameFi', k.name_fi, 'categoryNameEn', k.name_en,
    'entryType', k.entry_type, 'weightClass', e.weight_class) AS fact
  FROM entry_participants ep
  JOIN entries e ON e.id = ep.entry_id
  JOIN competitions c ON c.id = e.competition_id
  JOIN categories k ON k.id = e.category_id
  LEFT JOIN clubs cl ON cl.id = ep.club_id_snapshot
 WHERE ep.person_id = $1`;

const listOf = (facts: string) =>
  `(SELECT COALESCE(json_agg(facts.fact), '[]'::json) FROM (${facts}) facts)`;

/**
 * One statement on purpose: it sees the database at one moment, so matches, placements and entries
 * are of the same results also while others are being published (BR-RES-024).
 */
const RECORD_FACTS = `SELECT ${listOf(MATCHES)} AS matches, ${listOf(PLACEMENTS)} AS placements,
  ${listOf(ENTRIES)} AS entries`;

export async function loadRecordFacts(db: Database, personId: string): Promise<RecordFacts> {
  // The database gives IDs in lower case.
  const { rows } = await db.query<RecordFacts & Record<string, unknown>>(RECORD_FACTS, [
    personId.toLowerCase(),
  ]);
  const facts = rows[0];
  if (!facts) throw new Error("The record was not read");
  return facts;
}

/**
 * The person's record, for a person the caller has already found: it doesn't say whether they
 * have a public page (competitor.ts) or who may see the private part.
 */
export async function loadCompetitorRecord(
  db: Database,
  personId: string,
): Promise<CompetitorRecord> {
  return calculateRecord(await loadRecordFacts(db, personId));
}
