// pnpm perf <staging|local|address> [--runs 3] [--record]
// Measures the public pages and API reads, prints a table and compares with baseline.json.
// Ends with an error only if something couldn't be measured, never because it was slow.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { measurePage, measureRead, measureTap, readId } from "./measure.mjs";
import { idFrom, pages, reads, targets, taps } from "./plan.mjs";
import { compare, machineKind, median, record, render, toRecord } from "./report.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { runs: { type: "string", default: "3" }, record: { type: "boolean", default: false } },
});
const [target] = positionals;
const runs = Number(values.runs);
if (positionals.length !== 1 || !Number.isInteger(runs) || runs < 1) {
  console.error("Usage: pnpm perf <staging|local|address> [--runs 3] [--record]");
  process.exit(2);
}
const address =
  target === "local"
    ? `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`
    : (targets[target] ?? target);
const origin = new URL(address).origin;

// The local development server sends every source file apart, many megabytes of them: on the
// slow network one page would take minutes, and the time would tell nothing about the real site.
const options = { slowNetwork: target !== "local" };

const result = {
  target: targets[target] || target === "local" ? target : origin,
  machine: machineKind(process.env, platform(), arch()),
  runs,
  ...options,
  pages: {},
  taps: {},
  reads: {},
};
const failures = [];

/** One run that is reported apart, then `runs` more; one after another. */
async function repeat(label, measure, summarise) {
  try {
    const first = await measure();
    const rest = [];
    for (let i = 0; i < runs; i++) rest.push(await measure());
    console.error(`Measured ${label}`);
    return { first, median: summarise(rest) };
  } catch (error) {
    // The first line only: the rest of a browser's error can quote the page.
    failures.push(`${label}: ${String(error.message).split("\n")[0]}`);
    console.error(`Failed ${label}`);
    return undefined;
  }
}

const medians = (samples) =>
  Object.fromEntries(
    Object.keys(samples[0]).map((key) => [key, median(samples.map((sample) => sample[key]))]),
  );
const add = (group, id, measured) => {
  if (measured) result[group][id] = measured;
};

const browser = await chromium.launch();
try {
  // Pages first: the very first request is the one most likely to hit a cold start.
  for (const { id, path } of pages)
    add(
      "pages",
      id,
      await repeat(`page ${id}`, () => measurePage(browser, origin + path, options), medians),
    );
  for (const tap of taps)
    add(
      "taps",
      tap.id,
      await repeat(`tap ${tap.id}`, () => measureTap(browser, origin, tap, options), median),
    );
} finally {
  await browser.close();
}

let competitionId;
try {
  competitionId = await readId(origin, idFrom);
} catch (error) {
  failures.push(`competition ID: ${error.message}`);
}
for (const read of reads) {
  if (competitionId === undefined && read.path.includes("{competitionId}")) continue;
  const path = read.path.replace("{competitionId}", competitionId);
  add(
    "reads",
    read.id,
    await repeat(`read ${read.id}`, () => measureRead(origin, { ...read, path }), median),
  );
}

const file = new URL("baseline.json", import.meta.url);
const baseline = JSON.parse(readFileSync(file, "utf8"));
const comparison = compare(baseline, result);
const report = [
  render(result, comparison),
  ...failures.map((failure) => `- Not measured, ${failure}`),
].join("\n");
console.log(`\n${report}\n`);

// What --record would write, for a machine that can't commit it, such as CI's.
const recordable = JSON.stringify({
  target: result.target,
  machine: result.machine,
  ...toRecord(result),
});
console.log(`To record: ${recordable}`);

if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `${report}\n\n<details><summary>To record</summary>\n\n\`\`\`json\n${recordable}\n\`\`\`\n\n</details>\n`,
  );
if (process.env.GITHUB_ACTIONS === "true")
  for (const { key, text, before, now } of comparison.flags)
    console.log(
      `::warning title=Performance::${key}: ${text}, ${String(before)} to ${String(now)}`,
    );

if (failures.length > 0) process.exitCode = 1;
else if (values.record) {
  writeFileSync(file, `${JSON.stringify(record(baseline, result), null, 2)}\n`);
  console.log("Recorded in tools/perf/baseline.json.");
}
