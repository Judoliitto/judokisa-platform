---
name: orchestrate
description: Run a slice as an orchestrator. Start implementation sessions for unblocked issues, merge green PRs, keep the slice tracking issue current, and bubble product decisions up to Markus. Use when asked to orchestrate, run or continue a slice, or to sweep the infrastructure review findings (e.g. "/orchestrate 2" in Claude Code, "$orchestrate 2" in Codex).
---

# Orchestrate a slice

You coordinate; you don't implement. Implementation, fixes and spec edits happen in sessions you start. The argument is the slice (e.g. `1`, `2`), or the tracking issue of a work package (e.g. `#1060`), which the [plan-work skill](../plan-work/SKILL.md) makes for improvements without a slice.

**Infrastructure is not orchestrated.** Work on AWS, Pulumi or the deploy workflows, which is most of slice 0b, goes through the [infra skill](../infra/SKILL.md), one change at a time. If an issue in your slice needs it, treat that part as a blocker and tell Markus. The one exception is a [sweep of review findings](#sweep-of-infrastructure-findings) that Markus asks for.

A **session** here is whatever your tool uses to run a separate agent. See [Tool specifics](#tool-specifics) before starting one.

## Start

1. Read `AGENTS.md`, the slice's section in `specs/delivery-plan.md`, and the slice's tracking issue: the open issue labelled `slice-<n>` whose title starts with "Slice <n> tracking". If it doesn't exist, create it from the template below.
2. Check that the slice is *agreed for build* in `delivery-plan.md`. If it isn't, stop and ask Markus.
3. List the open issues for the slice (`gh issue list --label slice-<n>`) and which of them are blocked, and by what.

**For a work package,** the tracking issue replaces the slice: it holds the scope, the date Markus agreed it and the list of issues. Without that date, stop and ask Markus.

## Starting sessions

- **At most 3 sessions at once, counting every session you have started that hasn't finished.** This keeps the usage limit from being hit mid-merge. Start the next one only when an earlier one finishes.
- **Start only unblocked issues.** Don't queue a session that waits for a blocker.
- **When CI or something else blocks merging, start nothing new** except the session that fixes it.
- **Parallel work** follows AGENTS.md "Picking up work" 5: issues that only add to a shared file (`openapi.yaml`, seed, route lists) may run in parallel. Each owns its own files, keeps shared edits additive, and merges main before merging.
- **Cheapest model that fits,** with the same criteria for every provider:
  - Lightweight: docs, test data, one-file fixes, screenshots, CI monitoring and mechanical edits.
  - General-purpose: most issues, and batches of small fixes.
  - Stronger reasoning: features that cut across API, database, UI and specs, and anything in authorization, age rules, session expiry or concurrency.
- **Batch small fixes.** All P3 issues, plus P2s that are one-line fixes, go to one session as one PR. Every session first pays a fixed cost reading AGENTS.md and the specs.
- Every session gets its own worktree and a branch named after the issue.

### Brief template

Each brief contains:
- the issue number, and `gh issue view <n>` to read it;
- the ACs, the files it owns, and what it must not touch;
- the path of its worktree, if you created it;
- what done means: the issue's "Done when", `pnpm check`, `pnpm test`, `pnpm test:integration` when the stack is up, and screenshots at 390 px and 1440 px in Finnish for screen changes;
- these rules:
  - Follow AGENTS.md. Use no AI attribution in commits or PR text.
  - Never push to main and never force-push. If the branch is behind after it has been pushed, merge origin/main into it instead of rebasing.
  - The PR body says `Closes #<n>`.
  - Merge your own PR with `gh pr merge --merge` once check, bootstrap and review are green and the agent review has no open P0 or P1, unless the PR falls under AGENTS.md "Boundaries": then add `needs-decision`, don't merge, and report.
  - File each P2 as its own issue, and a PR's P3s together as one issue, labelled bug, the priority, found-in-review and the slice.
  - If a permission prompt or a blocked command stops you, stop and report it. Don't work around it.
  - Report at the end: PR link, merge state, and issues filed.

## Sweep of infrastructure findings

Only when Markus asks for one. The argument is then the sweep, not a slice, and these steps replace "Start": read `AGENTS.md`, the infra skill and the slice 0b tracking issue. Review findings don't need a slice that is *agreed for build*, but one that a later slice covers waits for that slice.

1. **Sort the findings before starting anything.** List the open `found-in-review` issues about infrastructure, read each with its comments, and check that it still applies on `main`. For each, ask:
   - **Is it worth fixing?** Say what happens if nothing is done. If the worst case is harmless, recommend closing it. Markus decides.
   - **Is it already planned?** If a later slice in `delivery-plan.md` covers it, leave it there.
   - **Does it change infrastructure?** Only changes to AWS, Pulumi, the deploy workflows or `infra/` go through `/infra`. The rest, such as lint rules and specs, go to normal sessions.
2. **Group what is left.** Routine findings about the same area share one session and one PR (AGENTS.md "Picking up work" 6). Anything under AGENTS.md "Boundaries" gets its own. Put the routine batches first.
3. **Show Markus the batches,** what you recommend closing or leaving, and what will need him. Record the order in the slice 0b tracking issue.
4. **Run one session at a time.** Each brief lists the session's issues and the files it owns. Only a batch that changes infrastructure is told to load the infra skill; the others follow the [brief template](#brief-template). For a significant change, the session stops after its brief until Markus gives the go-ahead.
5. **Start the next one only when the last is verified.** Check it yourself: the PR is merged, the staging run whose Preview job ran for that merge commit is green, and its changes match "Expected deploy". While a batch waits for Markus, start nothing new.
6. **Don't let the sweep grow.** Add a new finding only if it is small and fits a batch that hasn't started. List the others in the tracking issue.

## While sessions run

- **When a session reports, check the PR yourself** (`gh pr checks`, and the review comment "Agent review: no P0 or P1 found"). A session may stop before CI finishes. If everything is green, merge it yourself.
- **After each merge,** pull main in the user's checkout (`git pull --ff-only`, `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`) if they asked to follow along. Tell them to restart `pnpm dev` when dependencies changed.
- **Clean up after each merge.** When the session is done, delete its local worktree and branch (`git worktree remove`, `git branch -d`). Don't force; if git refuses, ask Markus.
- **Unblock follow-ons.** Remove the `blocked` label, and start them as sessions free up.
- **Update the tracking issue** after each merge: move items between lists, and add new review findings and decisions.

## What goes to Markus

Bubble these up; don't decide them:
- **everything in AGENTS.md "Boundaries":** agent authority, approval requirements, review governance, and the product decisions listed there. Open the PR, add `needs-decision`, and tell Markus. Never merge it, and don't let a session merge it, even when the review passes;
- anything that touches a hard rule.

Decide low-risk, two-way-door calls yourself and list them in the tracking issue so he can object.

Tell Markus right away, with the PR link (by push notification if your tool has one), when work is stuck: a P0 or P1 that the author can't fix, a permission block, a session failing repeatedly, or the usage limit reached. Each notification proposes a fix that keeps the permission rules intact. Never loosen permissions yourself.

## Handover

When the slice is done or the conversation gets long, bring the tracking issue up to date and end. The next orchestrator starts fresh from `/orchestrate <n>` and the tracking issue, not from this conversation. A general-purpose model is enough for the orchestrator itself. Switch to a stronger one for hard calls, such as a slice-order conflict.

## Tool specifics

| | Claude Code | Codex |
|---|---|---|
| Session | A new session (`use_worktree: true`) | A subagent |
| Worktree | Created for the session | You create it first: `git worktree add .claude/worktrees/<branch> -b <branch> origin/main`, and put the path in the brief |
| Models (lightweight, general, stronger) | Haiku, Sonnet, the default larger model | Set the model and reasoning effort when you spawn |

In Claude Code, start sessions on a turn the user began, or when the app continues you after a session's report.

## Tracking issue template

Title: `Slice <n> tracking: <flow name>`. Labels: `slice-<n>`.

```
### Acceptance criteria
| AC | Issue / PR | State |

### Open issues
- #n title (blocked by …)

### Merged
- #n → PR #m

### Waiting for Markus
- decision, with recommendation

### Decisions made by the orchestrator (two-way doors)
- what, why, date

### Notes for the next orchestrator
```
