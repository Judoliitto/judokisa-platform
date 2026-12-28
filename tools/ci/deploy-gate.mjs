// Decides whether deploy-staging.yml may deploy a commit (ADR-0008): its checks have passed, main
// has nothing newer, and something other than documentation changed since the last deploy.
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDocumentation, repository, run } from "./scope.mjs";

/** The checks that run on main. The third required check, review, runs only on pull requests. */
const requiredChecks = ["check", "bootstrap"];

/**
 * `changed` lists the files changed since the last deploy, or is undefined if there is none.
 * Comparing with the last deploy, not the previous merge, means that a merge whose own deploy
 * failed or never started is deployed with the next one.
 */
export function decide({ manual, commit, newest, checks, changed }) {
  if (commit !== newest) return { ready: false, reason: "main has a newer commit" };
  for (const name of requiredChecks) {
    const results = checks.filter((check) => check.name === name);
    if (results.length === 0 || results.some(({ conclusion }) => conclusion !== "success"))
      return { ready: false, reason: `${name} hasn't passed` };
  }
  if (manual) return { ready: true, reason: "started by hand" };
  if (!changed) return { ready: true, reason: "no earlier deploy found" };
  if (changed.every(isDocumentation))
    return { ready: false, reason: "no change since the last deploy, except documentation" };
  return { ready: true, reason: "code changed since the last deploy" };
}

const github = (path) =>
  JSON.parse(run("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/${path}`]));

/** The commit of the newest run whose Deploy job passed. Runs that this gate ended don't count. */
const lastDeployed = () =>
  github(
    "actions/workflows/deploy-staging.yml/runs?branch=main&status=success&per_page=50",
  ).workflow_runs.find(({ id }) =>
    github(`actions/runs/${String(id)}/jobs`).jobs.some(
      ({ name, conclusion }) => name === "Deploy" && conclusion === "success",
    ),
  )?.head_sha;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const commit = process.env.COMMIT;
  const manual = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
  const last = lastDeployed();
  const { ready, reason } = decide({
    manual,
    commit,
    newest: github("commits/main").sha,
    checks: github(`commits/${commit}/check-runs?per_page=100`).check_runs,
    changed: last && repository.changed(last, commit),
  });
  const line = `${ready ? "Deploying" : "Not deploying"} ${commit}: ${reason}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `ready=${String(ready)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
  // Someone who starts a deploy by hand should see that it didn't happen.
  if (manual && !ready) process.exitCode = 1;
}
