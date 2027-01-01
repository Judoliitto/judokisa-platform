import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { deployed } from "./deployed.mjs";
import { compare, machineKind, median, record, render } from "./report.mjs";

const result = (changes = {}) => {
  const page = { content: 900, jumps: 0.01, attached: 2900, js: 325_000, ...changes };
  return {
    target: "staging",
    machine: "github-actions",
    runs: 3,
    pages: { calendar: { first: page, median: page } },
    taps: { "results-class": { first: 550, median: changes.tap ?? 550 } },
    reads: { clubs: { first: 120, median: changes.ttfb ?? 120 } },
  };
};
const baseline = record({}, result());
const keys = (changes) => compare(baseline, result(changes)).flags.map(({ key }) => key);

describe("comparison with the recorded numbers", () => {
  it("flags a page whose JavaScript grew, and marks it in the table", () => {
    const grown = result({ js: 327_000 });
    const comparison = compare(baseline, grown);
    assert.deepEqual(comparison.flags, [
      { key: "js:calendar", before: 325_000, now: 327_000, text: "JavaScript grew" },
    ]);
    const report = render(grown, comparison);
    assert.match(report, /\| 327\.0 ⚠ \|/);
    assert.match(report, /- js:calendar: JavaScript grew, 325000 → 327000/);
  });

  it("allows JavaScript the same, smaller or a few bytes larger", () => {
    for (const js of [325_000, 200_000, 325_500]) assert.deepEqual(keys({ js }), []);
  });

  it("flags JavaScript growth on a machine whose times aren't recorded", () => {
    const other = { ...result({ js: 327_000, content: 5000 }), machine: "linux-x64" };
    assert.deepEqual(
      compare(baseline, other).flags.map(({ key }) => key),
      ["js:calendar"],
    );
  });

  it("allows times the wider variation, and flags what is clearly slower", () => {
    assert.deepEqual(keys({ content: 1100, attached: 3500, jumps: 0.025, ttfb: 260 }), []);
    assert.deepEqual(keys({ content: 1200, jumps: 0.05, tap: 750, ttfb: 300 }), [
      "content:calendar",
      "jumps:calendar",
      "tap:results-class",
      "ttfb:clubs",
    ]);
  });

  it("keeps the times of other kinds of machine when recording", () => {
    const both = record(baseline, { ...result({ content: 700 }), machine: "darwin-arm64" });
    assert.equal(both.staging.times["github-actions"]["content:calendar"], 900);
    assert.equal(both.staging.times["darwin-arm64"]["content:calendar"], 700);
  });

  it("takes the median, and groups every CI runner as one kind of machine", () => {
    assert.equal(median([3, 100, 5]), 5);
    assert.equal(median([2, 4]), 3);
    assert.equal(machineKind({ GITHUB_ACTIONS: "true" }, "linux", "x64"), "github-actions");
    assert.equal(machineKind({}, "darwin", "arm64"), "darwin-arm64");
  });
});

describe("measuring after a deploy", () => {
  it("needs a Deploy job that passed, not only a successful run", () => {
    assert.ok(deployed([{ name: "Deploy", conclusion: "success" }]));
    assert.ok(
      !deployed([
        { name: "Ready to deploy?", conclusion: "success" },
        { name: "Deploy", conclusion: "skipped" },
      ]),
    );
  });

  it("matches the names in the deploy workflow", () => {
    const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
    const deploy = read(".github/workflows/deploy-staging.yml");
    assert.match(deploy, /^name: Deploy staging$/m);
    assert.match(deploy, /^ {2}deploy:\n {4}name: Deploy$/m);
    assert.match(read(".github/workflows/performance.yml"), /workflows: \[Deploy staging\]/);
  });
});
