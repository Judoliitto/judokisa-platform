# Judokisa infrastructure

From a fresh checkout with the repository's Node.js and pnpm versions, run these commands at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm infra:check
```

The check type-checks and lints the package, then runs the stack entry point with Pulumi mocks and tests the log retention rule. It needs no AWS credentials, state backend, Pulumi CLI, or running app. If you remove `retentionInDays` from the API log group in `src/logging.ts`, the test reports that `api-logs` must declare retention between 1 and 30 days.

The account setup for CI and a test of it are in [bootstrap/](bootstrap/README.md).

A Pulumi preview uses the target stack's configuration and state to show the proposed changes. It exercises provider and policy-pack integration and requires access to the state backend and AWS. A sandbox deployment then verifies runtime behavior in AWS. See [slice 0b](../specs/delivery-plan.md#slice-0b--cloud-foundation) for the rollout.
