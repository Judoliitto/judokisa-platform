// The results of a competition in the database, for browser tests that publish results and put
// back what was there (README.md).
import { derivedUrls, localEnv } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";

/** The tables of a competition's results, in the order their rows can be deleted. */
const OF_SETS = ["result_competitors", "result_classes"];
const OF_COMPETITION = [
  "results_uploads",
  "result_files",
  "competition_results",
  "matches",
  "placements",
  "result_sets",
];
const inSets = "result_set_id IN (SELECT id FROM result_sets WHERE competition_id = $1)";

export function resultsDatabase() {
  const db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);

  /** The running API writes too: a conflicting statement runs again. */
  async function query(text, values) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await db.query(text, values);
      } catch (error) {
        if (error.code !== "40001" || attempt === 5) throw error;
      }
    }
  }

  async function insert(table, row) {
    const columns = Object.keys(row);
    const places = columns.map((_, index) => `$${String(index + 1)}`);
    await query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${places.join(", ")})`,
      Object.values(row),
    );
  }

  async function readResults(competitionId) {
    const saved = [];
    for (const table of [...OF_SETS, ...OF_COMPETITION]) {
      const where = OF_SETS.includes(table) ? inSets : "competition_id = $1";
      const { rows } = await query(`SELECT * FROM ${table} WHERE ${where}`, [competitionId]);
      saved.push([table, rows]);
    }
    return saved;
  }

  async function removeResults(competitionId) {
    for (const table of OF_SETS) {
      await query(`DELETE FROM ${table} WHERE ${inSets}`, [competitionId]);
    }
    for (const table of OF_COMPETITION) {
      await query(`DELETE FROM ${table} WHERE competition_id = $1`, [competitionId]);
    }
  }

  async function restoreResults(competitionId, saved) {
    await removeResults(competitionId);
    for (const [table, rows] of saved) for (const row of rows) await insert(table, row);
  }

  return { query, insert, readResults, removeResults, restoreResults, end: () => db.end() };
}
