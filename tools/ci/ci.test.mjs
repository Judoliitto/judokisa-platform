import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

const root = new URL("../../", import.meta.url);

/** The integration tests in infra/, what they import from there, and the package they run in. */
function infrastructureReadByIntegrationTests() {
  const folder = "infra/test/integration/";
  const found = new Set(["infra/package.json"]);
  const add = (path) => {
    if (found.has(path)) return;
    found.add(path);
    const url = new URL(path, root);
    for (const [, file] of readFileSync(url, "utf8").matchAll(/from "(\.[^"]+)"/g))
      add(new URL(file, url).href.slice(root.href.length));
  };
  for (const name of readdirSync(new URL(folder, root))) add(`${folder}${name}`);
  return [...found];
}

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
  const tests = (changed) => {
    const { appTests, infraTests } = decide("pull_request", repo({ "HEAD^1": { changed } }));
    return { appTests, infraTests };
  };
  const both = { appTests: true, infraTests: true };

  it("skips for documentation only", () =>
    assert.deepEqual(tests(["specs/a.md"]), { appTests: false, infraTests: false }));
  it("runs only infrastructure checks for infrastructure and documentation changes", () =>
    assert.deepEqual(tests(["infra/src/logs.ts", "specs/a.md"]), {
      appTests: false,
      infraTests: true,
    }));
  it("runs only application tests for known application inputs", () =>
    assert.deepEqual(tests(["apps/web/src/routes/a.tsx", "tools/e2e/a.test.mjs"]), {
      appTests: true,
      infraTests: false,
    }));
  it("runs both for mixed changes", () =>
    assert.deepEqual(tests(["infra/src/logs.ts", "apps/web/src/routes/a.tsx"]), both));
  for (const path of [
    "pnpm-lock.yaml",
    "apps/api/src/config.ts",
    "packages/db/migrations/0001.sql",
    "tools/ci/scope.mjs",
    "specs/sample-data.md",
    "unknown/a.ts",
  ])
    it(`runs both when ${path} changes`, () => assert.deepEqual(tests([path]), both));
  for (const path of infrastructureReadByIntegrationTests())
    it(`runs both when ${path} changes, which the integration tests read`, () =>
      assert.deepEqual(tests([path]), both));
  it("runs both when nothing is listed", () => assert.deepEqual(tests([]), both));
});

describe("BR-OPS-013: pushes to main", () => {
  const head = { sha: "head", tree: "t1" };
  const push = (commits, passed) => decide("push", repo(commits, passed)).appTests;
  const docs = { sha: "one", tree: "t0", changed: ["specs/a.md"] };

  it("skips when the merged branch had the same files and passed", () => {
    assert.equal(push({ HEAD: head, "HEAD^2": { sha: "pr", tree: "t1" } }, ["pr"]), false);
  });
  it("keeps infrastructure checks in scope when a local stack run can be reused", () => {
    const result = decide("push", repo({ HEAD: head }, ["head"]));
    assert.equal(result.appTests, false);
    assert.equal(result.infraTests, true);
  });
  it("runs when the branch's tests did not pass or were skipped", () => {
    assert.equal(push({ HEAD: head, "HEAD^2": { sha: "pr", tree: "t1" } }), true);
  });
  it("runs when the files of infrastructure that the integration tests read have changed", () => {
    const changed = ["infra/functions/database.ts"];
    assert.equal(push({ HEAD: head, "HEAD~1": { ...docs, changed } }, ["one"]), true);
  });
  it("runs when main had moved on", () => {
    assert.equal(push({ HEAD: head, "HEAD^2": { sha: "pr", tree: "t2" } }, ["pr"]), true);
  });
  it("skips documentation on top of a commit that passed", () => {
    assert.equal(push({ HEAD: head, "HEAD~1": docs }, ["one"]), false);
  });
  it("skips infrastructure-only changes on top of a commit whose local stack passed", () => {
    assert.equal(
      push({ HEAD: head, "HEAD~1": { ...docs, changed: ["infra/src/logs.ts"] } }, ["one"]),
      false,
    );
  });
  it("runs after infrastructure-only changes when no local stack run passed", () => {
    assert.equal(
      push({ HEAD: head, "HEAD~1": { ...docs, changed: ["infra/src/logs.ts"] } }, []),
      true,
    );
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

describe("Agent review", () => {
  const workflow = readFileSync(new URL(".github/workflows/agent-review.yml", root), "utf8");
  const script = ".github/scripts/agent-review-result.sh";
  const rules = ["REVIEW.md", "infra/REVIEW.md"];

  it("judges a pull request by main's rules and script, not by its own", () => {
    const step = /- name: Take the review rules from main\n {8}run: \|\n((?: {10}.*\n)+)/.exec(
      workflow,
    );
    assert.ok(step, "the step is in the workflow");
    const folder = mkdtempSync(join(tmpdir(), "agent-review-"));
    try {
      const [origin, checkout] = [join(folder, "origin"), join(folder, "checkout")];
      const git = (cwd, ...args) =>
        execFileSync(
          "git",
          ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
          { cwd, stdio: "pipe" },
        );
      const commit = (text) => {
        for (const path of [...rules, script]) {
          mkdirSync(dirname(join(origin, path)), { recursive: true });
          writeFileSync(join(origin, path), text);
        }
        git(origin, "add", ".");
        git(origin, "commit", "--no-gpg-sign", "-m", text);
      };
      mkdirSync(origin);
      git(origin, "init", "-b", "main");
      commit("main");
      git(origin, "switch", "-c", "change");
      commit("pull request");
      git(folder, "clone", "--depth=1", "--branch=change", `file://${origin}`, checkout);
      assert.equal(readFileSync(join(checkout, "REVIEW.md"), "utf8"), "pull request");

      execFileSync("bash", ["-eo", "pipefail", "-c", step[1]], {
        cwd: checkout,
        env: { ...process.env, RUNNER_TEMP: folder },
        stdio: "pipe",
      });
      for (const path of rules)
        assert.equal(readFileSync(join(checkout, path), "utf8"), "main", path);
      assert.equal(readFileSync(join(folder, "agent-review-result.sh"), "utf8"), "main");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
  it("takes the rules before the review, and runs only main's script", () => {
    assert.ok(workflow.indexOf("Take the review rules from main") < workflow.indexOf("id: review"));
    assert.ok(workflow.includes('run: bash "$RUNNER_TEMP/agent-review-result.sh"'));
    assert.ok(!workflow.includes(`bash ${script}`));
  });
});
