# Reviewing infrastructure changes

Additions to [REVIEW.md](../REVIEW.md) for pull requests that touch infrastructure. The role, the priorities and the form of the result are described there.

**Read first:** [README.md](README.md), the changed resources in full and not only the diff, and [ADR-0008](../specs/adr/0008-infrastructure-as-code-and-ci-cd.md) when the change touches the state, the pipeline or CI's access.

## What to check

- **Access rights:** each role gets only the actions and resources it uses. Look for `*`, for rights to give rights (`iam:PassRole`, `iam:CreateRole`, `iam:UpdateAssumeRolePolicy`), and for who may assume a role. App roles have the permissions boundary. Follow the whole chain: what can someone reach who controls this function, role or workflow?
- **Public exposure:** every address, bucket, function URL and resource policy that is reachable from the internet is meant to be, and is named in the description. API requests still go through the authorization layer (hard rule 1).
- **Stored data:** a change can't delete or replace a database, bucket or user pool. Check renamed resources and changed properties that force a replacement. Both locks on the database stay on. Data stays in the EU, and only production holds real data.
- **Secrets (hard rule 5):** none in code, Pulumi config, function environment variables, stack outputs or workflow files. They are read from Parameter Store at run time.
- **Logs (hard rule 2):** each function has a declared log group that keeps logs for at most 30 days. Workflow logs are public, so they show no property values, account numbers or answers from AWS.
- **Workflows:** a pull request can't get AWS credentials. AWS sign-in happens only in a job with a protected environment. Permissions are the least that work, actions are pinned to a full commit hash, and text from outside, such as a branch name or title, never becomes part of a script.
- **Guardrails:** report any policy, lock, boundary, gate or test that is removed, loosened or given an exception, even when the description explains it.
- **Deploy and recovery:** the order works on an empty stack and on the existing one. A deploy that stops halfway can be run again. The code that is live keeps working while the change goes out.
- **Cost:** a new fixed monthly cost or an unlimited usage cost is named in the description and in [architecture.md §7](../specs/architecture.md#7-cost-guardrails). A new AWS service has a row in [§4](../specs/architecture.md#4-service-mapping).
- **Description:** it says what changes, who gets access, what could be lost, the cost, how to undo it and the expected deploy. The map in [README.md](README.md) matches the code.

## Priorities

| Priority | Examples |
|---|---|
| **P0** | A secret or personal data in a log or in code; a store open to the internet; pull request code that can get AWS credentials; a deploy that deletes or replaces stored data |
| **P1** | A right that reaches clearly more than the change needs; a guardrail weakened without the description saying so; a log group without retention; a deploy that can't be run again after a failure; a function in a VPC or a resource outside the EU without a decision |
| **P2** | A right slightly wider than needed, inside the boundary and without access to data; a missing test for a new rule; a cost not named; an incomplete description or map |
| **P3** | Naming, structure, duplication |

## Significant changes

Only Markus approves and merges these ([AGENTS.md](../AGENTS.md#boundaries) "Boundaries" 3). They get the P1 "Needs Markus: boundary change", even when nothing is wrong with them. A change is significant if it

- gives, widens or moves access rights, or changes who can assume a role;
- makes something reachable from the internet, or changes how it is protected;
- adds, replaces or removes a store of data, or changes its locks, backups or encryption;
- adds an AWS service or a fixed monthly cost;
- changes how deploys work:
  - a new workflow that signs in to AWS, or the triggers, permissions, environments or AWS roles of one;
  - the deploy gate, the order of a deploy's steps, or the Pulumi state;
  - a check that a deploy must pass;
  - removing or loosening a probe test of what AWS must refuse;
  - anything in a workflow that can reach production or real data;
- removes or loosens a policy in `infra/policy/`;
- changes the account setup in `infra/bootstrap/`. Markus also runs it himself.

Other infrastructure changes, such as log settings, tags, tests, stricter policies and other steps in the workflows that sign in to AWS for staging or a trial, follow the normal review.

### Small additions to staging

A new AWS service, a small fixed cost or a new app role follows the normal review when **all** of this holds:

- Markus gave his go-ahead to the brief ([infra skill](../.agents/skills/infra/SKILL.md)) before it was built. The description quotes it with its date, and the change does what the brief says;
- it reaches only staging;
- it opens nothing to the internet, and adds or changes no store of data;
- CI gets no new rights, and `infra/bootstrap/` doesn't change;
- a new app role has the permissions boundary, only an AWS service can assume it, and it reaches only the change's own new resources and log. No existing role gets more rights;
- the change costs at most $5 a month, use included, with the estimate in the description and in [architecture.md §7](../specs/architecture.md#7-cost-guardrails);
- no other bullet of the list above applies. Only two give way, and only this far: the one about access rights, for a new app role that meets the condition here, and the one about a new service or a fixed cost. Any other change to access rights is significant.

The reviewer checks each condition. If one fails or is unclear, the change is significant. A missing quote is enough. The reviewer can't check that the quote is genuine, so an agent that writes one without Markus's words in the chat breaks the boundary.

**This ends** when production's stack exists or staging gets real data, whichever comes first. Until [#820](https://github.com/Judoliitto/judokisa-platform/issues/820) is fixed, whoever controls CI's deploy role can reach the whole database.
