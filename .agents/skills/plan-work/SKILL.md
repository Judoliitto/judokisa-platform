---
name: plan-work
description: Plan work that is larger than one issue with Markus, from an idea to an agreed plan, issues and a tracking issue. Use for a new slice or sub-slice, for replanning one, and for improvements without a slice, such as performance, accessibility or a cleanup (e.g. "/plan-work slice 9c", "/plan-work site performance" in Claude Code, "$plan-work slice 9c" in Codex). It plans and doesn't build; use orchestrate or task for that.
---

# Plan a piece of work

The argument is a slice, a topic or an idea. The result is a plan that Markus has agreed, with issues and a tracking issue that another session can build from without this conversation.

**This is a conversation, in rounds.** Markus decides scope and behaviour; you bring the facts, the options and a recommendation. Build nothing, and create no issues before the plan is agreed.

## 1. Find out what exists

Before the first question, read:
- the requirements and specs of the area, and its rows and "Later" list in `specs/delivery-plan.md`;
- its open questions and decisions, and the open issues about it (`gh issue list --search`);
- the code, far enough to say what is already built.

**For an improvement, measure first.** Find the target in the specs (for performance, requirements §7) and where we are now, with numbers and how you got them. While planning, a quick baseline is enough: a few read-only runs of the main cases, with what you couldn't measure. If the measurement is worth repeating, the first issue makes it repeatable. If you can't get even a quick baseline, the first issue is to measure, and the rest of the plan waits for its result. Don't plan fixes for causes that nobody has confirmed: make finding the cause an issue or a spike.

## 2. Choose the form

Recommend one in the first round, and say why:

| Form | When | Where the plan lives |
|---|---|---|
| **Slice** | A new user flow that works end to end | `delivery-plan.md`, with ACs |
| **Sub-slice** (`9c`) | It extends or follows a slice, or a slice is too large to agree at once | `delivery-plan.md`, with ACs |
| **Work package** | It makes something better without changing what users can do or any rule: performance, refactoring, tests, tooling | The tracking issue, with a measurable goal |
| **One issue** | It fits one session | The issue. Stop here and suggest `/task` |

A work package that turns out to need a new rule, a changed requirement or an AC is split: that part becomes a sub-slice. Another spec change that the work needs, such as a cache time or when a check runs, is an issue of its own in the package, and the issues that depend on it wait for it. If Markus has to approve it, its pull request gets `needs-decision`, not the issue. Infrastructure changes may be planned in any form, but each is built with the [infra skill](../infra/SKILL.md).

## 3. Agree the scope, in rounds

**First round, in one message:**
- the goal in one sentence, and who notices when it is done;
- what exists and what is missing, in a few lines;
- the form, and what is in, out and for later. Prefer the smallest scope that is useful by itself;
- numbered questions, each with your recommendation, so that "1 yes, 2 no" is an answer. Ask only what changes the plan and the repository doesn't answer. Explain a term the first time.

**Later rounds** contain only what changed and what is still open. Record each answer as you go. When Markus doesn't know, keep it as an open question with a working assumption.

For a work package, the last round shows the text of the tracking issue and the list of issues, so that one "yes" agrees both the plan and the text.

**Before the plan is final, check:**
- **Dependencies:** what it waits for, and what waits for it.
- **One-way doors:** data that gets stored, a public address or API, personal data, cost. Point these out.
- **Unknowns:** plan a short spike with one question to answer, before the work that depends on it.
- **Sample data:** whether `sample-data.md` can show the flow. If not, that is an early issue.

## 4. Mock the screens

For a slice with new or changed screens, make an interactive HTML mockup: `specs/design/<name>-mockup.html`, like the others there. Markus clicks through the whole flow before the ACs are final, because that is where missing rules show.

- Use the design system's look, Finnish texts and people from `sample-data.md`. Make it work at 390 and 1440 px, with the empty, error and full states.
- Show variants side by side when the choice is real, and recommend one.
- Change it until Markus approves it. Then save the reference screenshots as `specs/design/reference/` has them.

A small change to an existing screen needs only screenshots. No screens, no mock.

## 5. Write it down

**A slice or sub-slice** is one pull request with:
- the feature spec from `specs/_template.md`: rules, ACs, operations and permissions;
- its row and section in `delivery-plan.md`: outcome, ACs, what is left out, order and dependencies. When the file is past about 500 lines, shorten the sections of delivered slices;
- answers moved to the decision log, and new open questions;
- the mockup.

Run `pnpm check`. Add `needs-decision`, and list in the description what Markus approves. When Markus agrees the plan in the chat, add the date as *agreed for build* to the same pull request. Markus merges it, and the merge is the agreement.

**A work package** needs no pull request. Its plan is the tracking issue, whose text Markus agreed in the last round. Record the date there.

## 6. Create the issues

Only after the merge, or the agreement for a work package. Then go on without asking.

**Split the work so that each issue:**
- fits one session and one pull request, and can be read without this conversation;
- owns its files. Separate API and screen work when both are large, and put shared parts (`packages/ui`, schema, sample data) first;
- leaves `main` working. A link never leads to a page that doesn't exist yet;
- has the fields of `.github/ISSUE_TEMPLATE/task.yml`, with the ACs it completes, `Blocked by` and what is out of scope.

For a work package, write "None (work package)" for the slice, and "None" for the UX flow and the ACs when there are none. Each issue says what it should improve, and by how much or how we will see it. Order by effect for the effort. Measure again after each, and stop when the goal is met.

**Labels:** `slice-<n>` for a slice, and create it if it's missing. Issues of a work package have no slice label: their first line is `Part of #<tracking issue>`. Add `blocked` where it applies. Link issues that already exist instead of copying them.

**The tracking issue:** use the template in the [orchestrate skill](../orchestrate/SKILL.md#tracking-issue-template). For a work package the title is `<Topic> tracking`, and the table of ACs is replaced by:

```
Agreed by Markus on <date>.
**Goal:** <measure>, from <baseline> to <target>, measured with <how>
**Not included:** …

| Issue | Expected effect | Result |
```

Add the build order, and which issues can run at the same time.

**The tracking issue and its issues refer to each other.** Write all the texts first, with a name in place of each number. Create the issues, then replace the names with the real numbers, and check that no name is left.

## 7. Hand over

Report in at most about 8 lines: what was agreed, links to the plan and the tracking issue, the first issues to build, and what still waits for Markus. Recommend how to build it: `/orchestrate <slice or tracking issue>` for several issues, `/task <n>` one at a time, `/infra <n>` for infrastructure.

Clean up the worktree and branch you made. Don't start building in this session: a fresh one costs less.
