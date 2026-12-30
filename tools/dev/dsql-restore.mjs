// Tries a point-in-time restore of the throwaway Aurora DSQL cluster (ADR-0003, #907): saves rows,
// deletes them "by accident", restores the moment before into a second cluster, and checks them.
// It deletes the second cluster in the end, also after a failure. Prints no address or token.
//
//   DSQL_USER=admin DSQL_HOST=… AWS_REGION=eu-north-1 node tools/dev/dsql-restore.mjs
//
// It refuses any cluster but the one named throwaway-trial. The result also goes to
// artifacts/dsql-restore.txt.
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { createPool } from "../../packages/db/src/pool.ts";

const host = process.env.DSQL_HOST ?? "";
const [source, , region] = host.split(".");
if (!source || !region) {
  console.error("Set DSQL_HOST and DSQL_USER");
  process.exit(2);
}
const env = { ...process.env, DSQL_SCHEMA: "" };
delete env.DATABASE_URL;
/** Shortens the waits when the script is rehearsed. */
const second = Number(process.env.JUDOKISA_TEST_SECOND_MS ?? 1000);

let output = "";
let restored = "";
function say(text) {
  let line = `${new Date().toLocaleString("sv-SE")}  ${text}`;
  for (const secret of [source, restored]) if (secret) line = line.replaceAll(secret, "<cluster>");
  line = line.replaceAll(/\b\d{12}\b/g, "<account>");
  output += `${line}\n`;
  console.log(line);
}

const run = promisify(execFile);
async function dsql(command, ...args) {
  const { stdout } = await run("aws", [
    ...["dsql", command, ...args],
    ...["--region", region, "--output", "json"],
  ]);
  return stdout.trim() === "" ? {} : JSON.parse(stdout);
}
const get = (cluster) => dsql("get-cluster", "--identifier", cluster);

async function on(address, ...statements) {
  const pool = createPool({ ...env, DSQL_HOST: address }, 1);
  try {
    let rows = [];
    for (const statement of statements) {
      for (let attempt = 1; ; attempt += 1) {
        try {
          ({ rows } = await pool.query(statement));
          break;
        } catch (error) {
          // A conflict, such as with a table that was just made.
          if (error.code !== "40001" || attempt === 10) throw error;
          await sleep(second);
        }
      }
    }
    return rows;
  } finally {
    await pool.end();
  }
}

const table = "judokisa_test_restore.kept";
const count = `SELECT count(*)::int AS rows FROM ${table}`;
const since = (start) => `${String(Math.round((performance.now() - start) / 1000))} s`;

let failed = false;
let switchedOn = false;
try {
  const { tags } = await dsql("get-cluster", "--identifier", source);
  if (tags?.Name !== "throwaway-trial") throw new Error("This is not the throwaway cluster");

  const { recoveryDetails } = await get(source);
  say(`Recovery period before: ${String(recoveryDetails?.recoveryPeriodInDays ?? 0)} days`);
  await dsql("update-cluster", "--identifier", source, "--recovery-period-in-days", "1");
  switchedOn = true;
  const switching = performance.now();
  for (;;) {
    const now = await get(source);
    if (now.status === "ACTIVE" && now.recoveryDetails?.earliestRecoverableTime) break;
    if (performance.now() - switching > 900 * second) throw new Error("Recovery didn't start");
    await sleep(10 * second);
  }
  say(`Point-in-time recovery is on, after ${since(switching)}`);

  await on(host, "CREATE SCHEMA IF NOT EXISTS judokisa_test_restore");
  await on(host, `CREATE TABLE IF NOT EXISTS ${table} (id int PRIMARY KEY)`);
  await on(host, `DELETE FROM ${table}`, `INSERT INTO ${table} VALUES (1), (2), (3)`);
  await sleep(60 * second);
  const [{ moment }] = await on(host, "SELECT now() AS moment");
  await sleep(60 * second);
  const [deleted] = await on(host, `DELETE FROM ${table}`, count);
  say(`Saved 3 rows, then deleted them: ${String(deleted.rows)} left`);

  const restoring = performance.now();
  const from = {
    pointInTime: {
      sourceClusterIdentifier: source,
      target: { timestamp: moment.toISOString() },
    },
  };
  const created = await dsql(
    ...["create-cluster", "--source", JSON.stringify(from), "--recovery-period-in-days", "0"],
    ...["--no-deletion-protection-enabled", "--tags", "Name=throwaway-restore"],
  );
  restored = created.identifier;
  say("Restoring to a second cluster");
  let last = "";
  for (;;) {
    const { status, creationProgressPercent: percent } = await get(restored);
    const now = `${status}${percent === undefined ? "" : ` ${String(percent)} %`}`;
    if (now !== last) say(`  ${now}, after ${since(restoring)}`);
    last = now;
    if (status === "ACTIVE") break;
    if (status === "FAILED") throw new Error("The restore failed");
    if (performance.now() - restoring > 3600 * second) throw new Error("Gave up after an hour");
    await sleep(10 * second);
  }
  const address = `${restored}.dsql.${region}.on.aws`;
  const [back] = await on(address, count);
  say(`The restored cluster has ${String(back.rows)} of the 3 rows, after ${since(restoring)}`);
  const [tables] = await on(
    address,
    `SELECT count(*)::int AS tables, count(DISTINCT table_schema)::int AS schemas
       FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`,
  );
  say(`It also has ${String(tables.tables)} tables in ${String(tables.schemas)} schemas`);
  const [same] = await on(host, count);
  say(`The first cluster is unchanged: ${String(same.rows)} rows`);
  if (back.rows !== 3) failed = true;
} catch (error) {
  failed = true;
  // A failed command's `message` repeats its arguments, so take only what AWS answered.
  say(`Failed: ${String(error.stderr || error.message).trim()}`);
} finally {
  if (restored) {
    try {
      await dsql("delete-cluster", "--identifier", restored);
      say("Deleting the second cluster");
    } catch {
      say("THE SECOND CLUSTER WAS NOT DELETED: delete throwaway-restore in the AWS console");
    }
  }
  if (switchedOn) {
    try {
      await dsql("update-cluster", "--identifier", source, "--recovery-period-in-days", "0");
      say("Point-in-time recovery is off again");
    } catch {
      say("Point-in-time recovery is still on in the first cluster");
    }
  }
}
say(failed ? "Finished with a failure" : "Finished");
const artifacts = join(import.meta.dirname, "../../artifacts");
mkdirSync(artifacts, { recursive: true });
writeFileSync(join(artifacts, "dsql-restore.txt"), output);
process.exitCode = failed ? 1 : 0;
