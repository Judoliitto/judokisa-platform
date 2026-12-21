# AGENTS.md

Instructions for every coding agent (and human) working in this repository. Tool-neutral: `CLAUDE.md` only points here.

## What this is

Judokisa is the Finnish Judo Federation's competition site (judokisa.fi): competition calendar, registrations (self, guardian for a child, coach for a club), referee recruitment, real-time results from JudoShiai, video, info pages and competitor records. Open source, built by volunteers with AI-assisted development, on serverless AWS in the EU with low fixed costs.

Everything that says what to build lives in `specs/`; code is added in its own folders next to it as it is built.

## Read first

| File | Use it for |
|---|---|
| [specs/requirements/](specs/requirements/README.md) | What and why. Source of truth for intent |
| [specs/README.md](specs/README.md) | Index of specs, conventions, IDs, glossary |
| [specs/permissions.yaml](specs/permissions.yaml) | Who may do what. Authorization tests are generated from it |
| [specs/open-questions.md](specs/open-questions.md) | Unconfirmed domain rules. Build the *working assumption* until answered |
| [specs/ux-brief.md](specs/ux-brief.md) | Personas, design principles, flows F1–F10 |
| [specs/sample-data.md](specs/sample-data.md) | The only allowed source of test and seed data |
| [specs/design-system.md](specs/design-system.md) | Tokens, components and styling rules. Read before building any screen |
| [specs/delivery-plan.md](specs/delivery-plan.md) | Slices in build order, each defined by acceptance criteria IDs |

Build only from specs with status **Approved**, or a Draft that the product owner has agreed to. A slice marked *agreed for build* in `delivery-plan.md` counts as that agreement, for its listed acceptance criteria only.

## Working agreement

- **Recommend, don't decide.** Product and domain decisions belong to the product owner (Markus). Present options with a recommendation. Ask sharp questions when something is unclear.
- **Never guess a domain rule silently.** If the specs and requirements don't answer it, add it to `open-questions.md` with a proposed working assumption and say so.
- **Work in small steps.** One area at a time; show what changed. Agents may commit changes, push branches and create pull requests autonomously. They may merge after the required review approves the change and all required checks pass, provided the change has no major impact on specifications or requirements and is not one of the changes listed under "Boundaries". Changes with a major impact on specifications or requirements require Markus's approval before merging.
- **No AI attribution in git.** Commit messages and pull request descriptions contain no `Co-Authored-By` lines for AI tools, no session links (e.g. `Claude-Session:`) and no "Generated with" footers.
- **Languages:** requirements, specs, code and commit messages in English. The UI is Finnish (default) and English only — no Swedish. Federation-facing material is in Finnish.

## Model selection and context use

These guidelines apply to every agent and provider. When choosing a model for a session or an already authorized task, use the least costly model that can reliably handle the hardest part of the work. Judge capability by the task, available tools and reasoning needed. Model names and prices vary across providers.

- **Routine work** such as filing agreed tickets, capturing screenshots, monitoring checks and making mechanical edits usually fits a lightweight model. Use scripts for repeatable steps.
- **Bounded implementation** such as wiring an existing UI component or adding tests for a clear rule usually fits a general-purpose model.
- **Complex or high-impact work** such as authorization, session expiry, age and guardian rules, concurrent writes and fixes spanning several layers calls for stronger reasoning. Reassess when a routine task reveals a harder problem.
- **Review** follows the independent reviewer and model-grade requirements in "Review" below. These guidelines grant no additional authority to delegate, change models or merge. If the tool fixes the current model, apply the context guidance regardless.

Keep the context focused throughout the task:

- Read the required instructions and specs. Locate relevant sections with targeted searches, then read the surrounding code and rules needed for correctness. Reuse earlier findings and re-read when the source changes or context is missing.
- Run all required checks. Capture verbose output locally and surface a short summary, failed assertions and relevant diagnostic lines. Expand only as needed. Keep secrets and personal data out of logs and handoffs.
- Monitor CI with a watcher or completion event when available. Report changes in status and actionable failures. Avoid repeating full logs, diffs and unchanged status tables.
- At a handoff, point to the issue and PR, current branch and commit, verified results, open decisions and next step. A fresh session checks live repository and issue state before resuming. Use the existing issue or tracker for durable progress.

## Boundaries

Some changes are never merged by an agent, however small, and whatever the review says. The agent opens the PR, adds the `needs-decision` label, and tells Markus. **Markus approves and merges it himself.**

1. **Agent authority, approval requirements and review governance:** anything that changes what agents may do on their own, what needs whose approval, or how changes are reviewed and merged. That includes:
   - this file's "Working agreement", "Boundaries" and "Review" sections;
   - `REVIEW.md` and `.github/workflows/agent-review.yml`;
   - checked-in agent settings and skills (`.claude/`);
   - CI checks or branch rules that gate merging.
2. **Product decisions:** `delivery-plan.md` scope or order, `permissions.yaml` grants, and answers in `open-questions.md`.

A PR that mixes one of these with other work is split, and only the other part may merge on its own. Splitting a change out doesn't move it out of these boundaries.

## Picking up work

Scope lives in the repo, the work itself in GitHub, and "done" in the tests:

| Question | Where the answer is |
|---|---|
| What is built, in what order, and what is left out? | `specs/delivery-plan.md`: slices defined by AC IDs |
| Who is doing what, and what is next? | GitHub issues and the project board |
| What is done? | Tests named after AC IDs, passing in CI; the per-slice progress report |

1. **Take an issue from the current slice** that is open, unassigned and not blocked. Assign it to yourself (or add the `in progress` label) before starting, and work on a branch named after it, e.g. `12-calendar-list`.
2. **One issue = one pull request = one thin vertical piece** (API, authorization, screen and tests for a few ACs), small enough for one session. Split it if it isn't.
3. **Each issue names:**
   - its slice;
   - the AC IDs it makes pass;
   - the files or areas it touches;
   - what blocks it (`blocked by #n`);
   - what is out of scope.
4. **Stay inside the listed ACs.** Something missing or unclear gets a comment on the issue, or a new issue. Domain questions go to `open-questions.md` with a working assumption, which you then build.
5. **Parallel work:** run in parallel only on issues that change different files, each in its own branch or worktree. If two issues need to change the same file, the second is `blocked by` the first. Shared files that both only add to (such as `specs/api/openapi.yaml`, the seed, or a route list) don't block: each issue keeps its edits there additive, and merges the latest main into its branch and re-runs the checks before merging.
6. **Batch small fixes:** P3 findings, and P2s that are one-line fixes, are fixed together in one branch and one PR, not one PR each: the one exception to item 2. The PR lists every issue it closes.
7. **What you learn goes into the repo in the same PR:** a spec fix, an open question, or an ADR result (slice-0 verifications). Don't keep it in a side note or a progress file.
8. **Done:** the issue's ACs pass in CI and the Definition of done below holds. The PR says `Closes #n`. Changes to scope or order go to `delivery-plan.md` through a PR that Markus reviews.

Labels: `slice-0a`, `slice-0b`, `slice-1` … `slice-5`, `in progress`, `blocked`, `needs-decision` (waiting for Markus), and for bugs `bug`, `P0`–`P3`, `found-in-review`.

## Review

Every pull request is reviewed by an agent; no human review is required. The workflow `.github/workflows/agent-review.yml` runs it, following `REVIEW.md`.

- **The reviewer is a different agent from the author:** a separate session that did not write the change. It gets the diff, the linked issue and the specs it cites, not the author's reasoning.
- **The reviewer's model is of the same grade as the author's, or higher.** It is never a smaller or cheaper model.
- **The reviewer looks for P0 and P1 bugs** (table below), checking the change against the issue's ACs, the business rules they verify and the hard rules. It does not spend effort on style.
- **A PR that changes the review workflow** can't be reviewed by it: the review action refuses to run a changed copy of itself. The check stays red with "Agent review skipped (expected)", and Markus decides on merging after checking it against `REVIEW.md`.
- **P0 or P1 found:** the PR does not merge. The author fixes it, and the reviewer checks the fix.
- **P2 or P3 found:** the PR may merge. Each P2 gets its own GitHub issue, labelled `bug`, its priority, `found-in-review` and the slice. A PR's P3 findings may share one issue. Each issue links the PR and names the file and the spec ID involved.

| Priority | Meaning | Examples | Merge |
|---|---|---|---|
| **P0** | Breaks a hard rule, loses or corrupts data, opens a security hole, or stops a core flow | An endpoint without the authorization check; a name or email in a log; an age or guardian rule bypassed; a secret committed; a migration that drops data; sign-in or registration broken | Blocked |
| **P1** | A listed AC or business rule is wrong, users see or store wrong data, a flow can't be completed with a keyboard or screen reader, or a screen breaks a UX brief §3 principle | Wrong capacity count; wrong contact details on an entry; a wrong deadline because of the time zone; a missing Finnish text on a required screen | Blocked |
| **P2** | Wrong behaviour that has a workaround or appears only in an edge case not covered by an AC; a minor accessibility or performance problem; a screen that differs from the prototype without a reason given in the PR | A confusing error message; a slow but working list; a focus order that is awkward but usable | Allowed; issue |
| **P3** | Cosmetic issues, code quality, naming, small refactors | Duplicated helper, unclear name, spacing | Allowed; issue |

When unsure between two priorities, the reviewer picks the higher one. Product decisions still go to Markus: changes to `delivery-plan.md`, `permissions.yaml` grants and the answers in `open-questions.md`.

## Building UI

- **Before building a screen,** read:
  - `specs/design-system.md`;
  - the screen's flow in `specs/ux-brief.md`;
  - the matching prototype screen in `specs/design/`, and its reference screenshot.
- **Use only `packages/ui`:**
  - its tokens and components;
  - no colour literals, fonts, arbitrary sizes or raw `button`/`input` elements in feature code (CI lint enforces this).
- **A missing token or component** is added to `packages/ui` and to design-system.md in the same PR, never built inline in a screen.
- **The PR attaches screenshots** of changed screens at 390 px and 1440 px, in Finnish. If the screen differs from the prototype, the PR says why.
- **When the prototype and a spec disagree,** follow the spec, and add the difference to `open-questions.md`.

## Licences and contributions

Code is EUPL-1.2 ([LICENSE](LICENSE)); documents are CC BY 4.0 ([LICENSE-docs](LICENSE-docs)).

- **Contributions are made under the project's licences** (inbound = outbound). No sign-off or contributor agreement is required.
- **Dependencies must pass `pnpm licence-check`.** The policy, by licence category and by whether the code ships, is in [specs/developer-experience.md §5.7](specs/developer-experience.md#57-dependency-licences).
- **Never copy code from elsewhere** unless its licence allows it; record where it came from in the commit message.

## Hard rules

These are never traded off for speed. A change that breaks one is not done.

1. **Every endpoint goes through the authorization layer.** Every API operation declares `x-permission: <action id>` from `specs/permissions.yaml`, and the check runs in the backend, in one place, for every client — Judokisa's own frontend, external apps and JudoShiai alike. No endpoint is "internal" or exempt.
2. **No personal data in logs.** Logs, error reports and traces refer to records by identifier only: no names, emails, phone numbers, dates of birth, addresses or tokens.
3. **Test data only from `sample-data.md`.** Real clubs, made-up people. Never use or copy real people's data into code, tests, fixtures, seeds, screenshots or issues.
4. **Age and guardian rules can't be bypassed.** Under 13 the guardian acts; 13–17 the guardian stays involved; at 18 guardian rights end automatically. Thresholds use the exact date of birth (category eligibility uses birth year). Pending or rejected delegations give no access. No flag, role or shortcut skips these checks.
5. **No secrets in code.** Not in source, config, tests, Docker layers, CI files or logs. Use the secret store; mask secrets in CI output.

## Technical conventions

From the accepted ADRs in `specs/adr/`; see `specs/architecture.md` for the full picture.

- **Cloud:** AWS, region eu-north-1. Use only the services listed in architecture.md §4; adding one needs a reason there. No VPC for Lambda (avoids NAT Gateway cost).
- **Database SQL subset (ADR-0003):** schema and queries use only features that both Aurora DSQL and ordinary PostgreSQL support — no triggers, extensions, stored procedures or sequences. IDs are time-ordered UUIDs. Every write transaction runs in a retry wrapper and is idempotent. Batch large jobs under 10,000 changed rows per transaction. One DDL statement per migration step.
- **Identity (ADR-0004):** Cognito proves who signed in; it never decides what they may do. Everything refers to Judokisa's own account ID, never the Cognito user ID or the email address. Link sign-in methods only on a verified email.

## Compatibility

- **Until production** (the first real competition on Judokisa): breaking changes are allowed in the data model, API and URLs. Prefer the simplest correct design; don't add compatibility shims. Dev and beta data can be wiped and re-seeded.
- **After production:** changes are backwards compatible — versioned public API, forward-only database migrations, old addresses keep working or redirect.
- Spec IDs (`BR-`, `AC-`, `NTF-`, permission actions) are stable from the start: never renumber or reuse them.

## Writing specs

- Use [specs/_template.md](specs/_template.md); keep each file under ~500 lines.
- Give every business rule and acceptance criterion a stable ID (see specs/README.md) and link it to the requirements section it comes from.
- Acceptance criteria are Given / When / Then and become tests named after their ID.
- When a spec changes a permission, update `specs/permissions.yaml` in the same change.

## Commands

Needs Node.js 24 or newer (`.node-version`) and pnpm (`npm install -g pnpm`; the `packageManager` field pins the version). Use `pnpm bootstrap`, not `pnpm setup`: `setup` is pnpm's own command.

| Command | What it does |
|---|---|
| `pnpm install` | Installs dependencies |
| `pnpm check` | Everything CI's first job runs: type check, lint, format check, spec check, SQL subset lint, secret scanning, licence check and translations check. A change that fails it is not done |
| `pnpm format` | Formats the code with Prettier |
| `pnpm specs` | Spec check only (`python3 scripts/check-specs.py`): links, IDs, questions, permissions, API tables, index. Run it after every change under `specs/` |
| `pnpm licence-check` | Lists any dependency whose licence the policy in developer-experience.md §5.7 doesn't allow; agreed exceptions live in `tools/licence-exceptions.json` |
| `pnpm translations` | Translations check: every UI text key has Finnish and English, with the same placeholders, and every key the code uses exists |
| `pnpm bootstrap` | Takes a fresh clone to a running local stack: checks versions, installs, generates `.env.local`, starts PostgreSQL and Mailpit. Needs a container runtime (Docker, OrbStack or Podman). Safe to run again |
| `pnpm dev` | Starts every workspace package that has a `dev` script and prints the local addresses and debugger ports |
| `pnpm stack:down` | Stops the local containers (`--volumes` also deletes the local data) |
| `pnpm db:migrate` | Applies new migrations from `packages/db/migrations` (one DDL statement per file) |
| `pnpm db:seed` | Loads `packages/db/seed` (data copied from sample-data.md); refused in staging and production |
| `pnpm db:reset` | Drops the local tables, migrates and seeds again: the fix for schema drift between branches. Local only |
| `pnpm sql-lint` | SQL subset lint for migrations (ADR-0003); part of `pnpm check` |
| `pnpm test` | Unit tests; no database needed |
| `pnpm test:integration` | Tests against the local stack's PostgreSQL, each in a throw-away database (run `pnpm bootstrap` first) |
| `pnpm test:e2e` | Browser tests of the public pages against the running local stack (run `pnpm dev` first); add a new public page to `tools/e2e/routes.mjs` ([README](tools/e2e/README.md)) |

More are added as the code grows (local stack, tests, generated authorization tests, OpenAPI contract tests, accessibility tests); see developer-experience.md §5.1.

## Definition of done

A change is done when:
- it implements an Approved spec (or an agreed Draft), and the spec is updated if the implementation taught us something;
- acceptance criteria it touches have passing tests; authorization tests generated from `permissions.yaml` pass;
- every new endpoint has `x-permission` and is in `specs/api/openapi.yaml`;
- UI changes meet WCAG 2.2 AA (automated checks pass; keyboard and screen reader usable) and have Finnish and English texts;
- the hard rules above hold;
- CI is green, and the review agent has found no open P0 or P1 bug (see "Review").
