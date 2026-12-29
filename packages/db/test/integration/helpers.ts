// Integration tests run against real PostgreSQL (the local stack, or CI's local-stack job), or
// against a DSQL cluster when DSQL_HOST is set (tools/dev/dsql-tests.mjs).
// Each test file gets its own throw-away database, so the developer's data is never touched. A
// DSQL cluster has only one database, so there it is a schema.
import { after, before } from "node:test";
import { join } from "node:path";
import pg from "pg";
import { systemClock } from "../../src/clock.ts";
import type { Env } from "../../src/environment.ts";
import { migrate, readMigrations } from "../../src/migrate.ts";
import { createPool, usesDsql, type Pool } from "../../src/pool.ts";
import { createTransactionRunner } from "../../src/transaction.ts";

/** True on DSQL. For the few tests that are about something only PostgreSQL has. */
export const onDsql = usesDsql(process.env);

export interface ThrowAwayDatabase {
  pool: () => Pool;
  /** The settings that connect a command to this database. */
  env: () => Record<string, string>;
}

/**
 * Ends the pool and waits until its connections have closed. `end()` alone returns before that,
 * and dropping the database would then end one by force, which fails the test file (#362).
 */
async function closed(pool: Pool): Promise<void> {
  let open = pool.totalCount;
  const all = Promise.withResolvers<undefined>();
  if (open === 0) all.resolve(undefined);
  pool.on("remove", () => {
    if (--open === 0) all.resolve(undefined);
  });
  await pool.end();
  await all.promise;
}

/**
 * A database for one test file. `ownTables` is for a file that makes tables of its own with the
 * names of ours, instead of running the repository's migrations.
 */
export function throwAwayDatabase({ ownTables = false } = {}): ThrowAwayDatabase {
  const name = `judokisa_test_${String(process.pid)}_${String(Math.floor(Math.random() * 1e6))}`;
  if (!onDsql) return throwAwayPostgres(name);
  const shared = process.env["DSQL_SCHEMA"] ?? "";
  return ownTables || shared === "" ? dsqlSchema(name, false) : dsqlSchema(shared, true);
}

/** On DSQL a change to any table can refuse one that runs at the same time, so try again. */
async function ddl(pool: Pool, sql: string): Promise<void> {
  await createTransactionRunner(pool, { timeLimitMs: 60_000 }).write("test.ddl", (tx) =>
    tx.query(sql),
  );
}

async function tablesOf(pool: Pool, schema: string): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = $1",
    [schema],
  );
  return rows.map(({ name }) => name);
}

export async function dropSchema(pool: Pool, schema: string): Promise<void> {
  for (const table of await tablesOf(pool, schema)) {
    await ddl(pool, `DROP TABLE IF EXISTS ${schema}."${table}" CASCADE`);
  }
  await ddl(pool, `DROP SCHEMA IF EXISTS ${schema}`);
}

const migrations = join(import.meta.dirname, "../../migrations");

/** Makes the schema that test files use one after another, or brings it up to date. */
export async function prepareSharedSchema(env: Env, schema: string): Promise<void> {
  const admin = createPool({ ...env, DSQL_SCHEMA: "" }, 1);
  const pool = createPool({ ...env, DSQL_SCHEMA: schema }, 1);
  const migrated = async () => {
    await ddl(admin, `CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await migrate(createTransactionRunner(pool), systemClock, migrations);
  };
  try {
    await migrated().catch(async () => {
      // Half made, or from another branch.
      await dropSchema(admin, schema);
      await migrated();
    });
  } finally {
    await pool.end();
    await admin.end();
  }
}

/**
 * Making our tables takes about 12 seconds on DSQL and can't be done side by side, so the files
 * share them: each starts by emptying them. The copies that `snapshotTables` makes stay too.
 */
async function emptyTables(pool: Pool, schema: string): Promise<void> {
  const ours = new Set(["schema_migrations"]);
  for (const { sql } of await readMigrations(migrations)) {
    const table = /CREATE TABLE (?:IF NOT EXISTS )?(\w+)/i.exec(sql)?.[1];
    if (table !== undefined) ours.add(table);
  }
  const tables = await tablesOf(pool, schema);
  for (const table of tables) {
    if (!ours.has(table) && !table.startsWith("seeded_")) await ddl(pool, `DROP TABLE "${table}"`);
  }
  await Promise.all(
    tables
      .filter((table) => table !== "schema_migrations")
      .filter((table) => ours.has(table) || table.startsWith("seeded_"))
      .map((table) => pool.query(`DELETE FROM "${table}"`)),
  );
}

function dsqlSchema(name: string, shared: boolean): ThrowAwayDatabase {
  // HOME and AWS_* let a command that a test starts sign its own tokens.
  const kept = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && /^(HOME$|AWS_|DSQL_(HOST|USER)$)/.test(entry[0]),
  );
  const env = { ...Object.fromEntries(kept), DSQL_SCHEMA: name };
  let pool: Pool | undefined;

  before(async () => {
    pool = createPool(env, Number(process.env["JUDOKISA_TEST_POOL"] ?? 10));
    if (shared) {
      await emptyTables(pool, name).catch(async (error: unknown) => {
        // DSQL deletes at most 3,000 rows at a time. A table with more is quicker to make again.
        if ((error as { code?: unknown }).code !== "54000") throw error;
        const admin = createPool({ ...env, DSQL_SCHEMA: "" }, 1);
        await dropSchema(admin, name);
        await admin.end();
        await prepareSharedSchema(env, name);
      });
    } else {
      const admin = createPool({ ...env, DSQL_SCHEMA: "" }, 1);
      await ddl(admin, `CREATE SCHEMA ${name}`);
      await admin.end();
    }
  });
  after(async () => {
    if (!pool) return;
    if (!shared) await dropSchema(pool, name);
    await closed(pool);
  });

  return {
    pool: () => {
      if (!pool) throw new Error("The database is not ready yet");
      return pool;
    },
    env: () => ({ ...env }),
  };
}

function throwAwayPostgres(name: string): ThrowAwayDatabase {
  const adminUrl = process.env["DATABASE_URL"];
  if (adminUrl === undefined || adminUrl === "") {
    throw new Error("DATABASE_URL is not set: run `pnpm bootstrap` first");
  }
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  let pool: Pool | undefined;

  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };

  before(async () => {
    await admin(`CREATE DATABASE ${name}`);
    // READ COMMITTED by default, unlike the local stack, to prove the retry wrapper sets
    // REPEATABLE READ itself (BR-DEV-008).
    pool = new pg.Pool({
      connectionString: url.toString(),
      pipeline: true,
      options: "-c default_transaction_isolation=read\\ committed",
    });
  });
  after(async () => {
    if (pool) await closed(pool);
    await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  });

  return {
    pool: () => {
      if (!pool) throw new Error("The database is not ready yet");
      return pool;
    },
    env: () => ({ DATABASE_URL: url.toString() }),
  };
}

/**
 * Removes the competitors the seed generates (sample-data.md §2.7), for tests that list the
 * hand-written sample entries exactly. The cached entry counts stay as seeded.
 */
export async function removeGeneratedEntries(pool: Pool): Promise<void> {
  // The ID ranges of src/seed-entries.ts.
  for (const [table, from] of [
    ["entry_participants", 300_000],
    ["entries", 200_000],
    ["persons", 100_000],
  ] as const) {
    const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
    await pool.query(`DELETE FROM ${table} WHERE id > $1 AND id < $2`, [
      id(from),
      id(from + 100_000),
    ]);
  }
}
