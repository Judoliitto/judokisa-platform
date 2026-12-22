---
name: orchestrate
description: Run a slice as an orchestrator. Start implementation sessions for unblocked issues, merge green PRs, keep the slice tracking issue current, and bubble product decisions up to Markus. Use when asked to orchestrate, run or continue a slice (e.g. "/orchestrate 2").
---

# Orchestrate a slice

You coordinate; you don't implement. Implementation, fixes and spec edits happen in sessions you start. The argument is the slice (e.g. `1`, `2`, `0b`).

## Start

1. Read `AGENTS.md`, the slice's section in `specs/delivery-plan.md`, and the slice's tracking issue: the open issue labelled `slice-<n>` whose title starts with "Slice <n> tracking". If it doesn't exist, create it from the template below.
2. Check that the slice is *agreed for build* in `delivery-plan.md`. If it isn't, stop and ask Markus.
3. List the open issues for the slice (`gh issue list --label slice-<n>`) and which of them are blocked, and by what.

## Starting sessions

- **Start everything that can run.** Sessions can only be started on a turn the user began. On such a turn, start every unblocked issue, and also start sessions for blocked ones with a brief that says to wait in a background loop until the blocker's issue closes.
- **At most 3 sessions working at once,** so the 5-hour usage window isn't hit mid-merge. Waiting sessions don't count.
- **Parallel work** follows AGENTS.md "Picking up work" 5: issues that only add to a shared file (`openapi.yaml`, seed, route lists) may run in parallel. Each owns its own files, keeps shared edits additive, and merges main before merging.
- **Cheapest model that fits:**
  - Haiku: docs, test data, one-file fixes.
  - Sonnet: most issues, and batches of small fixes.
  - The default (larger) model: features that cut across API, database, UI and specs.
- **Batch small fixes.** All P3 issues, plus P2s that are one-line fixes, go to one session as one PR. Every session first pays a fixed cost reading AGENTS.md and the specs.
- Every session gets its own worktree (`use_worktree: true`) and a branch named after the issue.

### Brief template

Each brief contains:
- the issue number, and `gh issue view <n>` to read it;
- the ACs, the files it owns, and what it must not touch;
- what blocks it, and how to wait (a background until-loop on `gh issue view <blocker> --json state`, not foreground polling);
- what done means: the issue's "Done when", `pnpm check`, `pnpm test`, `pnpm test:integration` when the stack is up, and screenshots at 390 px and 1440 px in Finnish for screen changes;
- these rules:
  - Follow AGENTS.md. Use no AI attribution in commits or PR text.
  - Never push to main and never force-push. If the branch is behind after it has been pushed, merge origin/main into it instead of rebasing.
  - The PR body says `Closes #<n>`.
  - Merge your own PR with `gh pr merge --merge` once check, bootstrap and review are green and the agent review has no open P0 or P1, unless the PR falls under AGENTS.md "Boundaries": then add `needs-decision`, don't merge, and report.
  - File each P2 as its own issue, and a PR's P3s together as one issue, labelled bug, the priority, found-in-review and the slice.
  - If a permission prompt or a blocked command stops you, stop and report it. Don't work around it.
  - Report at the end: PR link, merge state, and issues filed.

## While sessions run

- **When a session reports, check the PR yourself** (`gh pr checks`, and the review comment "Agent review: no P0 or P1 found"). A session may stop before CI finishes. If everything is green, merge it yourself.
- **After each merge,** pull main in the user's checkout (`git pull --ff-only`, `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`) if they asked to follow along. Tell them to restart `pnpm dev` when dependencies changed.
- **Clean up after each merge.** Once the PR shows as merged and its session has reported and has nothing left to do, delete its local worktree and branch from the user's checkout:
  1. Stop any dev server or watcher the session left running in the worktree.
  2. `git fetch origin`, then `git worktree remove <path>`. Never use `--force`: if git refuses, look at what is uncommitted and ask Markus.
  3. `git branch -d <branch>`. If git says it isn't merged, check that the PR merged at the branch's last commit before using `-D`. Otherwise keep the branch and tell Markus.

  Leave worktrees and branches alone when their PR is open or their session is still working. A branch with no commits looks merged to git but may be waiting to start.
- **Unblock follow-ons.** Remove the `blocked` label, and tell waiting sessions their blocker merged.
- **Update the tracking issue** after each merge: move items between lists, and add new review findings and decisions.

## What goes to Markus

Bubble these up; don't decide them:
- **everything in AGENTS.md "Boundaries":** agent authority, approval requirements, review governance, and the product decisions listed there. Open the PR, add `needs-decision`, and tell Markus. Never merge it, and don't let a session merge it, even when the review passes;
- anything that touches a hard rule.

Decide low-risk, two-way-door calls yourself and list them in the tracking issue so he can object.

Send a push notification with the PR link when work is stuck: a P0 or P1 that the author can't fix, a permission block, a session failing repeatedly, or the usage limit reached. Each notification proposes a fix that keeps the permission rules intact. Never loosen permissions yourself.

## Handover

When the slice is done or the conversation gets long, bring the tracking issue up to date and end. The next orchestrator starts fresh from `/orchestrate <n>` and the tracking issue, not from this conversation. The orchestrator itself can run on Sonnet. Switch to a larger model for hard calls, such as a slice-order conflict.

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
