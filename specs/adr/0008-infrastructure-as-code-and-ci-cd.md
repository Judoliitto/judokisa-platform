# ADR-0008: Infrastructure as code and CI/CD

| | |
|---|---|
| **Status** | Accepted (19.12.2026): Pulumi in TypeScript, with state kept in an S3 bucket in each AWS account; GitHub Actions with OpenID Connect sign-in to AWS. Updated 28.12.2026: the test loop, staging before PR sandboxes, and the deploy guardrails. State locking and the policy pack are verified against S3 |
| **Date** | 19.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | architecture.md §4–§5, operations.md §5–§6, developer-experience.md |

## Context

Every environment must be fully defined in code (§7, architecture.md §5): on-demand PR sandboxes, staging and production. Application development runs locally (developer-experience.md). Infrastructure development also needs a fast offline test loop, followed by readable previews and repeatable cloud deploys.

## Decision drivers

1. **Licence** allowed by AGENTS.md (permissive, or weak copyleft used unmodified).
2. **One language:** TypeScript, like the rest of the code (ADR-0007).
3. **Preview environments** created and deleted quickly and reliably.
4. **Readable change previews** before anything is deployed.
5. **Little to maintain** for a volunteer team; a recovery path that is documented and rarely needed.
6. **Prompt support** for the AWS services we use, including Aurora DSQL.

## Options considered

| Criterion | AWS CDK | **Pulumi** | SST v3 | OpenTofu |
|---|---|---|---|---|
| Licence | Apache-2.0 | Apache-2.0 | MIT | MPL-2.0 |
| Language | TypeScript | TypeScript | TypeScript | HCL (a second language) |
| Record of what is deployed | Kept by AWS (CloudFormation) | We keep it in S3, or in Pulumi Cloud (paid for teams) | In our account (built on Pulumi) | We keep it in S3 |
| Deploy speed | Slow; fast code-only Lambda updates | Fast; calls AWS directly | Fast | Fast |
| Failure modes | Occasional stuck rollbacks; 500 resources per stack | A failed deploy can leave the state out of step; fixed with `pulumi refresh` | As Pulumi, plus its own layer | As Pulumi |
| Change preview | `cdk diff`: adequate | `pulumi preview`: clear and detailed | Good | `plan`: very good |
| New AWS services | Through CloudFormation; sometimes lags | AWS provider, usually prompt | As Pulumi | Usually prompt |
| Who stands behind it | AWS | Pulumi Corp | A small company; v2 to v3 was a full rewrite | Linux Foundation |

Not considered:

- **Terraform:** its BUSL licence is not allowed by AGENTS.md.
- **OpenTofu:** dropped because it adds HCL as a second language.
- **SST:** dropped. Its main advantages (live development against AWS, ready-made framework components) matter little when development is local, and it adds dependence on a small vendor with a recent breaking rewrite.

## Decision

**Pulumi, written in TypeScript, using `@pulumi/aws`.**

Pulumi was preferred to CDK for its faster deploys, clearer change previews and quicker preview environments. The cost is owning the state, which the rules below keep small.

### State and stacks

- **One Pulumi project** in `infra/`, with one stack per environment: `staging` first, then `production`, and `pr-<number>` after the API pilot (delivery-plan.md, slice 0b).
- **State in S3, inside the account it describes.** Each AWS account has its own state bucket, with versioning and encryption on, no public access, and access only for that account's deploy role and, for reading, its preview role. Production's state never leaves the production account.
- **No Pulumi Cloud.** It is a paid service for teams, and keeping state in our own EU accounts avoids another processor.
- **Two deploys of one stack never run at once.** A GitHub Actions `concurrency` group per stack queues them, whatever the backend does. The state in S3 also has a lock of its own, which refuses a second deploy from anywhere else (verified below). Manual deploys outside CI are not allowed for staging and production.
- **No secrets in Pulumi config.** Application secrets live in SSM Parameter Store and are read at run time (hard rule 5). The stack's secrets provider is AWS KMS, used only for values Pulumi generates itself (one key per account, a small fixed cost to add to architecture.md §7). The stack's data key, encrypted with that KMS key, stays in the S3 state and is not committed to this public repository.

### Test loop

Cheapest first. Each step proves something the one before it can't, and infrastructure tests stay separate from application tests (operations.md §6).

| Step | Command | Proves | Needs |
|---|---|---|---|
| 1. Edit loop | `pnpm infra:check` | Types, and every policy against the stack of every environment, with Pulumi mocks | Nothing |
| 2. Offline preview | `pnpm infra:plan` | The real engine, the provider's own checks and the policy pack, against an empty local state | Pulumi CLI |
| 3. Package | `pnpm infra:package` | The built API starts in a Lambda-like container and answers a health check | Container runtime |
| 4. Preview | `pnpm infra:preview` | What will change in the real environment | The preview role |
| 5. Deploy | CI only | The smoke test against real services | The deploy role |

- **Steps 1 to 3 need no AWS account or credentials** (BR-DEV-002). Step 2 is unproven until its trial: resources that look something up in AWS may need fixtures.
- **Short output.** The commands print failures and a summary of what is created, updated, replaced and deleted. The full log goes to a file, so neither people nor agents have to read it.
- **No AWS emulator.** The main risks are DSQL, IAM and Cognito, and those are tested against AWS itself.

### CI/CD on GitHub Actions

| Step (operations.md §5.1) | Workflow job |
|---|---|
| 1. Checks | Lint, type check, tests and spec check on every push. `pulumi preview` for staging is posted to the job summary when `infra/` changes |
| 2. PR sandbox (after the API pilot) | On explicit request, pin the PR revision and verify that checks and a `pulumi preview` for that revision and target stack pass. Run `pulumi up` on `pr-<number>`, seed from sample-data.md, and post the link and deployed revision on the PR. On close: `pulumi destroy` and `pulumi stack rm`. A nightly job removes preview stacks whose PR is closed |
| 4. Staging | On merge to `main`: migrations, `pulumi up`, smoke tests |
| 5. Production | On a release tag, after a Maintainer's approval in a GitHub *environment*: migrations, `pulumi up`, smoke tests, automatic rollback of the code on failure |

- **Sign-in to AWS with OpenID Connect.** Each account has a deploy role that trusts only this repository's protected GitHub *environment* of the same name, never a branch or a pull request, because the repository is public. The `staging` environment accepts deploys only from `main`. No stored access keys (architecture.md §6).
- **Previews use a role of their own,** which can read resource settings but no stored data. Agents and developers get at most this role; only CI deploys.
- **Nothing red is deployed.** The ruleset on `main` requires the `check`, `bootstrap` and `review` checks. Two pull requests can still break `main` together, so the staging deploy waits for the checks on `main` to pass.
- **Stored data is protected.** Databases, buckets and user pools have Pulumi's `protect` option on in staging and production. A deploy stops if its preview would delete or replace one of them.
- **Public logs.** Anyone can read this repository's workflow logs and summaries, so they show resource names and the kind of change, not property values or account numbers.
- **Third-party actions are pinned** to a full commit hash (operations.md §5.1).
- **Drift check:** a weekly `pulumi preview --refresh` on staging and production alerts on any difference from the code.
- **Infrastructure policy check** (operations.md §6) runs as a Pulumi policy pack in TypeScript at `pulumi preview`. It checks log retention ≤ 30 days, no Lambda in a VPC, EU regions only, no public buckets except the static site, a declared log group for each Lambda, and no IAM permissions for every action or resource. `pnpm infra:check` runs the same rules offline.
- **Pinned versions:** the Pulumi CLI and provider versions are pinned, and dependency updates arrive as pull requests.

## Consequences

- Maintainers must know two recovery commands: `pulumi refresh` (read what is actually in AWS) and `pulumi stack export` / `import` (repair the state by hand). What to do in practice is in [infra/README.md](../../infra/README.md#when-something-is-wrong).
- A personal stack `dev-<name>` for trying AWS-only behaviour is an exception to "only CI deploys". It needs an account without staging or production in it, and it is never required for everyday work (developer-experience.md).
- The CDK vs Pulumi trial proposed earlier is not needed.

## To verify in slice 0b

**The AWS probe passed on 28.12.2026** ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52297678165)), in the staging account. It deploys a throwaway stack and deletes it (`infra/bootstrap/README.md`). It showed that:

- GitHub Actions signs in with OpenID Connect to an AWS *project*, the account type of staging. A job outside the protected environment is refused.
- API Gateway, Lambda, Aurora DSQL, Parameter Store, EventBridge Scheduler and SQS work together there, created through `@pulumi/aws` with state in S3.
- The deploy role can't change its own role, create a role without the permissions boundary, remove a boundary, or create a queue in another region. The preview role can't create a queue, overwrite the state or read a value from Parameter Store.

| Item | Pass when | Result |
|---|---|---|
| S3 backend stack locking | A second `pulumi up` on the same stack, started while one runs, is refused or waits; otherwise the CI concurrency group is the documented guard | Passed, 28.12.2026 ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52381235222)): the second one was refused at once with "the stack is currently locked", and the first finished normally. The AWS probe repeats the test |
| Offline preview | `pulumi preview` with the policy pack runs with local state, no AWS credentials and no network calls to AWS | Partly: works in CI with made-up credentials for the probe stack, with the policy pack. The absence of network calls is open |
| Preview role | A preview against the S3 backend works with read-only access, including the stack lock and the KMS key | Passed, 28.12.2026. `--refresh` also works for a log group: it found a retention changed by hand from 30 to 14 days, which a normal preview had reported as unchanged, and the deploy put it back ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52385449283)). Other resource types may need more read rights for the weekly drift check |
| Preview stack time | Create plus seed, and destroy, each within about 10 minutes | Partly: 47 seconds to create and 2 min 51 s to delete the probe stack, without a seed |
| Aurora DSQL | The cluster can be created in eu-north-1 through `@pulumi/aws` | Passed, 28.12.2026 |
| Cognito | Can be configured through `@pulumi/aws`: an Essentials user pool with email one-time codes and choice-based sign-in, SES as the sender, and the Lambda triggers (ADR-0004) | Open |
| Lambda Web Adapter | Available and working for both functions in eu-north-1 (ADR-0007) | Open |
| Policy pack | Runs with a self-managed S3 backend in CI | Passed, 28.12.2026 ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52381235222)): it stopped a log retention of 60 days, and the unchanged stack passed. The pack needs a JavaScript entry point and its own `package.json` (`infra/policy`) |

## Sources (not yet re-checked; to verify in slice 0b)

- [Pulumi state and backends](https://www.pulumi.com/docs/iac/concepts/state-and-backends/)
- [Pulumi AWS provider](https://www.pulumi.com/registry/packages/aws/)
- [Pulumi policy as code](https://www.pulumi.com/docs/iac/using-pulumi/crossguard/)
- [GitHub Actions OpenID Connect with AWS](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services)
- [GitHub Actions concurrency](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs)
