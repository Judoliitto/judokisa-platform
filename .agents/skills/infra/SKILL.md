---
name: infra
description: Take one infrastructure change from issue to a verified deploy, with a brief for Markus before building and a report after. Use for work on AWS, Pulumi, the deploy workflows or anything in infra/, or when asked to continue the cloud slice (e.g. "/infra 920" in Claude Code, "$infra 920" in Codex). For application work, use orchestrate instead.
---

# Build one infrastructure change

You build the change yourself, in this session. The argument is the issue number. Without one, propose the next unblocked issue from the tracking issue and wait for Markus's choice.

**One change at a time, all the way to a verified deploy.** Checks on a pull request run offline. The first comparison with the real environment comes after the merge, and two quick merges can go out as one deploy. So merged isn't done, and the next change starts only when this one is verified. Reading, research and review may run in parallel; building and deploying may not.

## 1. Start

1. Read `AGENTS.md`, the issue, its row in `specs/delivery-plan.md` (usually slice 0b), `infra/README.md` and `infra/REVIEW.md`. Read ADR-0008 when the change touches the state, the pipeline or CI's access.
2. Read the tracking issue: the open issue whose title starts with "Slice 0b tracking".
3. Check that the way is clear. Stop and tell Markus if:
   - the need isn't *agreed for build*;
   - another infrastructure pull request is open: `gh pr list --json number,title,files`, and look for `infra/` and the deploy workflows. One that changes only documentation doesn't block;
   - the last run of Deploy staging that reached its Preview job failed. Fixing that comes first.
4. Claim the issue, and work in a worktree of your own on a branch from the latest `main`.

## 2. Brief Markus before building

Write the brief in the chat, in plain language and at most about 15 lines. Explain an AWS term the first time it appears.

```
**What changes:** resources added, changed or removed, and why
**Main choice:** what you recommend, the best alternative, and why not that
**Access:** who or what can reach it, and which new rights anyone gets
**Data:** what it stores, and what could be lost
**Cost:** per month when idle and in use, with the source of the estimate
**Undo:** how to go back, and what can't be undone
**Risk:** routine, small staging addition, significant or account setup, and why
**Your part:** what only Markus can do or decide
```

- **Routine:** give the brief and go on.
- **Small staging addition** ([conditions](../../../infra/REVIEW.md#small-additions-to-staging)): wait for Markus's go-ahead, and quote it with its date in the pull request. It covers only what the brief says. If the design, the access or the cost changes while you build, ask again.
- **Significant or account setup** (AGENTS.md "Boundaries" 3): wait for Markus's go-ahead. If the design changes while you build, update the brief and say what changed.

- **No resource changes:** combine Access, Data and Cost in one line.
- **You can't talk to Markus,** for example as a subagent: put the brief in the pull request and in your final report. For anything but a routine change, stop after the brief and report it.

Check AWS and Pulumi facts, such as limits, prices and defaults, from current documentation. Say what you couldn't verify. Try an uncertain service with a throwaway stack first, as `infra/probe` does.

## 3. Build

- **One concern in each pull request.** Separate a new right for CI from the resource that needs it, and a refactoring from a change of behaviour.
- **Turn each new rule into a check:** a policy in `infra/policy` when it holds for every resource of a type, otherwise a test in `infra/test`. Show that breaking the rule fails the check.
- **Try a new or changed policy in the real Pulumi engine too,** not only with mocks. A value that isn't known in a preview turns a rule into advice, and mocks don't show that. Run `pulumi preview` with a local file state and made-up credentials, as the job "Offline preview" in `.github/workflows/aws-probe.yml` does.
- **Only CI deploys.** Never run `pulumi up`, `destroy`, `import` or `state` against a shared stack, and never change AWS with the command line or the console. You get no admin credentials. Pulumi with a local file state and made-up credentials is fine, because it can't reach a shared stack.
- **If Markus must run something,** put it in one command. Say what it does and how to see that it worked.
- **Update the map** in `infra/README.md` ("What runs on staging") in the same pull request, with the [diagrams skill](../diagrams/SKILL.md).
- Run `pnpm infra:check` and `pnpm check`. When the change includes application code, run its tests too.
- Go through `infra/REVIEW.md` against your own diff before you open the pull request.

The pull request description is the brief, brought up to date, plus:
- **Expected deploy:** each resource and whether it is created, updated, replaced or deleted;
- what you tested, and what only the deploy can show.

The repository is public. Leave account numbers, addresses that aren't public and values from the state out of issues, pull requests and logs.

## 4. Merge

| Risk | Who merges |
|---|---|
| Routine | You, when the required checks are green and the review has no open P0 or P1 |
| Small staging addition | You, as for routine, when the description quotes Markus's go-ahead. If the review reports a boundary change, it is significant |
| Significant | Markus. Add `needs-decision`, link the pull request and repeat the Access, Data, Cost and Undo lines |
| Account setup (`infra/bootstrap/`) | Markus merges, and then runs the command in `infra/bootstrap/README.md` |

The review reports a P1 "Needs Markus: boundary change" on the last two. That is expected. Fix every other P0 and P1 first. When unsure about the risk, choose the higher one.

## 5. Verify the deploy

1. Find the run that deployed the merge commit. One merge starts several runs, and the right one can take 5 minutes or more to appear:

   ```sh
   gh run list --workflow deploy-staging.yml --commit <merge commit>
   gh run view <run id> --json jobs --jq '.jobs[] | "\(.name): \(.conclusion)"'
   ```

   The right run is the one whose **Preview** job ran. A green run where Preview and Deploy were skipped proves nothing: the log of "Ready to deploy?" says why it stopped.
2. Compare its log with **Expected deploy**. Report every difference, also when the run is green.
3. Check that the change works and that what must be refused is refused. Prefer a step in the deploy that repeats this every time.
4. If the run fails, start nothing new. Tell Markus what is and isn't in place, then follow `infra/README.md` "When something is wrong". Repair in code. Never loosen a policy, a lock or a right to get a deploy through.

## 6. Report

Tell Markus in at most about 10 lines:
- what now exists, and how it fits with the rest;
- what differed from the brief;
- what was verified and what wasn't, with a link to the run;
- what it costs, if that changed;
- the next change you recommend.

Then bring these up to date:
- **the tracking issue:** state, decisions with dates, the P2 and P3 issues that the review filed, and what waits for Markus. Leave those findings for a later batch, unless a P0 or P1 needs a new review round anyway;
- **the ADR or spec,** if the work taught us something. Record the result, not the story.

End the session there. The next change starts fresh from `/infra` and the tracking issue.

## Model

Use a stronger-reasoning model for access rights, data stores, public endpoints and the deploy pipeline. A general-purpose model is enough for the rest (AGENTS.md "Model selection and context use").
