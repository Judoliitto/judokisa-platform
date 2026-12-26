// SQL of the public results (features/results-interface.md BR-RES-001 to BR-RES-007).
import type {
  MatchPlace,
  ResultMatch,
  ResultPlacement,
  ResultsStatus,
  StructureKind,
} from "@judokisa/results";
import type { Database } from "../route.ts";
import type { MedalFact } from "./club-medals.ts";
import { MATCH_SCORE, MATCH_WINNER } from "./match-sql.ts";

export interface CategoryFact {
  readonly code: string;
  readonly nameFi: string;
  readonly nameEn: string | null;
  readonly maxAge: number | null;
}

/** Someone in a class. The IDs and the source's `ref` never reach an answer (BR-RES-004). */
export interface CompetitorFact {
  readonly ref: string;
  /** As received. */
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly club: string | null;
  /** Of who is linked: their ID, and their name now. */
  readonly personId: string | null;
  readonly enteredFirstName: string | null;
  readonly enteredLastName: string | null;
}

interface ClassFact {
  /** `classKey` in addresses. */
  readonly key: string;
  readonly name: string;
  readonly status: ResultsStatus;
  readonly weightClass: string | null;
  /** Null when the class matches none (BR-RES-022). */
  readonly category: CategoryFact | null;
}

export interface ListedClassFact extends ClassFact {
  readonly id: string;
  readonly competitorCount: number;
}

export interface CompetitionResultsFacts {
  readonly publishedAt: Date;
  /** In the order of the competition's categories; those that match none are last. */
  readonly classes: readonly ListedClassFact[];
  /**
   * Everyone in any class, the placed ones first, by position. Someone with two places in a class is
   * here twice.
   */
  readonly competitors: readonly (CompetitorFact & {
    readonly classId: string;
    readonly position: number | null;
  })[];
}

type MatchFact = Omit<ResultMatch, "key" | "place"> & {
  readonly place: { [Field in keyof MatchPlace]: MatchPlace[Field] | null };
};

export interface ClassResultsFacts extends ClassFact {
  readonly structure: StructureKind;
  readonly updatedAt: Date;
  /** The placed ones first, by position. */
  readonly competitors: readonly (CompetitorFact & { readonly withdrawn: boolean })[];
  /** By position. */
  readonly placements: readonly ResultPlacement[];
  /** By number. */
  readonly matches: readonly MatchFact[];
}

/**
 * BR-RES-001: the set that the competition `$1` shows, as `shown`. No row when it shows none, or is
 * not published or completed.
 */
const SHOWN = `competitions c
  JOIN competition_results shown ON shown.competition_id = c.id
 WHERE c.id = $1 AND c.status IN ('published', 'completed')`;

const listOf = (facts: string) =>
  `(SELECT COALESCE(json_agg(facts.fact), '[]'::json) FROM (${facts}) facts)`;

/** Of a class `k` joined with its category `g`. */
const CLASS_FIELDS = `'key', k.slug, 'name', k.name_as_received, 'status', k.status,
  'weightClass', k.weight_class,
  'category', CASE WHEN g.id IS NOT NULL THEN json_build_object('code', g.code,
    'nameFi', g.name_fi, 'nameEn', g.name_en, 'maxAge', g.max_age) END`;

/** Of a competitor `rc` joined with the person `pe`. */
const COMPETITOR_FIELDS = `'ref', rc.ref, 'firstName', rc.first_name_as_received,
  'lastName', rc.last_name_as_received, 'club', rc.club_as_received, 'personId', rc.person_id,
  'enteredFirstName', pe.first_name, 'enteredLastName', pe.last_name`;

/**
 * One statement for each answer on purpose: it sees the database at one moment, so everything in
 * the answer is of the same results also while others are being published (BR-RES-024).
 */
const COMPETITION_RESULTS = `SELECT shown.published_at AS "publishedAt",
  ${listOf(`SELECT json_build_object('id', k.id, 'competitorCount', k.competitor_count,
                                     ${CLASS_FIELDS}) AS fact
              FROM result_classes k
              LEFT JOIN categories g ON g.id = k.category_id
              LEFT JOIN category_weight_classes w ON w.category_id = k.category_id
                                                 AND w.label = k.weight_class
             WHERE k.result_set_id = shown.current_result_set_id
             ORDER BY g.position NULLS LAST, g.id, w.position NULLS LAST, k.position`)} AS classes,
  ${listOf(`SELECT json_build_object('classId', rc.result_class_id, 'position', p.position,
                                     ${COMPETITOR_FIELDS}) AS fact
              FROM result_competitors rc
              LEFT JOIN persons pe ON pe.id = rc.person_id
              LEFT JOIN placements p ON p.result_set_id = rc.result_set_id
                                    AND p.result_class_id = rc.result_class_id
                                    AND p.competitor_ref = rc.ref
             WHERE rc.result_set_id = shown.current_result_set_id
             ORDER BY p.position NULLS LAST, p.id, rc.id`)} AS competitors
  FROM ${SHOWN}`;

/** Null when no results are public (BR-RES-001). */
export async function loadCompetitionResults(
  db: Database,
  competitionId: string,
): Promise<CompetitionResultsFacts | null> {
  const { rows } = await db.query<CompetitionResultsFacts & Record<string, unknown>>(
    COMPETITION_RESULTS,
    [competitionId],
  );
  return rows[0] ?? null;
}

const MEDALS = `SELECT
  ${listOf(`SELECT json_build_object('position', p.position, 'club', rc.club_as_received,
                                     'entryClub', cl.display_name) AS fact
              FROM placements p
              JOIN result_competitors rc ON rc.result_class_id = p.result_class_id
                                        AND rc.ref = p.competitor_ref
              LEFT JOIN entry_participants ep ON ep.entry_id = rc.entry_id
                                             AND ep.person_id = rc.person_id
              LEFT JOIN clubs cl ON cl.id = ep.club_id_snapshot
             WHERE p.result_set_id = shown.current_result_set_id AND p.position <= 3`)} AS medals
  FROM ${SHOWN}`;

/** Null when no results are public (BR-RES-001). */
export async function loadMedals(
  db: Database,
  competitionId: string,
): Promise<readonly MedalFact[] | null> {
  const { rows } = await db.query<{ medals: MedalFact[] }>(MEDALS, [competitionId]);
  return rows[0]?.medals ?? null;
}

const CLASS_RESULTS = `SELECT found.class, found."updatedAt",
  ${listOf(`SELECT json_build_object('withdrawn', rc.withdrawn, ${COMPETITOR_FIELDS}) AS fact
              FROM result_competitors rc
              LEFT JOIN persons pe ON pe.id = rc.person_id
              LEFT JOIN placements p ON p.result_class_id = rc.result_class_id
                                    AND p.result_set_id = rc.result_set_id
                                    AND p.competitor_ref = rc.ref
             WHERE rc.result_class_id = found.id
             ORDER BY p.position NULLS LAST, p.id, rc.id`)} AS competitors,
  ${listOf(`SELECT json_build_object('position', p.position, 'ref', p.competitor_ref) AS fact
              FROM placements p
             WHERE p.result_set_id = found.result_set_id AND p.result_class_id = found.id
             ORDER BY p.position, p.id`)} AS placements,
  ${listOf(`SELECT json_build_object('number', m.sequence, 'status', m.status,
                     'blue', m.contestant1_ref, 'white', m.contestant2_ref, 'isBye', m.is_bye,
                     'winner', ${MATCH_WINNER}, 'winReason', m.win_reason,
                     'techniqueType', m.technique_type, 'goldenScore', m.golden_score,
                     'durationSeconds', m.duration_s, 'score', ${MATCH_SCORE},
                     'place', json_build_object('phase', m.phase, 'pool', m.pool,
                                                'round', m.round, 'slot', m.slot)) AS fact
              FROM matches m
             WHERE m.result_class_id = found.id
             ORDER BY m.sequence, m.id`)} AS matches
  FROM (SELECT k.id, k.result_set_id, k.updated_at AS "updatedAt",
               json_build_object('structure', k.structure, ${CLASS_FIELDS}) AS class
          FROM result_classes k
          LEFT JOIN categories g ON g.id = k.category_id
         WHERE k.slug = $2
           AND k.result_set_id = (SELECT shown.current_result_set_id FROM ${SHOWN})) found`;

type ClassLists = Pick<ClassResultsFacts, "updatedAt" | "competitors" | "placements" | "matches">;

/** Null when there is no such class, or no results are public (BR-RES-001). */
export async function loadClassResults(
  db: Database,
  competitionId: string,
  classKey: string,
): Promise<ClassResultsFacts | null> {
  const { rows } = await db.query<
    ClassLists & { class: Omit<ClassResultsFacts, keyof ClassLists> } & Record<string, unknown>
  >(CLASS_RESULTS, [competitionId, classKey]);
  const row = rows[0];
  if (!row) return null;
  const { updatedAt, competitors, placements, matches } = row;
  return { ...row.class, updatedAt, competitors, placements, matches };
}
