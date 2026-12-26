// SQL of the results import. Readers find the shown results with shown.ts.
import type { Tx } from "@judokisa/db";
import type { ResultMatch, ResultsSide } from "@judokisa/results";
import { insertRows } from "../competitions/creation-repository.ts";
import type {
  CategoryFacts,
  CompetitionFacts,
  EntryFacts,
  ImportPlan,
  ShownResults,
} from "./plan.ts";

/**
 * Rows of one INSERT, and from one table in one DELETE: a transaction stays far under the 3,000
 * changed rows that ADR-0003 allows, and its parameters under PostgreSQL's 65,535.
 */
const BATCH_ROWS = 500;

type Row = Readonly<Record<string, unknown>>;
export interface RowBatch {
  readonly table: "result_classes" | "result_competitors" | "matches" | "placements";
  readonly rows: readonly Row[];
}

export async function loadShownResults(
  db: Tx,
  competitionId: string,
): Promise<ShownResults | null> {
  const { rows } = await db.query<ShownResults & Record<string, unknown>>(
    `SELECT s.current_result_set_id AS "resultSetId", u.content_hash AS "contentHash",
            ARRAY(SELECT k.name_as_received FROM result_classes k
                   WHERE k.result_set_id = s.current_result_set_id
                   ORDER BY k.position) AS "classNames"
       FROM competition_results s
       LEFT JOIN results_uploads u ON u.competition_id = s.competition_id
                                  AND u.result_set_id = s.current_result_set_id
      WHERE s.competition_id = $1`,
    [competitionId],
  );
  return rows[0] ?? null;
}

export async function isShownSet(tx: Tx, resultSetId: string): Promise<boolean> {
  const { rows } = await tx.query(
    "SELECT 1 FROM competition_results WHERE current_result_set_id = $1",
    [resultSetId],
  );
  return rows.length > 0;
}

/** Null when there is no such competition. */
export async function loadCompetitionFacts(
  db: Tx,
  competitionId: string,
): Promise<CompetitionFacts | null> {
  const competition = await db.query("SELECT 1 FROM competitions WHERE id = $1", [competitionId]);
  if (competition.rows.length === 0) return null;
  // All entries of the competition, so that no received ID leaves the process (BR-RES-021).
  const entries = await db.query<EntryFacts & Record<string, unknown>>(
    `SELECT e.id AS "entryId", p.id AS "personId", p.first_name AS "firstName",
            p.last_name AS "lastName"
       FROM entries e
       JOIN categories k ON k.id = e.category_id
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons p ON p.id = ep.person_id
      WHERE e.competition_id = $1 AND k.entry_type = 'individual'`,
    [competitionId],
  );
  const categories = await db.query<CategoryFacts & Record<string, unknown>>(
    `SELECT k.id, k.code,
            ARRAY(SELECT w.label FROM category_weight_classes w
                   WHERE w.category_id = k.id ORDER BY w.position) AS "weightClasses"
       FROM categories k
      WHERE k.competition_id = $1 AND k.entry_type = 'individual'
      ORDER BY k.position, k.id`,
    [competitionId],
  );
  return {
    entries: entries.rows,
    categories: categories.rows,
    shown: await loadShownResults(db, competitionId),
  };
}

export async function insertResultSet(
  tx: Tx,
  set: { id: string; competitionId: string; source: string; now: Date },
): Promise<void> {
  await tx.query(
    `INSERT INTO result_sets (id, competition_id, source, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $4)`,
    [set.id, set.competitionId, set.source, set.now],
  );
}

/**
 * Changes the set's own row, so that this transaction conflicts with one that removes the set.
 * False when it has been removed.
 */
export async function holdResultSet(tx: Tx, id: string, now: Date): Promise<boolean> {
  const { rowCount } = await tx.query("UPDATE result_sets SET updated_at = $2 WHERE id = $1", [
    id,
    now,
  ]);
  return rowCount === 1;
}

/** Contestant 1 is blue and 2 white (BR-RES-012). */
const SIDES = [
  [1, "blue"],
  [2, "white"],
] as const satisfies readonly (readonly [number, ResultsSide])[];

/** Every row of the planned results, in batches of one transaction each. */
export function resultRows(
  plan: ImportPlan,
  set: { id: string; competitionId: string; now: Date; nextId: () => string },
): RowBatch[] {
  const times = { created_at: set.now, updated_at: set.now };
  const classes: Row[] = [];
  const competitors: Row[] = [];
  const matches: Row[] = [];
  const placements: Row[] = [];

  plan.classes.forEach(({ received, slug, categoryId, weightClass, links }, index) => {
    const classId = set.nextId();
    const people = new Map(
      received.competitors.map((one) => {
        const link = links.get(one.ref);
        return [
          one.ref,
          {
            entryId: link?.entryId ?? null,
            personId: link?.personId ?? null,
            name: [one.firstName, one.lastName].filter((part) => part !== null).join(" ") || null,
            club: one.club,
          },
        ];
      }),
    );
    const inClass = {
      competition_id: set.competitionId,
      result_set_id: set.id,
      result_class_id: classId,
      category_id: categoryId,
      weight_class: weightClass,
    };
    const contestant = (match: ResultMatch, [number, side]: (typeof SIDES)[number]) => {
      const ref = match[side];
      const person = ref === null ? undefined : people.get(ref);
      const score = match.score?.[side];
      return Object.fromEntries(
        Object.entries({
          ref,
          entry_id: person?.entryId ?? null,
          person_id: person?.personId ?? null,
          name_as_received: person?.name ?? null,
          club_as_received: person?.club ?? null,
          ippon: score?.ippon ?? null,
          waza_ari: score?.wazaAri ?? null,
          yuko: score?.yuko ?? null,
          shido: score?.shido ?? null,
          hansoku_make: score?.hansokuMake ?? null,
        }).map(([column, value]) => [`contestant${String(number)}_${column}`, value]),
      );
    };

    classes.push({
      id: classId,
      result_set_id: set.id,
      source_key: received.key,
      slug,
      position: index + 1,
      name_as_received: received.name,
      category_id: categoryId,
      weight_class: weightClass,
      status: received.status,
      competitor_count: received.competitors.length,
      structure: received.structure ?? "unknown",
      ...times,
    });
    for (const one of received.competitors) {
      competitors.push({
        id: set.nextId(),
        result_set_id: set.id,
        result_class_id: classId,
        ref: one.ref,
        first_name_as_received: one.firstName,
        last_name_as_received: one.lastName,
        club_as_received: one.club,
        entry_id: people.get(one.ref)?.entryId ?? null,
        person_id: people.get(one.ref)?.personId ?? null,
        withdrawn: one.withdrawn,
        ...times,
      });
    }
    for (const match of received.matches) {
      matches.push({
        id: set.nextId(),
        ...inClass,
        source_key: match.key,
        phase: match.place?.phase ?? null,
        pool: match.place?.pool ?? null,
        round: match.place?.round ?? null,
        slot: match.place?.slot ?? null,
        sequence: match.number,
        status: match.status,
        ...contestant(match, SIDES[0]),
        ...contestant(match, SIDES[1]),
        winner: SIDES.find(([, side]) => side === match.winner)?.[0] ?? null,
        win_reason: match.winReason,
        technique_type: match.techniqueType,
        golden_score: match.goldenScore,
        duration_s: match.durationSeconds,
        is_bye: match.isBye,
        ...times,
      });
    }
    for (const { position, ref } of received.placements) {
      const person = people.get(ref);
      placements.push({
        id: set.nextId(),
        ...inClass,
        position,
        competitor_ref: ref,
        entry_id: person?.entryId ?? null,
        person_id: person?.personId ?? null,
        name_as_received: person?.name ?? null,
        club_as_received: person?.club ?? null,
        entry_type: "individual",
        ...times,
      });
    }
  });

  const batches = (table: RowBatch["table"], rows: Row[]): RowBatch[] =>
    Array.from({ length: Math.ceil(rows.length / BATCH_ROWS) }, (_, index) => ({
      table,
      rows: rows.slice(index * BATCH_ROWS, (index + 1) * BATCH_ROWS),
    }));
  return [
    ...batches("result_classes", classes),
    ...batches("result_competitors", competitors),
    ...batches("matches", matches),
    ...batches("placements", placements),
  ];
}

export async function insertBatch(tx: Tx, { table, rows }: RowBatch): Promise<void> {
  // Every row of a table is built by the same code above, so the columns are the same in all.
  const columns = Object.keys(rows[0] ?? {});
  await insertRows(
    tx,
    `INSERT INTO ${table} (${columns.join(", ")})`,
    rows.map((row) => columns.map((column) => row[column])),
  );
}

/** Makes the set the shown one. */
export async function showResultSet(
  tx: Tx,
  show: { id: string; competitionId: string; resultSetId: string; now: Date },
): Promise<void> {
  await tx.query(
    `INSERT INTO competition_results
       (id, competition_id, current_result_set_id, published_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $4, $4)
     ON CONFLICT (competition_id) DO UPDATE
       SET current_result_set_id = EXCLUDED.current_result_set_id,
           published_at = EXCLUDED.published_at, updated_at = EXCLUDED.updated_at`,
    [show.id, show.competitionId, show.resultSetId, show.now],
  );
}

export interface PublishedUpload {
  readonly id: string;
  readonly competitionId: string;
  readonly resultSetId: string;
  readonly uploadedByAccountId: string | null;
  readonly appClientId: string | null;
  readonly contentHash: string;
  readonly storageKey: string | null;
  readonly report: Pick<ImportPlan, "counts" | "warnings">;
  readonly now: Date;
}

/**
 * The upload's row, and its ID. Content that was published before has its row already: it then
 * tells of the latest time (BR-RES-025). A kept file stays known when a local import has none.
 */
export async function recordUpload(tx: Tx, upload: PublishedUpload): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO results_uploads
       (id, competition_id, result_set_id, uploaded_by_account_id, app_client_id, content_hash,
        storage_key, status, report, received_at, processed_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'processed', $8, $9, $9, $9, $9)
     ON CONFLICT (competition_id, content_hash) DO UPDATE
       SET result_set_id = EXCLUDED.result_set_id,
           uploaded_by_account_id = EXCLUDED.uploaded_by_account_id,
           app_client_id = EXCLUDED.app_client_id,
           storage_key = COALESCE(EXCLUDED.storage_key, results_uploads.storage_key),
           report = EXCLUDED.report, received_at = EXCLUDED.received_at,
           processed_at = EXCLUDED.processed_at, updated_at = EXCLUDED.updated_at
     RETURNING id`,
    [
      upload.id,
      upload.competitionId,
      upload.resultSetId,
      upload.uploadedByAccountId,
      upload.appClientId,
      upload.contentHash,
      upload.storageKey,
      JSON.stringify(upload.report),
      upload.now,
    ],
  );
  const id = rows[0]?.id;
  if (id === undefined) throw new Error("The results upload was not saved");
  return id;
}

/** The competition's other sets: replaced, or left by an import that stopped or is too late. */
export async function otherResultSets(
  tx: Tx,
  competitionId: string,
  resultSetId: string,
): Promise<string[]> {
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM result_sets WHERE competition_id = $1 AND id <> $2",
    [competitionId, resultSetId],
  );
  return rows.map(({ id }) => id);
}

/** Deletes one batch from each table. True when nothing is left. */
async function deleteBatch(
  tx: Tx,
  tables: readonly RowBatch["table"][],
  condition: string,
  value: string,
): Promise<boolean> {
  let done = true;
  for (const table of tables) {
    const { rowCount } = await tx.query(
      `DELETE FROM ${table}
        WHERE id IN (SELECT id FROM ${table} WHERE ${condition} LIMIT ${String(BATCH_ROWS)})`,
      [value],
    );
    if ((rowCount ?? 0) >= BATCH_ROWS) done = false;
  }
  return done;
}

/** Deletes one batch of a set that isn't shown, and the set itself with the last one. */
export async function deleteSetBatch(tx: Tx, resultSetId: string): Promise<boolean> {
  const done = await deleteBatch(
    tx,
    ["matches", "placements", "result_competitors", "result_classes"],
    "result_set_id = $1",
    resultSetId,
  );
  if (done) await tx.query("DELETE FROM result_sets WHERE id = $1", [resultSetId]);
  return done;
}

/** Deletes one batch of the seeded results, which have no set. */
export const deleteSeededBatch = (tx: Tx, competitionId: string): Promise<boolean> =>
  deleteBatch(
    tx,
    ["matches", "placements"],
    "competition_id = $1 AND result_set_id IS NULL",
    competitionId,
  );
