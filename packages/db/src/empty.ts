// Deletes the rows of staging and keeps the tables (infra/functions/database.ts `reset`). Staging has
// only sample data, which is loaded again after this. It refuses to run anywhere else.
import { environmentFrom, type Env } from "./environment.ts";
import type { TransactionRunner } from "./transaction.ts";

/**
 * The migration list, because the tables stay as they are, and the keys of the API's testers. All
 * other tables are emptied, so that a new one is never forgotten.
 */
export const keptTables: readonly string[] = [
  "app_clients",
  "app_credentials",
  "schema_migrations",
];

/** Rows in a transaction: far under DSQL's 3,000 changed rows and 10 MiB (ADR-0003). */
const batchSize = 500;

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** Returns how many tables there were to empty, and how many rows were deleted. */
export async function emptyTables(
  runner: TransactionRunner,
  env: Env,
): Promise<{ tables: number; rows: number }> {
  const environment = environmentFrom(env);
  if (environment !== "staging") {
    throw new Error(`Only staging can be emptied, not ${environment}`);
  }
  const { rows: columns } = await runner.write("db.empty_list", (tx) =>
    tx.query<{ name: string; column: string | null }>(
      `SELECT t.table_name AS name, k.column_name AS column
         FROM information_schema.tables t
         LEFT JOIN information_schema.table_constraints c
           ON c.table_schema = t.table_schema AND c.table_name = t.table_name
          AND c.constraint_type = 'PRIMARY KEY'
         LEFT JOIN information_schema.key_column_usage k
           ON k.table_schema = c.table_schema AND k.table_name = c.table_name
          AND k.constraint_name = c.constraint_name
        WHERE t.table_schema = current_schema() AND t.table_type = 'BASE TABLE'
        ORDER BY t.table_name, k.ordinal_position`,
    ),
  );
  const tables = Map.groupBy(columns, ({ name }) => name);
  // Everything is checked before the first row is deleted.
  for (const name of keptTables) {
    if (!tables.has(name)) throw new Error(`The table ${name}, which must be kept, is missing`);
    tables.delete(name);
  }
  const statements = [...tables].map(([name, keys]) => {
    const key = keys.map(({ column }) => {
      if (column === null) throw new Error(`The table ${name} has no primary key`);
      return quoted(column);
    });
    const list = key.join(", ");
    return `DELETE FROM ${quoted(name)} WHERE (${list}) IN (SELECT ${list} FROM ${quoted(name)} LIMIT ${String(batchSize)})`;
  });

  let rows = 0;
  for (const statement of statements) {
    for (;;) {
      const { rowCount } = await runner.write("db.empty", (tx) => tx.query(statement));
      if (!rowCount) break;
      rows += rowCount;
    }
  }
  return { tables: tables.size, rows };
}
