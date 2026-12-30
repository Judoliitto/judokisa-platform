// `pnpm db:reset`: drops every table in the local database, then the CLI migrates and seeds
// again (developer-experience.md §5.1). The documented fix for schema drift between branches.
// Local only: it refuses to run anywhere else, whatever DATABASE_URL points at.
import { environmentFrom, type Env } from "./environment.ts";
import { usesDsql } from "./pool.ts";
import type { TransactionRunner } from "./transaction.ts";

export async function dropAllTables(runner: TransactionRunner, env: Env): Promise<number> {
  const environment = environmentFrom(env);
  if (environment !== "local") {
    throw new Error(`db:reset only runs locally (JUDOKISA_ENV=local), not in ${environment}`);
  }
  // A cluster in AWS is never local, whatever JUDOKISA_ENV says.
  if (usesDsql(env)) throw new Error("db:reset only runs on a local PostgreSQL, not on DSQL");
  const result = await runner.write("db.reset_list", (tx) =>
    tx.query<{ name: string }>(
      "SELECT table_name AS name FROM information_schema.tables " +
        "WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'",
    ),
  );
  // One DDL statement per transaction, as everywhere else (ADR-0003).
  for (const { name } of result.rows) {
    await runner.write("db.reset_drop", (tx) =>
      tx.query(`DROP TABLE IF EXISTS "${name.replaceAll('"', '""')}" CASCADE`),
    );
  }
  return result.rows.length;
}
