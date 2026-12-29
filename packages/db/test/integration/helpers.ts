// Integration tests run against real PostgreSQL (the local stack, or CI's local-stack job), or
// against a DSQL cluster when DSQL_HOST is set (tools/dev/dsql-tests.mjs).
// Each test file gets its own throw-away database, so the developer's data is never touched. A
// DSQL cluster has only one database, so there it is a schema.
import { after, before } from "node:test";
import pg from "pg";
import type { Env } from "../../src/environment.ts";
import { createPool, usesDsql, type Pool } from "../../src/pool.ts";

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

export function throwAwayDatabase(): ThrowAwayDatabase {
  const name = `judokisa_test_${String(process.pid)}_${String(Math.floor(Math.random() * 1e6))}`;
  return onDsql ? throwAwaySchema(name) : throwAwayPostgres(name);
}

function throwAwaySchema(name: string): ThrowAwayDatabase {
  // HOME and AWS_* let a command that a test starts sign its own tokens.
  const kept = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && /^(HOME$|AWS_|DSQL_(HOST|USER)$)/.test(entry[0]),
  );
  const env: Env = { ...Object.fromEntries(kept), DSQL_SCHEMA: name };
  let pool: Pool | undefined;

  before(async () => {
    const admin = createPool({ ...env, DSQL_SCHEMA: "" }, 1);
    await admin.query(`CREATE SCHEMA ${name}`);
    await admin.end();
    pool = createPool(env);
  });
  after(async () => {
    if (!pool) return;
    // One DDL statement per transaction, and no DROP DATABASE.
    const { rows } = await pool.query<{ table: string }>(
      `SELECT table_name AS "table" FROM information_schema.tables WHERE table_schema = $1`,
      [name],
    );
    for (const { table } of rows) await pool.query(`DROP TABLE "${table}" CASCADE`);
    await pool.query(`DROP SCHEMA ${name}`);
    await closed(pool);
  });

  return {
    pool: () => {
      if (!pool) throw new Error("The database is not ready yet");
      return pool;
    },
    env: () => ({ ...env }) as Record<string, string>,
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
