// Decides whether CI has to run the tests for this commit (operations.md §6, BR-OPS-013) and
// writes `tests=true|false` to $GITHUB_OUTPUT. When in doubt, the tests run.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { shardCount } from "./shards.mjs";

/** How far back to look on main for a commit whose tests passed. */
const MAX_ANCESTORS = 10;

/** Jobs of local-stack.yml that must all have passed, not been skipped, for a commit to count as tested. */
export const testJobs = [
  "Integration tests",
  ...Array.from({ length: shardCount }, (_, index) => `Browser tests ${String(index + 1)}`),
];

/** Markdown the seed is checked against (`seedSources` in packages/db/src/seed.ts, hard rule 3). */
const readByTests = ["specs/sample-data.md", "specs/appendix-clubs.md"];

/**
 * Files no test reads. Everything else is code, also openapi.yaml and permissions.yaml, which
 * tests and generated code read.
 */
export const isDocumentation = (path) =>
  !readByTests.includes(path) &&
  (path.endsWith(".md") ||
    path.startsWith("specs/design/") ||
    path.startsWith("tools/prototype-screenshots/"));

/** Whether one run of the workflow passed every test job. */
export const passedAll = (jobs) =>
  testJobs.every((name) => jobs.some((job) => job.name === name && job.conclusion === "success"));

/**
 * `repo.changed(from, to)` lists changed files, `repo.commit(ref)` gives { sha, tree } or
 * undefined, and `repo.passed(sha)` tells whether the test jobs passed on a commit.
 */
export function decide(event, repo) {
  if (event === "pull_request") {
    // HEAD is the pull request merged into its base, which is HEAD's first parent.
    const files = repo.changed("HEAD^1", "HEAD");
    return files.length > 0 && files.every(isDocumentation)
      ? { tests: false, reason: "only documentation changed" }
      : { tests: true, reason: "code changed" };
  }
  if (event !== "push") return { tests: true, reason: `event ${event}` };

  /** Tested itself, or merged from a branch with exactly the same files that was. */
  const tested = (ref) => {
    const commit = repo.commit(ref);
    if (!commit) return false;
    if (repo.passed(commit.sha)) return true;
    const branch = repo.commit(`${ref}^2`);
    return branch?.tree === commit.tree && repo.passed(branch.sha);
  };
  if (tested("HEAD")) return { tests: false, reason: "the tests passed on the same files" };
  // The previous push's run may have been cancelled by this one, so "only documentation changed"
  // is not enough here: the code below it must have passed.
  for (let back = 1; back <= MAX_ANCESTORS; back++) {
    const ref = `HEAD~${String(back)}`;
    if (!repo.commit(ref) || !repo.changed(ref, "HEAD").every(isDocumentation)) break;
    if (tested(ref))
      return { tests: false, reason: `only documentation changed since ${ref}, which passed` };
  }
  return { tests: true, reason: "no passed run covers this code" };
}

const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const github = (path) =>
  JSON.parse(run("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/actions/${path}`]));

const repository = {
  // Without rename detection, so that a moved file counts at its old path too.
  changed: (from, to) =>
    run("git", ["diff", "--name-only", "--no-renames", "-z", from, to]).split("\0").filter(Boolean),
  commit: (ref) => {
    try {
      const [sha, tree] = run("git", ["show", "-s", "--format=%H %T", ref, "--"]).split(" ");
      return { sha, tree };
    } catch {
      return undefined;
    }
  },
  passed: (sha) =>
    github(`workflows/local-stack.yml/runs?head_sha=${sha}`).workflow_runs.some(({ id }) =>
      passedAll(github(`runs/${String(id)}/jobs?per_page=100`).jobs),
    ),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let result;
  try {
    result = decide(process.env.GITHUB_EVENT_NAME, repository);
  } catch (error) {
    result = { tests: true, reason: `could not decide: ${error.message}` };
  }
  const line = `Tests ${result.tests ? "run" : "skipped"}: ${result.reason}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `tests=${String(result.tests)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}
