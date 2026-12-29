// Runs the integration tests against an Aurora DSQL cluster (ADR-0003), with the AWS login of the
// person who starts it. Each test file works in a schema of its own and removes it. Never use a
// cluster that holds real data.
//
//   DSQL_USER=admin DSQL_HOST=… AWS_REGION=eu-north-1 node tools/dev/dsql-tests.mjs [test file …]
//
// The result goes to artifacts/dsql-tests.txt, without the cluster's address.
import { spawn } from "node:child_process";
import { globSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const host = process.env.DSQL_HOST;
if (!host || !process.env.DSQL_USER) {
  console.error("Set DSQL_HOST and DSQL_USER");
  process.exit(2);
}
const env = { ...process.env };
// Only one of the two databases may be set.
delete env.DATABASE_URL;

const burst = "apps/api/test/integration/registration-burst.test.ts";
const chosen = process.argv.slice(2);
const all = globSync("{packages/db,apps/api}/test/integration/**/*.test.ts", { cwd: root });
const files = (chosen.length > 0 ? chosen : all).toSorted();

/** The files run side by side: most of the time is spent waiting for the network. */
function run(testFiles, more = {}) {
  return new Promise((resolve) => {
    let output = "";
    const child = spawn(
      process.execPath,
      ["--test", "--test-concurrency=6", "--test-reporter=spec", ...testFiles],
      { cwd: root, env: { ...env, ...more } },
    );
    const take = (chunk) => {
      const text = String(chunk).replaceAll(host, "<cluster>");
      output += text;
      process.stdout.write(text);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("close", () => resolve(output));
  });
}

let output = "";
const others = files.filter((file) => file !== burst);
if (others.length > 0) output += await run(others);
// Alone, so that the other tests don't change its times.
if (files.includes(burst)) {
  for (const size of ["40", "200"]) {
    output += `\n=== burst of ${size}\n${await run([burst], { JUDOKISA_TEST_BURST: size })}`;
  }
}
mkdirSync(join(root, "artifacts"), { recursive: true });
writeFileSync(join(root, "artifacts/dsql-tests.txt"), output);
console.log("\nWrote artifacts/dsql-tests.txt");
