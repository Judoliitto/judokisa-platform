// Integration tests run against real PostgreSQL (the local stack, or CI's local-stack job).
// Each test file gets its own throw-away database, so the developer's data is never touched.
import { after, before } from "node:test";
import pg from "pg";
import type { Pool } from "../../src/pool.ts";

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

export function throwAwayDatabase(): { pool: () => Pool; url: () => string } {
  const adminUrl = process.env["DATABASE_URL"];
  if (adminUrl === undefined || adminUrl === "") {
    throw new Error("DATABASE_URL is not set: run `pnpm bootstrap` first");
  }
  const name = `judokisa_test_${String(process.pid)}_${String(Math.floor(Math.random() * 1e6))}`;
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
    url: () => url.toString(),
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
