// Puts tables back as they were after the seed, between tests that change them.
import { createTransactionRunner, type Pool } from "@judokisa/db";
import type { Database } from "../src/route.ts";

export async function snapshotTables(db: Pool, tables: readonly string[]) {
  // Aurora DSQL has no CREATE TABLE … AS. There the copy can be left from another test file.
  // Through the wrapper, as DSQL can refuse either when another test file changes its tables.
  const transactions = createTransactionRunner(db);
  for (const table of tables) {
    await transactions.write("test.snapshot", (tx) =>
      tx.query(`CREATE TABLE IF NOT EXISTS seeded_${table} (LIKE ${table})`),
    );
    await transactions.write("test.snapshot", (tx) =>
      tx.query(`INSERT INTO seeded_${table} SELECT * FROM ${table}`),
    );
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
