// The functions that prepare, check and reset the database (README.md "The database"). They take no
// input. What they answer is public, so it is only yes or no, a step and a code: a message could have an address.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  loadSampleResults,
  RESULT_FILE_NAMES,
  SampleResultsError,
} from "@judokisa/api/sample-results";
import { systemClock } from "@judokisa/db/clock";
import { emptyTables } from "@judokisa/db/empty";
import { migrate, MigrationError } from "@judokisa/db/migrate";
import { createPool, usesDsql, type Pool } from "@judokisa/db/pool";
import { prepareApiRole } from "@judokisa/db/roles";
import { readSeedSources, seed, SeedError } from "@judokisa/db/seed";
import { createTransactionRunner } from "@judokisa/db/transaction";

export type Answer = { ok: true } | { ok: false; code: string };

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  return value;
}

/** A SQLSTATE or a network error such as ETIMEDOUT. Never the message. */
function codeOf(error: unknown): string {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? code : "unknown";
}

async function answer(work: (pool: Pool) => Promise<Answer>): Promise<Answer> {
  let pool: Pool | undefined;
  try {
    pool = createPool(process.env, 1);
    return await work(pool);
  } catch (error) {
    const code = codeOf(error);
    console.error({ event: "database_function_failed", code });
    return { ok: false, code };
  } finally {
    await pool?.end().catch(() => undefined);
  }
}

/**
 * Safe in a public answer: migrations and seed files have only file names, rows and columns in
 * their messages, and the sample results only a code.
 */
function reasonOf(error: unknown): string {
  return error instanceof MigrationError ||
    error instanceof SeedError ||
    error instanceof SampleResultsError
    ? error.message
    : codeOf(error);
}

/** The result files of the demo competition in the package. */
async function readSampleResults(files: string): Promise<Map<string, Uint8Array>> {
  const read = RESULT_FILE_NAMES.map(
    async (name) => [name, await readFile(join(files, "results", name))] as const,
  );
  return new Map(await Promise.all(read));
}

/** A new IAM role, or a new right, can take a while to work everywhere. */
async function connected(pool: Pool): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      if (attempt === 7) throw error;
      await wait(10_000);
    }
  }
}

/**
 * Runs as `admin`, before the new code of the API goes live: the new migrations, the API's rights
 * and, only on staging, the sample data. Fails by throwing, because that stops the deploy.
 */
export async function setUp(): Promise<{ ok: true }> {
  let step = "settings";
  let pool: Pool | undefined;
  try {
    const files = setting("LAMBDA_TASK_ROOT");
    const schema = setting("API_SCHEMA");
    const sampleData = process.env["SAMPLE_DATA"] === "yes";
    if (sampleData && process.env["JUDOKISA_ENV"] !== "staging") {
      throw new SeedError("Sample data is loaded only on staging.");
    }
    pool = createPool(process.env, 1);
    // Requests go on while the tables change, so a conflict gets more time than in the API.
    const runner = createTransactionRunner(pool, { timeLimitMs: 60_000 });

    step = "connection";
    await connected(pool);
    step = "schema";
    await runner.write("db.schema", (tx) => tx.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`));
    step = "migrations";
    const { applied } = await migrate(runner, systemClock, join(files, "migrations"), (id) => {
      step = id;
    });
    step = "rights";
    const changes = await prepareApiRole(runner, {
      role: setting("API_ROLE"),
      schema,
      ...(usesDsql(process.env) ? { iamRoleArn: setting("API_IAM_ROLE") } : {}),
    });
    step = "sample data";
    const seeded = sampleData
      ? await seed(runner, join(files, "seed"), await readSeedSources(files), {
          now: systemClock.now(),
        })
      : undefined;
    step = "sample results";
    const resultClasses = sampleData
      ? await loadSampleResults(
          { db: pool, transactions: runner, clock: systemClock },
          await readSampleResults(files),
        )
      : 0;
    console.log({
      event: "database_prepared",
      migrations: applied.length,
      changes,
      sampleRows: seeded?.rows ?? 0,
      resultClasses,
    });
    return { ok: true };
  } catch (error) {
    // Without the original error, whose message could have an address or a value.
    // eslint-disable-next-line preserve-caught-error
    throw new Error(`Database setup failed at ${step}: ${reasonOf(error)}`);
  } finally {
    await pool?.end().catch(() => undefined);
  }
}

/**
 * Only on staging, where nothing but sample data is kept: deletes the rows that testers have made
 * and loads the sample data again. If it stops halfway, it can be run again.
 */
export async function reset(): Promise<
  | { ok: true; tables: number; deleted: number; loaded: number; resultClasses: number }
  | { ok: false; code: string }
> {
  let step = "settings";
  let pool: Pool | undefined;
  try {
    const files = setting("LAMBDA_TASK_ROOT");
    // Read before anything is deleted, so that a broken package leaves the rows in place.
    const sources = await readSeedSources(files);
    const results = await readSampleResults(files);
    pool = createPool(process.env, 1);
    const runner = createTransactionRunner(pool, { timeLimitMs: 60_000 });
    step = "empty";
    const { tables, rows } = await emptyTables(runner, process.env);
    step = "load";
    const { rows: loaded } = await seed(runner, join(files, "seed"), sources, {
      now: systemClock.now(),
    });
    step = "results";
    const resultClasses = await loadSampleResults(
      { db: pool, transactions: runner, clock: systemClock },
      results,
    );
    const counts = { tables, deleted: rows, loaded, resultClasses };
    console.log({ event: "database_reset", ...counts });
    return { ok: true, ...counts };
  } catch (error) {
    const code = `${step}_${reasonOf(error)}`;
    console.error({ event: "database_reset_failed", code });
    return { ok: false, code };
  } finally {
    await pool?.end().catch(() => undefined);
  }
}

/** Runs as the API: it can connect, and it can't make tables. */
export function check(): Promise<Answer> {
  return answer(async (pool) => {
    const { rows } = await pool.query<{ role: string; schema: string | null }>(
      "SELECT current_user AS role, current_schema() AS schema",
    );
    if (rows[0]?.role !== setting("DSQL_USER") || rows[0].schema !== setting("DSQL_SCHEMA")) {
      return { ok: false, code: "wrong_role_or_schema" };
    }
    // Rolled back in any case, so nothing is left behind.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TABLE must_be_refused (id uuid PRIMARY KEY)");
      return { ok: false, code: "can_make_tables" };
    } catch (error) {
      const code = codeOf(error);
      return code === "42501" ? { ok: true } : { ok: false, code };
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });
}
