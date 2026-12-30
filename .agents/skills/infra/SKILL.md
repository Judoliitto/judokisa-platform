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
   - another infrastructure pull request is open;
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
**Risk:** routine, significant or account setup, and why
**Your part:** what only Markus can do or decide
```

- **Routine:** give the brief and go on.
- **Significant or account setup** (AGENTS.md "Boundaries" 3): wait for Markus's go-ahead. If the design changes while you build, update the brief and say what changed.

Check AWS and Pulumi facts, such as limits, prices and defaults, from current documentation. Say what you couldn't verify. Try an uncertain service with a throwaway stack first, as `infra/probe` does.

## 3. Build

- **One concern in each pull request.** Separate a new right for CI from the resource that needs it, and a refactoring from a change of behaviour.
- **Turn each new rule into a check:** a policy in `infra/policy` when it holds for every resource of a type, otherwise a test in `infra/test`. Show that breaking the rule fails the check.
- **Only CI deploys.** Never run `pulumi up`, `destroy`, `import` or `state` against a shared stack, and never change AWS with the command line or the console. You get no admin credentials.
- **If Markus must run something,** put it in one command. Say what it does and how to see that it worked.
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
| Significant | Markus. Add `needs-decision`, link the pull request and repeat the Access, Data, Cost and Undo lines |
| Account setup (`infra/bootstrap/`) | Markus merges, and then runs the command in `infra/bootstrap/README.md` |

The review reports a P1 "Needs Markus: boundary change" on the last two. That is expected. Fix every other P0 and P1 first. When unsure about the risk, choose the higher one.

## 5. Verify the deploy

1. Find the run of Deploy staging for the merge commit. A run that ends at "Ready to deploy?" hasn't deployed: read its log for the reason, and look for the run after it.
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
- **the map** in `infra/README.md` ("What runs on staging"), in the same pull request as the change, with the [diagrams skill](../diagrams/SKILL.md);
- **the tracking issue:** state, decisions with dates, open findings, and what waits for Markus;
- **the ADR or spec,** if the work taught us something. Record the result, not the story.

End the session there. The next change starts fresh from `/infra` and the tracking issue.

## Model

Use a stronger-reasoning model for access rights, data stores, public endpoints and the deploy pipeline. A general-purpose model is enough for the rest (AGENTS.md "Model selection and context use").
