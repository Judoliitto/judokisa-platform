// Runs one part of the browser tests, so that CI runs the parts at the same time, each against
// a stack of its own (operations.md §6): `node tools/ci/shards.mjs 1`. `pnpm test:e2e` runs them all.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const e2e = fileURLToPath(new URL("../e2e", import.meta.url));

/**
 * Files grouped so that the parts take about as long, by their times in CI's logs (#1090).
 * The last part runs every file not named here: new files land there, so it starts lighter.
 */
const named = [
  ["pages.test.mjs", "manage.test.mjs", "profile.test.mjs", "search.test.mjs"],
  [
    "entries.test.mjs",
    "registration.test.mjs",
    "competitor-slice.test.mjs",
    "navigation.test.mjs",
    "back-to-list.test.mjs",
  ],
];

export const shardCount = named.length + 1;

/** The files of each part. A new test file lands in the last part, so none is left out. */
export function shards(files) {
  const missing = named.flat().filter((file) => !files.includes(file));
  if (missing.length > 0) throw new Error(`No such browser test: ${missing.join(", ")}`);
  return [...named, files.filter((file) => !named.flat().includes(file))];
}

export const testFiles = () =>
  readdirSync(e2e)
    .filter((file) => file.endsWith(".test.mjs"))
    .sort();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = shards(testFiles())[Number(process.argv[2]) - 1];
  if (!files) {
    console.error(`Usage: node tools/ci/shards.mjs <1-${String(shardCount)}>`);
    process.exit(2);
  }
  const { status } = spawnSync(
    process.execPath,
    ["--test", "--test-concurrency=1", ...files.map((file) => join(e2e, file))],
    { stdio: "inherit" },
  );
  process.exit(status ?? 1);
}
