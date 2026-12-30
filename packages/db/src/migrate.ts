// The migration runner (operations.md §5.2, ADR-0003).
//
// - A migration step is one file in packages/db/migrations named like 0001-create-x.sql with
//   exactly one DDL statement. Steps run in file-name order.
// - Each step runs in its own transaction, and is recorded in `schema_migrations` in a second
//   transaction: Aurora DSQL allows one DDL statement per transaction and no data change with
//   it. Both go through the retry wrapper.
// - Every file is linted against the SQL subset before anything runs.
// - A step that was applied and then edited, or that is applied here but missing from the
//   folder (another branch's migration), stops the run. Locally the fix is
//   `pnpm db:reset` (developer-experience.md "Schema drift between branches").
//
// Limit: if the process dies between a step and its record, the next run fails on the
// already-existing object; `pnpm db:reset` locally. On AWS see infra/README.md "When something is
// wrong".
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Clock } from "./clock.ts";
import { lintMigrationFiles, migrationFilePattern } from "./sql-lint.ts";
import type { TransactionRunner } from "./transaction.ts";

export interface MigrationFile {
  /** The file name, also the step's ID in `schema_migrations`. */
  id: string;
  sql: string;
  checksum: string;
}

export interface MigrateResult {
  applied: string[];
  alreadyApplied: number;
}

export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationError";
  }
}

/** Reads and lints the migration files in a folder; other files (README.md) are ignored. */
export async function readMigrations(folder: string): Promise<MigrationFile[]> {
  const names = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
  const files = await Promise.all(
    names.map(async (name) => ({ name, sql: await readFile(join(folder, name), "utf8") })),
  );
  const issues = lintMigrationFiles(files);
  if (issues.length > 0) {
    const list = issues.map((i) => `  ${i.file}:${String(i.line)} ${i.rule}: ${i.message}`);
    throw new MigrationError(`Migrations break the SQL subset:\n${list.join("\n")}`);
  }
  return files
    .filter(({ name }) => migrationFilePattern.test(name))
    .map(({ name, sql }) => ({
      id: name,
      sql,
      checksum: createHash("sha256").update(sql).digest("hex"),
    }));
}

const createTable =
  "CREATE TABLE IF NOT EXISTS schema_migrations (" +
  "id text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL)";

export async function migrate(
  runner: TransactionRunner,
  clock: Clock,
  folder: string,
  /** Called before each new migration with its file name, to tell which one failed. */
  onStep?: (id: string) => void,
): Promise<MigrateResult> {
  const files = await readMigrations(folder);
  await runner.write("db.migrations_table", (tx) => tx.query(createTable));

  const appliedRows = await runner.write("db.migrations_read", (tx) =>
    tx.query<{ id: string; checksum: string }>("SELECT id, checksum FROM schema_migrations"),
  );
  const applied = new Map(appliedRows.rows.map((row) => [row.id, row.checksum]));
  const known = new Set(files.map((file) => file.id));

  for (const [id] of applied) {
    if (!known.has(id)) {
      throw new MigrationError(
        `The database has migration ${id}, which is not in this branch. ` +
          "Locally, run `pnpm db:reset`. If it was on main, bring it back.",
      );
    }
  }
  for (const file of files) {
    const checksum = applied.get(file.id);
    if (checksum !== undefined && checksum !== file.checksum) {
      throw new MigrationError(
        `Migration ${file.id} was changed after it was applied. ` +
          "Locally, run `pnpm db:reset`. If it is on main, restore it and add a new migration.",
      );
    }
  }

  const done: string[] = [];
  for (const file of files) {
    if (applied.has(file.id)) continue;
    onStep?.(file.id);
    await runner.write("db.migrate", (tx) => tx.query(file.sql));
    await runner.write("db.migrate_record", (tx) =>
      tx.query(
        "INSERT INTO schema_migrations (id, checksum, applied_at) VALUES ($1, $2, $3) " +
          "ON CONFLICT (id) DO NOTHING",
        [file.id, file.checksum, clock.now()],
      ),
    );
    done.push(file.id);
  }
  return { applied: done, alreadyApplied: applied.size };
}
