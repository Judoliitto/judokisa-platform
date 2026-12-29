// Puts tables back as they were after the seed, between tests that change them.
import type { Database } from "../src/route.ts";

export async function snapshotTables(db: Database, tables: readonly string[]) {
  // Aurora DSQL has no CREATE TABLE … AS. There the copy can be left from another test file.
  for (const table of tables) {
    await db.query(`CREATE TABLE IF NOT EXISTS seeded_${table} (LIKE ${table})`);
    await db.query(`INSERT INTO seeded_${table} SELECT * FROM ${table}`);
  }
}

export async function restoreTables(db: Database, tables: readonly string[]) {
  for (const table of tables) {
    // A generated column can't be written.
    const { rows } = await db.query<{ columns: string }>(
      `SELECT string_agg(column_name, ', ') AS columns FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = $1 AND is_generated = 'NEVER'`,
      [table],
    );
    const columns = rows[0]?.columns ?? "";
    await db.query(`DELETE FROM ${table}`);
    await db.query(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM seeded_${table}`);
  }
}
