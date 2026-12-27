# ADR-0008: Infrastructure as code and CI/CD

| | |
|---|---|
| **Status** | Accepted (19.12.2026): Pulumi in TypeScript, with state kept in an S3 bucket in each AWS account; GitHub Actions with OpenID Connect sign-in to AWS. State locking is verified in slice 0 |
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

- **One Pulumi project** in `infra/`, with one stack per environment: `pr-<number>`, `staging` and `production`.
- **State in S3, inside the account it describes.** Each AWS account has its own state bucket, with versioning and encryption on, no public access, and access only for that account's deploy role. Production's state never leaves the production account.
- **No Pulumi Cloud.** It is a paid service for teams, and keeping state in our own EU accounts avoids another processor.
- **Two deploys of one stack never run at once.** A GitHub Actions `concurrency` group per stack queues them, whatever the backend does. Slice 0 verifies the S3 backend's own stack locking. If it is missing or unreliable, the concurrency group is the guard, and manual deploys outside CI are not allowed for staging and production.
- **No secrets in Pulumi config.** Application secrets live in SSM Parameter Store and are read at run time (hard rule 5). The stack's secrets provider is AWS KMS, used only for values Pulumi generates itself (one key per account, a small fixed cost to add to architecture.md §7).

### CI/CD on GitHub Actions

| Step (operations.md §5.1) | Workflow job |
|---|---|
| 1. Checks | Lint, type check, tests and spec check on every push. `pulumi preview` for staging is posted to the job summary when `infra/` changes |
| 2. PR sandbox | On explicit request, pin the PR revision and verify that checks and a `pulumi preview` for that revision and target stack pass. Run `pulumi up` on `pr-<number>`, seed from sample-data.md, and post the link and deployed revision on the PR. On close: `pulumi destroy` and `pulumi stack rm`. A nightly job removes preview stacks whose PR is closed |
| 4. Staging | On merge to `main`: migrations, `pulumi up`, smoke tests |
| 5. Production | On a release tag, after a Maintainer's approval in a GitHub *environment*: migrations, `pulumi up`, smoke tests, automatic rollback of the code on failure |

- **Sign-in to AWS with OpenID Connect.** Each account has a deploy role. Its trust policy is limited to this repository, and production's role only to the protected `production` environment. No stored access keys (architecture.md §6).
- **Third-party actions are pinned** to a full commit hash (operations.md §5.1).
- **Drift check:** a weekly `pulumi preview --refresh` on staging and production alerts on any difference from the code.
- **Infrastructure policy check** (operations.md §6) runs as a Pulumi policy pack in TypeScript at `pulumi preview`. It checks log retention ≤ 30 days, no Lambda in a VPC, EU regions only and no public buckets except the static site.
- **Pinned versions:** the Pulumi CLI and provider versions are pinned, and dependency updates arrive as pull requests.

## Consequences

- Maintainers must know two recovery commands: `pulumi refresh` (read what is actually in AWS) and `pulumi stack export` / `import` (repair the state by hand). A short runbook is added to operations.md when the first stack exists.
- A developer who needs to try AWS-only behaviour can deploy a personal stack `dev-<name>` into the development account. It is optional and never required for everyday work (developer-experience.md).
- The CDK vs Pulumi trial proposed earlier is not needed.

## To verify in slice 0

| Item | Pass when |
|---|---|
| S3 backend stack locking | A second `pulumi up` on the same stack, started while one runs, is refused or waits; otherwise the CI concurrency group is the documented guard |
| Preview stack time | Create plus seed, and destroy, each within about 10 minutes |
| Aurora DSQL | The cluster can be created in eu-north-1 through `@pulumi/aws` |
| Cognito | Can be configured through `@pulumi/aws`: an Essentials user pool with email one-time codes and choice-based sign-in, SES as the sender, and the Lambda triggers (ADR-0004) |
| Lambda Web Adapter | Available and working for both functions in eu-north-1 (ADR-0007) |
| Policy pack | Runs with a self-managed S3 backend in CI |

## Sources (not yet re-checked; to verify in slice 0)

- [Pulumi state and backends](https://www.pulumi.com/docs/iac/concepts/state-and-backends/)
- [Pulumi AWS provider](https://www.pulumi.com/registry/packages/aws/)
- [Pulumi policy as code](https://www.pulumi.com/docs/iac/using-pulumi/crossguard/)
- [GitHub Actions OpenID Connect with AWS](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services)
- [GitHub Actions concurrency](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs)
