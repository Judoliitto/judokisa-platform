// SQL of a person's record: every entry, and every match and placement of the shown results,
// linked to them. What counts is decided in calculate.ts (BR-REC-013, BR-REC-019).
import { shownResultsCondition } from "../results/shown.ts";
import type { Database } from "../route.ts";
import {
  calculateRecord,
  type CompetitorRecord,
  type Contestant,
  type EntryFacts,
  type MatchFacts,
  type PlacementFacts,
  type RecordFacts,
  type ResultPlace,
} from "./calculate.ts";

/** The columns of a `ResultPlace`, from a row of `table` joined as `c` and `k`. */
const placeColumns = (table: string) => `c.id AS "competitionId", c.slug AS "competitionSlug",
  c.name AS "competitionName", c.starts_on::text AS date, c.status AS "competitionStatus",
  k.id AS "categoryId", k.code AS "categoryCode", k.name_fi AS "categoryNameFi",
  k.name_en AS "categoryNameEn", k.entry_type AS "entryType",
  ${table}.weight_class AS "weightClass"`;

const contestantColumns = (side: 1 | 2) => {
  const column = `m.contestant${String(side)}`;
  return `json_build_object('personId', ${column}_person_id, 'entryId', ${column}_entry_id,
    'name', ${column}_name_as_received, 'club', ${column}_club_as_received,
    'points', ${column}_points, 'ippon', ${column}_ippon, 'wazaAri', ${column}_waza_ari,
    'yuko', ${column}_yuko, 'hansokuMake', ${column}_hansoku_make)
    AS "contestant${String(side)}"`;
};

type MatchRow = Omit<MatchFacts, "own" | "opponent"> & {
  contestant1: Contestant;
  contestant2: Contestant;
};

async function loadMatches(db: Database, personId: string): Promise<MatchFacts[]> {
  const { rows } = await db.query<MatchRow>(
    `SELECT m.id AS "matchId", m.status, m.is_bye AS "isBye", m.round, m.sequence,
            m.win_code AS "winCode", ${contestantColumns(1)}, ${contestantColumns(2)},
            ${placeColumns("m")}
       FROM matches m
       JOIN competitions c ON c.id = m.competition_id
       JOIN categories k ON k.id = m.category_id
      WHERE (m.contestant1_person_id = $1 OR m.contestant2_person_id = $1)
        AND ${shownResultsCondition("m")}`,
    [personId],
  );
  return rows.map(({ contestant1, contestant2, ...match }) =>
    contestant1.personId === personId
      ? { ...match, own: contestant1, opponent: contestant2 }
      : { ...match, own: contestant2, opponent: contestant1 },
  );
}

async function loadPlacements(db: Database, personId: string): Promise<PlacementFacts[]> {
  const { rows } = await db.query<ResultPlace & { position: number; club: string | null }>(
    `SELECT p.position, p.club_as_received AS club, ${placeColumns("p")}
       FROM placements p
       JOIN competitions c ON c.id = p.competition_id
       JOIN categories k ON k.id = p.category_id
      WHERE p.person_id = $1 AND ${shownResultsCondition("p")}`,
    [personId],
  );
  return rows;
}

async function loadEntries(db: Database, personId: string): Promise<EntryFacts[]> {
  const { rows } = await db.query<
    ResultPlace & { entryStatus: string; club: string | null; competitionHasResults: boolean }
  >(
    `SELECT e.status AS "entryStatus", cl.display_name AS club,
            (EXISTS (SELECT 1 FROM matches rm
                      WHERE rm.competition_id = c.id AND rm.status = 'finished' AND NOT rm.is_bye
                        AND ${shownResultsCondition("rm")})
             OR EXISTS (SELECT 1 FROM placements rp
                         WHERE rp.competition_id = c.id AND ${shownResultsCondition("rp")}))
              AS "competitionHasResults",
            ${placeColumns("e")}
       FROM entry_participants ep
       JOIN entries e ON e.id = ep.entry_id
       JOIN competitions c ON c.id = e.competition_id
       JOIN categories k ON k.id = e.category_id
       LEFT JOIN clubs cl ON cl.id = ep.club_id_snapshot
      WHERE ep.person_id = $1`,
    [personId],
  );
  return rows;
}

export async function loadRecordFacts(db: Database, personId: string): Promise<RecordFacts> {
  // The database gives IDs in lower case.
  const id = personId.toLowerCase();
  return {
    matches: await loadMatches(db, id),
    placements: await loadPlacements(db, id),
    entries: await loadEntries(db, id),
  };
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
