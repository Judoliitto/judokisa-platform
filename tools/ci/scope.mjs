// Selects app and infrastructure tests (operations.md §6, BR-OPS-013).
// An unknown input keeps both suites in scope.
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

/**
 * Infrastructure files that the integration tests read, so they aren't infrastructure alone.
 * ci.test.mjs compares the list with the tests' imports.
 */
const infrastructureInIntegrationTests = [
  "infra/functions/database.ts",
  "infra/package.json",
  "infra/src/database-functions.ts",
  "infra/src/mock-sign-in.ts",
  "infra/test/integration/",
];

const isInfrastructure = (path) =>
  path.startsWith("infra/") &&
  !infrastructureInIntegrationTests.some((input) => path.startsWith(input));

// These app inputs are independent of the offline Pulumi checks. Leave runtime entry points,
// configuration, migrations, packaging, lockfiles and CI itself in scope for both suites.
const applicationPaths = [
  "apps/api/test/",
  "apps/web/src/components/",
  "apps/web/src/i18n/",
  "apps/web/src/routes/",
  "packages/ui/src/",
  "tools/e2e/",
];

const isApplication = (path) => applicationPaths.some((prefix) => path.startsWith(prefix));

const both = (reason) => ({ appTests: true, infraTests: true, reason });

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
    if (files.length === 0) return both("no changed files found");
    const code = files.filter((path) => !isDocumentation(path));
    if (code.length === 0)
      return { appTests: false, infraTests: false, reason: "only documentation changed" };
    if (code.every(isInfrastructure))
      return { appTests: false, infraTests: true, reason: "only infrastructure code changed" };
    if (code.every(isApplication))
      return { appTests: true, infraTests: false, reason: "only application code changed" };
    return both("shared, mixed, or uncategorised code changed");
  }
  if (event !== "push") return both(`event ${event}`);

  /** Tested itself, or merged from a branch with exactly the same files that was. */
  const tested = (ref) => {
    const commit = repo.commit(ref);
    if (!commit) return false;
    if (repo.passed(commit.sha)) return true;
    const branch = repo.commit(`${ref}^2`);
    return branch?.tree === commit.tree && repo.passed(branch.sha);
  };
  if (tested("HEAD"))
    return {
      appTests: false,
      infraTests: true,
      reason: "local stack tests passed on the same files",
    };
  // The previous run may have been cancelled or skipped. An unchanged local stack still needs
  // a successful test run on an ancestor before this push can skip it.
  for (let back = 1; back <= MAX_ANCESTORS; back++) {
    const ref = `HEAD~${String(back)}`;
    if (
      !repo.commit(ref) ||
      !repo.changed(ref, "HEAD").every((path) => isDocumentation(path) || isInfrastructure(path))
    )
      break;
    if (tested(ref))
      return {
        appTests: false,
        infraTests: true,
        reason: `local stack inputs are unchanged since ${ref}, which passed`,
      };
  }
  return both("no passed run covers this code");
}

export const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const github = (path) =>
  JSON.parse(run("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/actions/${path}`]));

export const repository = {
  // Without rename detection, so that a moved file counts at its old path too.
  changed: (from, to) =>
    run("git", ["diff", "--name-only", "--no-renames", "-z", from, to]).split("\0").filter(Boolean),
  commit: (ref) => {
    try {
      const [sha, tree] = run("git", ["show", "-s", "--format=%H %T", ref, "--"]).trim().split(" ");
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
    result = both(`could not decide: ${error.message}`);
  }
  const line = `Application tests ${result.appTests ? "run" : "skipped"}, infrastructure checks ${result.infraTests ? "run" : "skipped"}: ${result.reason}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `appTests=${String(result.appTests)}\ninfraTests=${String(result.infraTests)}\n`,
    );
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}
