// Tells performance.yml whether a run of "Deploy staging" deployed. Such a run also succeeds when
// its gate skips the deploy, so the run's conclusion doesn't tell: its Deploy job does, as in
// tools/ci/deploy-gate.mjs. Writes `deployed=true|false` for the workflow. Needs actions: read.
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { run } from "../ci/scope.mjs";

export const deployed = (jobs) =>
  jobs.some(({ name, conclusion }) => name === "Deploy" && conclusion === "success");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GITHUB_REPOSITORY, DEPLOY_RUN, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  const { jobs } = JSON.parse(
    run("gh", ["api", `repos/${GITHUB_REPOSITORY}/actions/runs/${DEPLOY_RUN}/jobs?per_page=100`]),
  );
  const answer = deployed(jobs);
  const line = answer
    ? "That run deployed staging: measuring."
    : "That run deployed nothing: not measuring.";
  console.log(line);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `deployed=${String(answer)}\n`);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${line}\n`);
}
