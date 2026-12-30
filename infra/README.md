# Judokisa infrastructure

From a fresh checkout with the repository's Node.js and pnpm versions, run these commands at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm infra:check
```

The check type-checks and lints the package, then runs the stack entry point with Pulumi mocks and tests the rules of the policy pack. It needs no AWS credentials, state backend, Pulumi CLI, or running app. If you remove `retentionInDays` from the API log group in `src/logging.ts`, the test reports that `api-logs` must declare retention between 1 and 30 days.

The account setup for CI and a test of it are in [bootstrap/](bootstrap/README.md).

## Deploying to staging

Only CI deploys, with the workflow [Deploy staging](../.github/workflows/deploy-staging.yml). It starts by itself after a merge to `main`. To deploy the newest `main` again by hand, use **Actions → Deploy staging → Run workflow**. It has three jobs, and one run at a time:

1. **Ready to deploy?** lets a commit through when its checks on `main` have passed, `main` has nothing newer, and something other than documentation has changed since the last deploy ([deploy-gate.mjs](../tools/ci/deploy-gate.mjs)). Its log says why it did or didn't. Checks and Local stack each start a run when they finish, so the first of the two normally ends here. A run started by hand skips only the last condition.
2. **Preview** signs in with the preview role, compares the code with the state in S3 and runs the [policy pack](policy/index.ts). It then tries a deletion, also only as a preview, which the database's lock must stop. If a policy is broken or the lock is missing, it fails, and nothing is deployed.
3. **Deploy** signs in with the deploy role and runs `pulumi up`, with the same policies.

The logs are public, so they show each resource and the kind of change, but no property values.

**Once per account,** before the first deploy, run the workflow with **Only create the empty stack** ticked. It only creates the empty stack. If a later run says that the stack doesn't exist, don't create it again: the state has been lost or is out of reach, and a new stack would try to create everything a second time.

`Pulumi.staging.yaml` has plain settings only. The key that encrypts secret values in the state is itself encrypted with KMS and kept in the state, not in this public repository. `PULUMI_FALLBACK_TO_STATE_SECRETS_MANAGER` tells Pulumi to read it from there.

### What is deployed

- **The log of the last run** of Deploy staging shows what changed, and which resources are unchanged.
- **The state** lists every resource with its settings: `.pulumi/stacks/judokisa/staging.json` in the account's state bucket. It needs access to the AWS account.

Both show what Pulumi remembers, not what is in AWS at the moment.

### The database

A deploy can't delete or replace the database (`src/database.ts`). Two locks stop it: Pulumi's `protect` fails the preview, so nothing is deployed, and AWS itself refuses to delete the cluster. The policy `protected-database` fails a preview where either lock is missing. Only a cluster whose name starts with `throwaway-` may be without them.

To really delete a database, first turn off both locks in one pull request, with an exception to the policy, and remove the cluster in the next one. Take a backup before that.

**Its roles.** `admin` owns the tables. The API connects as `judokisa_api`, which has only the rights in [roles.ts](../packages/db/src/roles.ts), and only the API's IAM role may use it. The deploy role can't connect to the database itself, so the last step of a deploy starts two small functions ([database.ts](functions/database.ts)):

- `database-setup` signs in as `admin`, and makes the role or corrects its rights. It takes no input, so nobody can send it SQL.
- `database-check` signs in as the API, and checks that the connection works and that the role can't make tables.

Both answer only with yes or no and an error code. Our tables are in the schema `judokisa`.

### When something is wrong

- **Someone changed a setting by hand (drift).** A normal run doesn't notice, because it compares the code only with the state. First decide which value is right. If it's the manual one, put it in the code before the next step. Then run Deploy staging with **Read the real settings from AWS first** ticked. It reads AWS, shows the difference and puts back what the code says.
- **A deploy failed halfway.** Fix the cause and run it again. If Pulumi and AWS disagree about what was made, tick the same box.
- **"The stack is currently locked".** Another run is working on the stack, or a run was stopped before it could remove its lock. Check that no Deploy staging run is in progress. Then a person with access to the account deletes the file under `.pulumi/locks/` for `judokisa/staging` in the state bucket, and runs the workflow again with the refresh box ticked.
- **The state file is damaged or lost.** The bucket keeps old versions, so a person with access restores the newest good one, and then runs the workflow with the refresh box ticked. Don't create the stack again.

A Pulumi preview uses the target stack's configuration and state to show the proposed changes. It exercises provider and policy-pack integration and requires access to the state backend and AWS. A sandbox deployment then verifies runtime behavior in AWS. See [slice 0b](../specs/delivery-plan.md#slice-0b--cloud-foundation) for the rollout.
