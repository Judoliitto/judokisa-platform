# Judokisa infrastructure

From a fresh checkout with the repository's Node.js and pnpm versions, run these commands at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm infra:check
```

The check type-checks and lints the package, then runs the stack entry point with Pulumi mocks and tests the log retention rule. It needs no AWS credentials, state backend, Pulumi CLI, or running app. If you remove `retentionInDays` from the API log group in `src/logging.ts`, the test reports that `api-logs` must declare retention between 1 and 30 days.

The account setup for CI and a test of it are in [bootstrap/](bootstrap/README.md).

## Deploying to staging

Only CI deploys, with the workflow [Deploy staging](../.github/workflows/deploy-staging.yml). It starts by itself after a merge to `main`. To deploy the newest `main` again by hand, use **Actions → Deploy staging → Run workflow**. It has three jobs, and one run at a time:

1. **Ready to deploy?** lets a commit through when its checks on `main` have passed, `main` has nothing newer, and something other than documentation has changed since the last deploy ([deploy-gate.mjs](../tools/ci/deploy-gate.mjs)). Its log says why it did or didn't. Checks and Local stack each start a run when they finish, so the first of the two normally ends here. A run started by hand skips only the last condition.
2. **Preview** signs in with the preview role, compares the code with the state in S3 and runs the [policy pack](policy/index.ts). It fails if a policy is broken, and nothing is deployed.
3. **Deploy** signs in with the deploy role and runs `pulumi up`, with the same policies.

The logs are public, so they show each resource and the kind of change, but no property values.

**Once per account,** before the first deploy, run the workflow with **Only create the empty stack** ticked. It only creates the empty stack. If a later run says that the stack doesn't exist, don't create it again: the state has been lost or is out of reach, and a new stack would try to create everything a second time.

`Pulumi.staging.yaml` has plain settings only. The key that encrypts secret values in the state is itself encrypted with KMS and kept in the state, not in this public repository. `PULUMI_FALLBACK_TO_STATE_SECRETS_MANAGER` tells Pulumi to read it from there.

A Pulumi preview uses the target stack's configuration and state to show the proposed changes. It exercises provider and policy-pack integration and requires access to the state backend and AWS. A sandbox deployment then verifies runtime behavior in AWS. See [slice 0b](../specs/delivery-plan.md#slice-0b--cloud-foundation) for the rollout.
