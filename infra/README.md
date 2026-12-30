# Judokisa infrastructure

The AWS infrastructure in code: Pulumi in TypeScript, deployed only by CI. The reasons are in [ADR-0008](../specs/adr/0008-infrastructure-as-code-and-ci-cd.md), and what comes next is in [slice 0b](../specs/delivery-plan.md#slice-0b--cloud-foundation).

| Where | What |
|---|---|
| `src/` | The resources of each environment |
| `functions/` | Functions that a deploy starts |
| `policy/` | Rules that every preview and deploy must pass |
| `test/` | Offline tests of the resources and the rules |
| [`bootstrap/`](bootstrap/README.md) | The setup of an AWS account. A person runs it, not CI |
| `probe/`, `dsql-trial/` | Throwaway stacks for trying out AWS |

## Checking a change

Run at the repository root, after `pnpm install --frozen-lockfile`:

```sh
pnpm infra:check
```

It checks types and lint, builds the stack of each environment with Pulumi mocks and runs every [policy](#the-policies) on it. It needs no AWS credentials, Pulumi CLI or running app. It doesn't compare the code with AWS: the first comparison is the Preview job after the merge.

## The policies

A broken rule stops the check, the preview and the deploy, and the message names the resource. The list is in [policies.ts](policy/policies.ts).

| Rule | What it requires |
|---|---|
| `log-retention` | Logs are kept for at most 30 days |
| `lambda-names-log-group`, `lambda-log-group-declared` | Each function names a log group of the same stack. AWS makes a missing one, and it never expires |
| `lambda-outside-vpc` | No function is in a VPC |
| `protected-database` | [Both locks](#the-database) are on |
| `eu-region` | Every AWS resource is in a region of an EU country. London and Zurich aren't |
| `private-buckets` | Every S3 bucket has a public access block with all four settings on. This holds for the website too: CloudFront reads a private bucket through origin access control |
| `limited-permissions` | IAM permissions name their actions and resources, and policies made by AWS aren't used |

**What they can't see:**
- A value that AWS gives only during the deploy, such as the address of a new database inside an IAM policy. The preview then shows `can't run policy` as advice. The rules for one resource check it in the deploy, before the resource is made. `lambda-log-group-declared` and `private-buckets` look at the whole stack, so in a deploy they run only at the end.
- `eu-region`: copies to another region that are set inside a resource, such as a backup rule or a replica.
- `limited-permissions`: a whole service (`s3:*`), the contents of a policy that isn't in the stack, and policies on resources, such as a bucket or a key.
- Anything made outside Pulumi: [bootstrap](bootstrap/README.md) and manual changes.

## What runs on staging

A database, and two functions that prepare and check it. The website and the API aren't there yet, and the internet can't reach anything of ours.

```mermaid
flowchart LR
  deploy([Deploy])
  subgraph aws["AWS staging account, eu-north-1"]
    setup[database-setup<br/>Lambda]
    check[database-check<br/>Lambda]
    db[(Database<br/>Aurora DSQL)]
    logs[(Logs<br/>CloudWatch)]
  end
  deploy -- starts --> setup
  deploy -- starts --> check
  setup -- as admin --> db
  check -- as judokisa_api --> db
  setup -- writes --> logs
  check -- writes --> logs
```

| Resource | What it is for | Who can use it | Code |
|---|---|---|---|
| Database | [The database](#the-database). Has no tables yet | The IAM roles of the two functions, each with its own database role | [database.ts](src/database.ts) |
| `database-setup` | Makes the API's database role and corrects its rights. Its IAM role, `judokisa-app-staging-database-setup`, may connect as `admin` (`dsql:DbConnectAdmin`) | The deploy role | [database-functions.ts](src/database-functions.ts) |
| `database-check` | Shows that the API's role can connect, and can't make tables. It uses the API's own IAM role, `judokisa-app-staging-api`, which may connect only as `judokisa_api` (`dsql:DbConnect`) | The deploy role | [database-functions.ts](src/database-functions.ts) |
| Logs | Two log groups, kept for 30 days: `/judokisa/staging/api` (`api-logs` in the code) and `/judokisa/staging/database` (`database-logs`) | `database-check` writes to the first, with the API's role, and `database-setup` to the second. People with access to the account read them | [logging.ts](src/logging.ts) |

**Not built yet:** the API behind API Gateway, the website with CloudFront, sign-in, email and nightly jobs ([slice 0b](../specs/delivery-plan.md#slice-0b--cloud-foundation)).

### How a change gets there

```mermaid
flowchart TB
  main([Merge to main])
  person([Person with<br/>admin access])
  subgraph github["GitHub Actions: Deploy staging"]
    gate[Ready to deploy?]
    preview[Preview]
    deploy[Deploy]
  end
  subgraph aws["AWS staging account"]
    previewrole[Preview role<br/>reads settings]
    deployrole[Deploy role<br/>limited rights]
    state[(Pulumi state<br/>S3, encrypted)]
    resources[Resources above]
  end
  main --> gate --> preview --> deploy
  preview -- signs in as --> previewrole
  deploy -- signs in as --> deployrole
  previewrole -- compares with --> state
  deployrole -- updates --> state
  deployrole -- changes --> resources
  person -. sets up roles and state .-> aws
```

- **Only a job in a protected GitHub environment can sign in,** and the environments accept only `main`. There are no stored keys, and a pull request can't get any ([account.yaml](bootstrap/account.yaml)).
- **CI can't change its own roles.** A person sets them up with [bootstrap](bootstrap/README.md). The roles that CI makes for our functions have a limit that it can't remove, the permissions boundary `judokisa-app-boundary`. A known gap in the limits is [#820](https://github.com/Judoliitto/judokisa-platform/issues/820).

**Update this section in the same pull request as the resources.**

For the exact resources, see the log of the last run of Deploy staging, or `.pulumi/stacks/judokisa/staging.json` in the state bucket, which needs access to the account. Both show what Pulumi remembers, not what is in AWS at the moment.

## Deploying to staging

[Deploy staging](../.github/workflows/deploy-staging.yml) starts by itself after a merge to `main`, one run at a time:

1. **Ready to deploy?** The checks on `main` have passed, `main` has nothing newer, and something other than documentation has changed since the last deploy. The log says why a commit was let through or not. Checks and Local stack each start a run, so the first of the two normally ends here ([deploy-gate.mjs](../tools/ci/deploy-gate.mjs)).
2. **Preview** compares the code with the state and runs the [policies](policy/index.ts). It also tries to delete the database, only as a preview, which the lock must stop. If anything fails, nothing is deployed.
3. **Deploy** makes the changes with the same policies, and then starts the two database functions.

**By hand:** use **Actions → Deploy staging → Run workflow**. This deploys the newest `main`, also when only documentation has changed.

**The first deploy to a new account:** run the workflow once with **Only create the empty stack** ticked. If a later run says that the stack doesn't exist, don't create it again. The state is lost or out of reach, and an empty stack would create everything a second time.

**Public logs:** they show each resource and the kind of change, but no property values.

**Secrets:** `Pulumi.staging.yaml` has plain settings only. The key for secret values is encrypted with KMS and kept in the state. `PULUMI_FALLBACK_TO_STATE_SECRETS_MANAGER` tells Pulumi to read it from there.

## The database

**Locks.** A deploy can't delete or replace the database. Pulumi's `protect` stops it in the preview, and AWS refuses to delete the cluster. The policy `protected-database` requires both, except for clusters whose name starts with `throwaway-`.

To really delete a database, take a backup. Then turn off both locks in one pull request, with an exception to the policy, and remove the cluster in the next one.

**Roles.** `admin` owns the tables, which are in the schema `judokisa`. The API connects as `judokisa_api`, which has only the rights in [roles.ts](../packages/db/src/roles.ts), and only the API's IAM role may use it.

**Functions.** The deploy role has no direct right to connect to the database, so the deploy starts `database-setup` and `database-check` ([database.ts](functions/database.ts)). They take no input, so nobody can send them SQL, and answer only with yes or no and an error code.

## When something is wrong

"The refresh box" is **Read the real settings from AWS first** in Run workflow.

| Problem | What to do |
|---|---|
| **Someone changed a setting by hand (drift).** A normal run doesn't notice, because it compares the code only with the state | Decide which value is right. If it is the manual one, put it in the code first. Then run with the refresh box ticked: it shows the difference and puts back what the code says |
| **A deploy failed halfway** | Fix the cause and run it again. If Pulumi and AWS disagree about what was made, tick the refresh box |
| **"The stack is currently locked"** | Check that no run of Deploy staging is in progress. Then a person with access to the account deletes the file under `.pulumi/locks/` for `judokisa/staging` in the state bucket, and runs with the refresh box ticked |
| **The state is damaged or lost** | A person with access restores the newest good version from the bucket, and runs with the refresh box ticked. Don't create the stack again |
