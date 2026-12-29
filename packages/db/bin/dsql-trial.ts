// The trial of Aurora DSQL in ADR-0003 (#907): what works, what fails with which code, and how
// long it takes. Then all migrations and the sample data. Only for the throwaway cluster.
//
//   DSQL_USER=admin DSQL_HOST=… node packages/db/bin/dsql-trial.ts
//
// It writes artifacts/dsql-trial.json, which has no address, token or row data.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createPool,
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  systemClock,
  usesDsql,
  type Pool,
  type RetryInfo,
} from "../src/index.ts";

const packageRoot = join(import.meta.dirname, "..");
const repositoryRoot = join(packageRoot, "..", "..");
const host = process.env["DSQL_HOST"] ?? "";

const clean = (text: string) => (host === "" ? text : text.replaceAll(host, "<cluster>"));
const failure = (error: unknown) => {
  const { code, message } = error as { code?: string; message?: string };
  return { code: code ?? null, message: clean(message ?? "unknown") };
};
const timed = async <T>(run: () => Promise<T>) => {
  const start = performance.now();
  const value = await run();
  return { value, ms: Math.round(performance.now() - start) };
};

function clusterStatus(): string {
  if (!usesDsql(process.env)) return "PostgreSQL";
  const [identifier = "", , region = ""] = host.split(".");
  const args = ["dsql", "get-cluster", "--identifier", identifier, "--region", region];
  try {
    return execFileSync("aws", [...args, "--query", "status", "--output", "text"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

const report: Record<string, unknown> = { startedAt: new Date().toISOString() };
const retries: RetryInfo[] = [];

// Each statement runs on its own, outside a transaction, unless it is a list: then all of them
// run in one. `true` means that we expect it to work.
const probes: [string, boolean, string | string[]][] = [
  ["create table", true, "CREATE TABLE trial_a (id int PRIMARY KEY, n int, t text)"],
  ["insert", true, "INSERT INTO trial_a SELECT g, g, 'x' FROM generate_series(1, 10) g"],
  ["create schema", true, "CREATE SCHEMA trial_schema"],
  ["set search_path", true, "SET search_path TO trial_schema"],
  ["reset search_path", true, "SET search_path TO public"],
  [
    "foreign key",
    true,
    "CREATE TABLE trial_fk (id int PRIMARY KEY, a int REFERENCES trial_a (id))",
  ],
  ["foreign key is enforced", false, "INSERT INTO trial_fk VALUES (1, 999)"],
  ["json column", true, "CREATE TABLE trial_json (id int PRIMARY KEY, j json, b jsonb)"],
  ["array column", false, "CREATE TABLE trial_array (id int PRIMARY KEY, a text[])"],
  [
    "unique on a generated column",
    true,
    "CREATE TABLE trial_gen (id int PRIMARY KEY, s text, g text GENERATED ALWAYS AS " +
      "(CASE WHEN s = 'open' THEN s END) STORED, UNIQUE (g))",
  ],
  ["create table as", false, "CREATE TABLE trial_as AS SELECT * FROM trial_a"],
  ["create table like", false, "CREATE TABLE trial_like (LIKE trial_a)"],
  ["create temp table", false, "CREATE TEMP TABLE trial_temp (id int)"],
  ["create index", false, "CREATE INDEX trial_index ON trial_a (n)"],
  ["create index async", true, "CREATE INDEX ASYNC trial_index_async ON trial_a (n)"],
  ["add check", false, "ALTER TABLE trial_a ADD CONSTRAINT trial_c CHECK (n > 0)"],
  [
    "add check not valid",
    true,
    "ALTER TABLE trial_a ADD CONSTRAINT trial_d CHECK (n > 0) NOT VALID",
  ],
  ["drop constraint", true, "ALTER TABLE trial_a DROP CONSTRAINT trial_d"],
  ["rename table", true, "ALTER TABLE trial_json RENAME TO trial_json2"],
  ["truncate", false, "TRUNCATE trial_a"],
  ["for update by key", true, "SELECT id FROM trial_a WHERE id = 1 FOR UPDATE"],
  ["for update by array", true, "SELECT id FROM trial_a WHERE id = ANY('{1,2}'::int[]) FOR UPDATE"],
  [
    "for update by another column, ordered",
    true,
    "SELECT id FROM trial_a WHERE n < 5 ORDER BY id FOR UPDATE",
  ],
  [
    "for update with a join",
    true,
    "SELECT a.id FROM trial_a a JOIN trial_a b ON b.id = a.id WHERE a.id = 1 FOR UPDATE OF a",
  ],
  ["json functions", true, "SELECT json_agg(json_build_object('n', n)) FROM trial_a"],
  [
    "json_populate_recordset",
    true,
    `SELECT * FROM json_populate_recordset(NULL::trial_a, '[{"id":1}]')`,
  ],
  ["time zones", true, "SELECT now() AT TIME ZONE 'Europe/Helsinki', to_char(now(), 'YYYY-MM-DD')"],
  ["read committed", false, ["BEGIN ISOLATION LEVEL READ COMMITTED"]],
  ["savepoint", true, ["SAVEPOINT s", "ROLLBACK TO SAVEPOINT s"]],
  ["two DDL statements", false, ["CREATE TABLE trial_x (id int)", "CREATE TABLE trial_y (id int)"]],
  ["DDL with a data change", false, ["CREATE TABLE trial_z (id int)", "DELETE FROM trial_a"]],
  ["3,000 rows", true, "INSERT INTO trial_a SELECT g, g, 'x' FROM generate_series(1001, 4000) g"],
  ["3,001 rows", false, "INSERT INTO trial_a SELECT g, g, 'x' FROM generate_series(5001, 8001) g"],
  ["delete more than 3,000 rows", false, "DELETE FROM trial_a"],
];

async function dropTrialTables(pool: Pool) {
  const { rows } = await pool.query<{ name: string }>(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'trial\\_%' ORDER BY table_name DESC",
  );
  for (const { name } of rows) await pool.query(`DROP TABLE IF EXISTS "${name}" CASCADE`);
  await pool.query("DROP SCHEMA IF EXISTS trial_schema").catch(() => undefined);
}

async function main() {
  report["statusBefore"] = clusterStatus();
  const pool = createPool(process.env, 4);
  pool.on("error", () => undefined);
  try {
    // The first connection after a quiet period, then nine more with nothing kept open.
    const connections: { connectMs: number; queryMs: number }[] = [];
    for (let i = 0; i < 10; i += 1) {
      const { value: client, ms: connectMs } = await timed(() => pool.connect());
      const { ms: queryMs } = await timed(() => client.query("SELECT 1"));
      client.release(true);
      connections.push({ connectMs, queryMs });
    }
    report["connections"] = connections;
    console.log(`First connection: ${String(connections[0]?.connectMs)} ms`);

    await dropTrialTables(pool);
    const results = [];
    for (const [name, expected, sql] of probes) {
      const client = await pool.connect();
      const start = performance.now();
      let error: ReturnType<typeof failure> | null = null;
      try {
        if (typeof sql === "string") await client.query(sql);
        else {
          if (!sql[0]?.startsWith("BEGIN")) await client.query("BEGIN");
          for (const statement of sql) await client.query(statement);
          await client.query("COMMIT");
        }
      } catch (caught) {
        error = failure(caught);
        await client.query("ROLLBACK").catch(() => undefined);
      }
      client.release(true);
      const works = error === null;
      results.push({ name, works, expected, ms: Math.round(performance.now() - start), error });
      console.log(`${works === expected ? " " : "!"} ${works ? "works" : "fails"}  ${name}`);
    }
    report["probes"] = results;

    // Does a table made elsewhere disturb a session that uses other tables?
    const [reader, other] = [await pool.connect(), await pool.connect()];
    const disturbed = [];
    for (let i = 0; i < 5; i += 1) {
      await reader.query("SELECT count(*) FROM trial_a");
      await other.query(`CREATE TABLE trial_other_${String(i)} (id int PRIMARY KEY)`);
      try {
        await reader.query(
          i % 2 ? "SELECT count(*) FROM trial_a" : "DELETE FROM trial_a WHERE id = 1",
        );
        disturbed.push(null);
      } catch (error) {
        disturbed.push(failure(error));
      }
    }
    reader.release(true);
    other.release(true);
    report["afterDdlElsewhere"] = disturbed;

    await dropTrialTables(pool);

    const runner = createTransactionRunner(pool, { onRetry: (info) => retries.push(info) });
    console.log("Migrating …");
    const migrated = await timed(() =>
      migrate(runner, systemClock, join(packageRoot, "migrations")),
    );
    report["migrate"] = { steps: migrated.value.applied.length, ms: migrated.ms };
    console.log(
      `Migrated ${String(migrated.value.applied.length)} steps in ${String(migrated.ms)} ms`,
    );
    const sources = await readSeedSources(repositoryRoot);
    for (const key of ["seed", "seedAgain"]) {
      const seeded = await timed(() => seed(runner, join(packageRoot, "seed"), sources));
      report[key] = { ...seeded.value, ms: seeded.ms };
      console.log(`Seeded ${String(seeded.value.rows)} rows in ${String(seeded.ms)} ms`);
    }
  } finally {
    report["retries"] = retries;
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  report["stoppedBy"] = failure(error);
  console.error("Stopped:", failure(error));
  process.exitCode = 1;
}
await mkdir(join(repositoryRoot, "artifacts"), { recursive: true });
await writeFile(
  join(repositoryRoot, "artifacts/dsql-trial.json"),
  `${JSON.stringify(report, null, 2)}\n`,
);
console.log("Wrote artifacts/dsql-trial.json");
