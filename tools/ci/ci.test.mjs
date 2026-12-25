import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { seedSources } from "../../packages/db/src/seed.ts";
import { decide, isDocumentation, passedAll, testJobs } from "./scope.mjs";
import { shardCount, shards, testFiles } from "./shards.mjs";

/** A repository where `commits` maps a ref to its commit and changed files up to HEAD. */
const repo = (commits, passed = []) => ({
  changed: (from) => commits[from]?.changed ?? [],
  commit: (ref) => commits[ref],
  passed: (sha) => passed.includes(sha),
});

describe("BR-OPS-013: which files are documentation", () => {
  for (const path of [
    "specs/operations.md",
    "README.md",
    "specs/design/reference/F1.png",
    "tools/prototype-screenshots/capture.mjs",
  ])
    it(`${path} is`, () => assert.ok(isDocumentation(path)));
  for (const path of [
    "specs/api/openapi.yaml",
    "specs/permissions.yaml",
    ...seedSources,
    "apps/web/src/root.tsx",
    ".github/workflows/checks.yml",
    "pnpm-lock.yaml",
    "specs/new.json",
  ])
    it(`${path} is not`, () => assert.ok(!isDocumentation(path)));
});

describe("BR-OPS-013: pull requests", () => {
  const tests = (changed) => decide("pull_request", repo({ "HEAD^1": { changed } })).tests;
  it("skips for documentation only", () => assert.equal(tests(["specs/a.md"]), false));
  it("runs when code changes too", () => assert.equal(tests(["specs/a.md", "apps/a.ts"]), true));
  it("runs when nothing is listed", () => assert.equal(tests([]), true));
});

describe("BR-OPS-013: pushes to main", () => {
  const head = { sha: "head", tree: "t1" };
  const push = (commits, passed) => decide("push", repo(commits, passed)).tests;
  const docs = { sha: "one", tree: "t0", changed: ["specs/a.md"] };

  it("skips when the merged branch had the same files and passed", () => {
    assert.equal(push({ HEAD: head, "HEAD^2": { sha: "pr", tree: "t1" } }, ["pr"]), false);
  });
  it("runs when the branch's tests did not pass or were skipped", () => {
    assert.equal(push({ HEAD: head, "HEAD^2": { sha: "pr", tree: "t1" } }), true);
  });
  it("runs when main had moved on", () => {
    assert.equal(push({ HEAD: head, "HEAD^2": { sha: "pr", tree: "t2" } }, ["pr"]), true);
  });
  it("skips documentation on top of a commit that passed", () => {
    assert.equal(push({ HEAD: head, "HEAD~1": docs }, ["one"]), false);
  });
  it("skips documentation on top of a merge whose branch passed", () => {
    const commits = { HEAD: head, "HEAD~1": docs, "HEAD~1^2": { sha: "pr", tree: "t0" } };
    assert.equal(push(commits, ["pr"]), false);
  });
  it("runs documentation on top of code whose run was cancelled", () => {
    const older = { sha: "two", tree: "t9", changed: ["specs/a.md", "apps/a.ts"] };
    assert.equal(push({ HEAD: head, "HEAD~1": docs, "HEAD~2": older }, ["two"]), true);
  });
});

it("BR-OPS-013: a run counts only when every test job passed", () => {
  const jobs = testJobs.map((name) => ({ name, conclusion: "success" }));
  assert.ok(passedAll(jobs));
  assert.ok(!passedAll(jobs.slice(1)));
  assert.ok(!passedAll([{ ...jobs[0], conclusion: "skipped" }, ...jobs.slice(1)]));
  assert.ok(!passedAll([]));
});

describe("browser test parts", () => {
  it("run every file exactly once", () => {
    assert.deepEqual(shards(testFiles()).flat().sort(), testFiles());
  });
  it("put a new file in the last part", () => {
    assert.ok(
      shards([...testFiles(), "new.test.mjs"])
        .at(-1)
        .includes("new.test.mjs"),
    );
  });
  it("all run in the workflow, under the names a passed run is recognised by", () => {
    const workflow = readFileSync(
      new URL("../../.github/workflows/local-stack.yml", import.meta.url),
      "utf8",
    );
    const parts = Array.from({ length: shardCount }, (_, index) => String(index + 1));
    assert.ok(workflow.includes(`part: [${parts.join(", ")}]`));
    assert.ok(workflow.includes("name: Browser tests ${{ matrix.part }}"));
    assert.ok(workflow.includes(`name: ${testJobs[0]}`));
  });
});
