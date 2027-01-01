# ADR-0008: Infrastructure as code and CI/CD

| | |
|---|---|
| **Status** | Accepted (19.12.2026): Pulumi in TypeScript, with state kept in an S3 bucket in each AWS account; GitHub Actions with OpenID Connect sign-in to AWS. Updated 28.12.2026: the test loop, staging before PR sandboxes, and the deploy guardrails |
| **Date** | 19.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | architecture.md §4–§5, operations.md §5–§6, developer-experience.md |

## Context

Every environment must be fully defined in code (§7, architecture.md §5): on-demand PR sandboxes, staging and production. Infrastructure work also needs a fast offline test loop, readable previews and repeatable deploys. This ADR records the decisions and why they were made. How to work with the result is in [infra/README.md](../../infra/README.md).

## Decision drivers

1. **Licence** allowed by AGENTS.md (permissive, or weak copyleft used unmodified).
2. **One language:** TypeScript, like the rest of the code (ADR-0007).
3. **Preview environments** created and deleted quickly and reliably.
4. **Readable change previews** before anything is deployed.
5. **Little to maintain** for a volunteer team, with a documented recovery path.
6. **Prompt support** for the AWS services we use, including Aurora DSQL.

## Options considered

| Criterion | AWS CDK | **Pulumi** | SST v3 | OpenTofu |
|---|---|---|---|---|
| Licence | Apache-2.0 | Apache-2.0 | MIT | MPL-2.0 |
| Language | TypeScript | TypeScript | TypeScript | HCL |
| State | Kept by AWS | We keep it in S3, or Pulumi Cloud (paid for teams) | As Pulumi | We keep it in S3 |
| Deploy speed | Slow | Fast | Fast | Fast |
| Failure modes | Stuck rollbacks; 500 resources per stack | State out of step after a failed deploy; fixed with a refresh | As Pulumi, plus its own layer | As Pulumi |
| Change preview | Adequate | Clear and detailed | Good | Very good |
| New AWS services | Sometimes late | Usually prompt | As Pulumi | Usually prompt |
| Behind it | AWS | Pulumi Corp | A small company; v3 was a full rewrite | Linux Foundation |

- **OpenTofu** was dropped because HCL would be a second language.
- **SST** was dropped because its main advantages matter little when development is local, and it depends on a small vendor.
- **Terraform** wasn't considered: AGENTS.md doesn't allow its BUSL licence.

## Decision

**Pulumi, written in TypeScript, using `@pulumi/aws`.** It was preferred to CDK for faster deploys, clearer previews and quicker preview environments. The cost is owning the state, which the rules below keep small.

### State and stacks

- **One Pulumi project** in `infra/`, with one stack per environment: `staging`, then `production`, and `pr-<number>` after the API pilot.
- **State in S3, inside the account it describes,** versioned, encrypted and not public. Only that account's deploy role can write it, and its preview role can read it. Production's state never leaves the production account.
- **No Pulumi Cloud:** it costs money for teams and would be another processor.
- **Two deploys of one stack never run at once.** A GitHub Actions `concurrency` group queues them, and the lock in the S3 state refuses a deploy from anywhere else. Manual deploys to staging and production are not allowed.
- **No secrets in Pulumi config.** Application secrets are in SSM Parameter Store and read at run time (hard rule 5). AWS KMS encrypts only values that Pulumi generates itself. The stack's data key, encrypted with KMS, stays in the state and not in this public repository.

### Test loop

Cheapest first. Each step proves something the one before it can't. Infrastructure tests are separate from application tests (operations.md §6).

| Step | Command | Proves | Needs | State |
|---|---|---|---|---|
| 1. Edit loop | `pnpm infra:check` | Types, and every policy against the stack of every environment, with Pulumi mocks | Nothing | In use |
| 2. Offline preview | `pnpm infra:plan` | The real engine, the provider's own checks and the policy pack, against an empty local state | Pulumi CLI | Planned (P3) |
| 3. Package | `pnpm infra:package` | The built API and website start in AWS's Lambda container image with the settings of staging. The API reads the local database and survives a connection that broke while the process was frozen. The website shows pages with data from a local API | Container runtime and the local stack | In use, also as a part of `pnpm test:integration` |
| 4. Preview | `pnpm infra:preview` | What will change in the real environment | The preview role | In CI after a merge; the command is planned |
| 5. Deploy | CI only | The smoke test against real services | The deploy role | In use |

- **Steps 1 to 3 need no AWS account or credentials** (BR-DEV-002). In step 2, resources that look something up in AWS may need fixtures.
- **Short output:** the commands print failures and a summary of the changes. The full log goes to a file.
- **No AWS emulator.** The main risks are DSQL, IAM and Cognito, and those are tested against AWS itself.

### CI/CD on GitHub Actions

| Step (operations.md §5.1) | Workflow job |
|---|---|
| 1. Checks | Lint, type check, tests and spec check on every push. `pulumi preview` for staging is posted to the job summary when `infra/` changes (not built) |
| 2. PR sandbox (after the API pilot) | On explicit request, for a pinned revision whose checks and preview pass: `pulumi up` on `pr-<number>`, seed from sample-data.md, and post the link and revision on the PR. On close: `pulumi destroy` and `pulumi stack rm`. A nightly job removes stacks whose PR is closed |
| 4. Staging | On merge to `main`: `pulumi up`, which runs the migrations before it updates the API, then smoke tests |
| 5. Production | On a release tag, after a Maintainer's approval in a GitHub *environment*: migrations, `pulumi up`, smoke tests, automatic rollback of the code on failure |

- **Sign-in with OpenID Connect,** without stored keys (architecture.md §6). Each account's deploy role trusts only this repository's protected GitHub *environment* of the same name, never a branch or a pull request, because the repository is public. `staging` accepts deploys only from `main`.
- **Previews use a role of their own,** which can read resource settings but no stored data. Agents and developers get at most this role.
- **Nothing red is deployed.** The ruleset on `main` requires `check`, `bootstrap` and `review`. Two pull requests can still break `main` together, so a deploy also waits for the checks on `main`.
- **Stored data is protected.** Databases, buckets and user pools have Pulumi's `protect` on in staging and production, and a deploy stops if its preview would delete or replace one.
- **Public logs** show resource names and the kind of change, not property values or account numbers.
- **Infrastructure policy check:** a Pulumi policy pack in TypeScript runs in every preview and deploy, and offline in `pnpm infra:check`. Its rules: logs kept for at most 30 days, a declared log group for each Lambda, no Lambda in a VPC, EU regions only, no public buckets, stored data locked, and no IAM permissions for every action or resource. No exception is needed for the static site, because CloudFront can read a private bucket. What the rules can't see is in [infra/README.md](../../infra/README.md#the-policies).
- **Drift check** (not built): a weekly `pulumi preview --refresh` on staging and production alerts on any difference from the code.
- **Pinned versions:** the Pulumi CLI, the provider and, by full commit hash, third-party actions. Updates arrive as pull requests.

## Consequences

- Maintainers must know how to refresh and repair the state: [infra/README.md](../../infra/README.md#when-something-is-wrong), and `pulumi stack export` / `import` as the last resort.
- A personal stack `dev-<name>` for trying AWS-only behaviour is an exception to "only CI deploys". It needs an account without staging or production in it, and is never required for everyday work.

## Verified in slice 0b

The [AWS probe](../../infra/bootstrap/README.md#3-test-it) can be run again at any time. Results from 28.12.2026:

| Item | Result |
|---|---|
| Sign-in from GitHub to an AWS *project* | Passed ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52297678165)). A job outside the protected environment is refused |
| Services through `@pulumi/aws` | Passed (same run): API Gateway, Lambda, Aurora DSQL, Parameter Store, EventBridge Scheduler and SQS in eu-north-1 |
| Limits of the roles | Passed (same run). The deploy role can't change its own role, create a role without the permissions boundary, remove a boundary or work in another region. The preview role can't change resources or the state, or read parameter values. A gap in the deploy role's limits was found later: [#820](https://github.com/Judoliitto/judokisa-platform/issues/820) |
| State lock in S3 | Passed ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52381235222)): a second deploy at the same time is refused at once |
| Policy pack with the S3 state | Passed (same run as the lock). It needs a JavaScript entry point and its own `package.json` |
| Preview role | Passed, with the lock and the KMS key. A refresh found and repaired a log retention changed by hand ([run](https://github.com/Judoliitto/judokisa-platform/actions/runs/52385449283)). Other resource types may need more read rights for the drift check |
| Offline preview | Partly: works in CI with made-up credentials and the policy pack. Still open: that it makes no network calls to AWS |
| Preview stack time, at most about 10 minutes each way | Partly: 47 seconds to create and 2 min 51 s to delete the probe stack, without a seed |
| Cognito through `@pulumi/aws` | Open: an Essentials user pool with email one-time codes and choice-based sign-in, SES as the sender, and the Lambda triggers (ADR-0004) |
| Lambda Web Adapter | Not used (ADR-0007) |

## Sources (not yet re-checked; to verify in slice 0b)

- [Pulumi state and backends](https://www.pulumi.com/docs/iac/concepts/state-and-backends/)
- [Pulumi AWS provider](https://www.pulumi.com/registry/packages/aws/)
- [Pulumi policy as code](https://www.pulumi.com/docs/iac/using-pulumi/crossguard/)
- [GitHub Actions OpenID Connect with AWS](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services)
- [GitHub Actions concurrency](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs)
