// Runs the integration tests against an Aurora DSQL cluster (ADR-0003), with the AWS login of the
// person who starts it. Never use a cluster that holds real data: the tests delete rows, though
// only in schemas named judokisa_test_….
//
//   DSQL_USER=admin DSQL_HOST=… AWS_REGION=eu-north-1 node tools/dev/dsql-tests.mjs [test file …]
//
// The result goes to artifacts/dsql-tests.txt, without the cluster's address.
import { spawn } from "node:child_process";
import { globSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createPool } from "../../packages/db/src/pool.ts";
import { dropSchema, prepareSharedSchema } from "../../packages/db/test/integration/helpers.ts";

const root = join(import.meta.dirname, "../..");
const WORKERS = 6;
const host = process.env.DSQL_HOST;
if (!host || !process.env.DSQL_USER) {
  console.error("Set DSQL_HOST and DSQL_USER");
  process.exit(2);
}
const env = { ...process.env };
// Only one of the two databases may be set.
delete env.DATABASE_URL;

let output = "";
function say(text) {
  output += `${text}\n`;
  console.log(text);
}

const burst = "apps/api/test/integration/registration-burst.test.ts";
/** Files that make and drop a schema of their own, which disturbs the others. */
const alone = ["migrate-seed-reset", "transaction"].map(
  (name) => `packages/db/test/integration/${name}.test.ts`,
);
const chosen = process.argv.slice(2);
const files =
  chosen.length > 0
    ? chosen
    : globSync("{packages/db,apps/api}/test/integration/**/*.test.ts", { cwd: root }).toSorted();

/** Runs one file. Resolves to true if it passed. */
function run(file, more) {
  return new Promise((resolve) => {
    let text = "";
    const start = performance.now();
    const child = spawn(process.execPath, ["--test", "--test-reporter=spec", file], {
      cwd: root,
      env: { ...env, ...more },
    });
    child.stdout.on("data", (chunk) => (text += String(chunk)));
    child.stderr.on("data", (chunk) => (text += String(chunk)));
    child.on("close", (code) => {
      text = text.replaceAll(host, "<cluster>").replaceAll(host.split(".")[0], "<cluster>");
      const count = (name) => new RegExp(`^ℹ ${name} (\\d+)`, "m").exec(text)?.[1] ?? "?";
      const seconds = Math.round((performance.now() - start) / 1000);
      console.log(
        `${code === 0 ? "✔" : "✖"} ${file}: ${count("pass")} passed, ${count("fail")} failed, ` +
          `${count("cancelled")} cancelled, ${String(seconds)} s`,
      );
      for (const [line] of text.matchAll(/ℹ .*requests:.*/g)) console.log(`  ${line}`);
      // The reasons, without the stacks.
      const reasons = text.split("✖ failing tests:")[1] ?? "";
      if (code !== 0 && file !== burst)
        console.log(
          reasons
            .split("\n")
            .filter((line) => line.trim() !== "" && !/^\s+at /.test(line))
            .slice(0, 60)
            .join("\n"),
        );
      output += `\n=== ${file} ${JSON.stringify(more)} ${String(seconds)} s\n${text}`;
      resolve(code === 0);
    });
  });
}

const schemas = Array.from({ length: WORKERS }, (_, i) => `judokisa_test_${String(i + 1)}`);
const failed = [];

const admin = createPool({ ...env, DSQL_SCHEMA: "" }, 1);
// The first connection is slower when the cluster has been without traffic.
const connecting = performance.now();
await admin.query("SELECT 1");
say(`First connection and query: ${String(Math.round(performance.now() - connecting))} ms`);
const { rows } = await admin.query(
  String.raw`SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE 'judokisa\_test\_%'`,
);
for (const { name } of rows.filter((row) => !schemas.includes(row.name))) {
  say(`Removing ${name}, left from an earlier run`);
  await dropSchema(admin, name);
}
await admin.end();

const shared = files.filter((file) => file !== burst && !alone.includes(file));
const needed = shared.length > 0 ? schemas.slice(0, shared.length) : schemas.slice(0, 1);
for (const schema of needed) {
  const start = performance.now();
  await prepareSharedSchema(env, schema);
  say(`Prepared ${schema} in ${String(Math.round((performance.now() - start) / 1000))} s`);
}

for (const file of files.filter((name) => alone.includes(name))) {
  if (!(await run(file, {}))) failed.push(file);
}
await Promise.all(
  needed.map(async (schema) => {
    for (let file = shared.shift(); file !== undefined; file = shared.shift()) {
      if (!(await run(file, { DSQL_SCHEMA: schema }))) failed.push(file);
    }
  }),
);
// Last and alone, so that the other tests don't change its times.
if (files.includes(burst)) {
  // Pool 10 is one server. In the cloud each request has a connection of its own.
  // The last ones have more time than the API gives, to see how long all of them take.
  for (const [size, pool, limit] of [
    ["40", "10", "10000"],
    ["200", "10", "10000"],
    ["200", "10", "60000"],
    ["200", "40", "60000"],
  ]) {
    const more = {
      DSQL_SCHEMA: schemas[0],
      JUDOKISA_TEST_BURST: size,
      JUDOKISA_TEST_POOL: pool,
      JUDOKISA_TEST_TIME_LIMIT: limit,
    };
    if (!(await run(burst, more)))
      failed.push(`${burst} (${size}, ${pool} connections, ${limit} ms)`);
  }
}
say(`\n${String(failed.length)} files failed\n${failed.map((file) => `  ${file}`).join("\n")}`);
mkdirSync(join(root, "artifacts"), { recursive: true });
writeFileSync(join(root, "artifacts/dsql-tests.txt"), output);
console.log("\nWrote artifacts/dsql-tests.txt");
process.exitCode = failed.length > 0 ? 1 : 0;
