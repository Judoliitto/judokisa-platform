# AGENTS.md

Shared instructions for agents and contributors to Judokisa, the Finnish Judo Federation’s competition site. `CLAUDE.md` points here.

## Read first

For implementation, read the issue, its [delivery slice](specs/delivery-plan.md), listed ACs, business rules and relevant [requirements](specs/requirements/README.md). Build only **Approved** specs or Drafts agreed by Markus. An *agreed for build* slice authorizes only its listed ACs. For screens, see [Building UI](#building-ui). Use the [spec index](specs/README.md) for IDs, conventions and terminology.

Read only the relevant sections of the sources listed for tasks that apply. Running a check or test alone does not require reading the documentation for that area. Consult additional sources as the work requires.

| Task | Required sources |
|---|---|
| API changes, end-to-end feature development or E2E test development | [Backend conventions](specs/backend-conventions.md) |
| API and authorization | [Permissions](specs/permissions.yaml), [authorization](specs/authorization.md), [API conventions](specs/api/conventions.md) and affected [operations](specs/api/openapi.yaml) |
| Database | [Domain model](specs/domain-model.md), [ADR-0003](specs/adr/0003-database.md) and [SQL and write conventions](specs/backend-conventions.md#5-sql) |
| Identity | [ADR-0004](specs/adr/0004-identity-service.md), [account rules](specs/features/identity-accounts.md) and [identity conventions](specs/backend-conventions.md#identity) |
| Infrastructure and AWS services | [Infra skill](.agents/skills/infra/SKILL.md), [infrastructure README](infra/README.md) and [architecture §4](specs/architecture.md#4-service-mapping) |
| Test and seed data | [Sample data](specs/sample-data.md) |
| Documentation | Source requirements and affected specs |
| Review | [Review instructions](REVIEW.md) and the sources they require |

## Working agreement

- Markus owns product and domain decisions. Ask focused questions and recommend an option. If requirements and specs leave a rule unclear, record and disclose a working assumption in [open questions](specs/open-questions.md). Build on that assumption until answered.
- Work in small steps and show changes. Agents may commit, push branches and open PRs autonomously. Merge only with required review approval and all required checks passing. Changes that need Markus’s approval are exactly those listed under [Boundaries](#boundaries); other spec changes follow the normal review.
- No AI attribution, session links or generated footers in commits or PR descriptions.
- English for requirements, specs, code and commits. Finnish (default) and English only for UI. Finnish for federation-facing material.

## Model selection and context use

When model choice is available, use the least costly model that reliably handles the hardest part of the task. Reassess as complexity changes. Apply the same criteria across providers.

- **Lightweight** for agreed tickets, screenshots, CI monitoring and mechanical edits.
- **General-purpose** for bounded implementation and tests of clear rules.
- **Stronger reasoning** for authorization, age rules, session expiry, concurrency and cross-layer fixes.

Follow existing delegation and review restrictions. With any model, read required material, search for relevant sections and reuse findings. Run all checks, capture verbose output locally and report failures and status changes concisely. Prefer CI watchers. Hand off through the issue or PR with revision, results, open decisions and next step. Verify live state when resuming.

## Boundaries

Some changes are never merged by an agent, however small, and whatever the review says. The agent opens the PR, adds the `needs-decision` label, and tells Markus. **Markus approves and merges it himself.**

1. **Agent authority, approval requirements and review governance:** anything that changes what agents may do on their own, what needs whose approval, or how changes are reviewed and merged. That includes:
   - this file's "Working agreement", "Boundaries" and "Review" sections;
   - `REVIEW.md`, `infra/REVIEW.md` and `.github/workflows/agent-review.yml`;
   - checked-in agent settings and skills (`.claude/`, `.agents/`, `.codex/`);
   - CI checks or branch rules that gate merging.
2. **Product decisions:** changes to the requirements (`specs/requirements/`), setting a spec's status to **Approved** (in the spec or the [spec index](specs/README.md)), marking a slice *agreed for build* in `delivery-plan.md` or adding, removing or replacing ACs in an agreed slice, `permissions.yaml` grants, and answers in `open-questions.md`. Agents may otherwise shape the delivery plan: slices, their scope and their order.
3. **Significant infrastructure changes:** a change that
   - gives, widens or moves access rights, or changes who can assume a role;
   - makes something reachable from the internet, or changes how it is protected;
   - adds, replaces or removes a store of data, or changes its locks, backups or encryption;
   - adds an AWS service or a fixed monthly cost;
   - changes how deploys work: the workflows that sign in to AWS, the deploy gate or the Pulumi state;
   - removes or loosens a policy in `infra/policy/`;
   - changes the account setup in `infra/bootstrap/`. Markus also runs it himself.

   Other infrastructure changes, such as log settings, tags, tests and stricter policies, follow the normal review.

A PR that mixes one of these with other work is split, and only the other part may merge on its own. Splitting a change out doesn't move it out of these boundaries.

## Picking up work

1. Claim an open, unassigned, unblocked GitHub issue from the current slice before starting. Assign yourself or label it `in progress`. Name the branch after the issue.
2. One issue per PR. Deliver one vertical piece including authorization and tests. Split work larger than one session.
3. Each issue names its slice, AC IDs, affected areas, dependencies (`blocked by #n`) and exclusions.
4. Stay within those ACs. Comment or file an issue for gaps. Record lessons in the same PR as spec fixes, open questions or ADR results.
5. Run parallel issues in separate branches or worktrees only for disjoint files. Otherwise block the second on the first. For additive-only shared edits, each branch must merge latest main and rerun checks before merging.
6. Batch P3 and one-line P2 fixes in one branch and PR, the sole exception to item 2.
7. Every PR includes `Closes #n` for each issue it delivers. Track assignments on GitHub and check slice progress in the CI test logs as described in the [delivery plan](specs/delivery-plan.md#4-progress). Scope or order changes go through a delivery-plan PR.

Labels: `slice-0a`, `slice-0b`, `slice-1` … `slice-5`, `in progress`, `blocked`, `needs-decision` (waiting for Markus), and for bugs `bug`, `P0`–`P3`, `found-in-review`.

## Review

Every PR requires independent agent review via [the workflow](.github/workflows/agent-review.yml) following [REVIEW.md](REVIEW.md). Routine PRs need no human review.

- A separate session that did not author the change reviews the diff, issue and cited specs without the author’s reasoning. Use the same model grade or higher, never a smaller or cheaper model.
- Check ACs, business rules and hard rules. Apply [priorities and follow-up rules](REVIEW.md#priorities). Fix P0/P1 and obtain re-review before merge. Track P2/P3 in issues.
- A changed review workflow cannot review itself. The check stays red with “Agent review skipped (expected)”. Markus checks against `REVIEW.md` and decides.

## Building UI

- Before building, read the [design system](specs/design-system.md), the [UX flow](specs/ux-brief.md), matching [prototype](specs/design/) and [reference screenshot](specs/design/reference/).
- Use only `packages/ui` components and tokens. No raw buttons, inputs, colour literals, fonts or arbitrary sizes in feature code. Add missing components or tokens there and document them in the design system in the same PR.
- Attach Finnish screenshots at 390 and 1440 px. Explain prototype differences. Follow the spec on conflicts and record them in open questions.
- Add public pages to [browser routes](tools/e2e/routes.mjs).

## Licences and contributions

Contributions use [EUPL-1.2](LICENSE) for code and [CC BY 4.0](LICENSE-docs) for documents. No sign-off or contributor agreement required. Copy code only when licensed to do so and credit the source in the commit. Dependencies must pass `pnpm licence-check` under [§5.7](specs/developer-experience.md#57-dependency-licences).

## Hard rules

These are never traded off for speed. A change that breaks one is not done.

1. **Every endpoint goes through the authorization layer.** Every API operation declares `x-permission: <action id>` from `specs/permissions.yaml`, and the check runs in the backend, in one place, for every client — Judokisa's own frontend, external apps and JudoShiai alike. No endpoint is "internal" or exempt.
2. **No personal data in logs.** Logs, error reports and traces refer to records by identifier only: no names, emails, phone numbers, dates of birth, addresses or tokens.
3. **Test data only from `sample-data.md`.** Real clubs, made-up people. Never use or copy real people's data into code, tests, fixtures, seeds, screenshots or issues.
4. **Age and guardian rules can't be bypassed.** Under 13 the guardian acts; 13–17 the guardian stays involved; at 18 guardian rights end automatically. Thresholds use the exact date of birth (category eligibility uses birth year). Pending or rejected delegations give no access. No flag, role or shortcut skips these checks.
5. **No secrets in code.** Not in source, config, tests, Docker layers, CI files or logs. Use the secret store; mask secrets in CI output.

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

Use Node.js 24+ and the pinned pnpm. Start with `pnpm bootstrap`, then `pnpm dev`. Run `pnpm specs` after every specs change. Run `pnpm check` before opening a PR. Use `pnpm test`, `pnpm test:integration` and `pnpm test:e2e` as applicable. See the [command reference](README.md#commands).

## Definition of done

A change is done when:
- it implements an Approved spec (or an agreed Draft), and the spec is updated if the implementation taught us something;
- acceptance criteria it touches have passing tests; authorization tests generated from `permissions.yaml` pass;
- every new endpoint has `x-permission` and is in `specs/api/openapi.yaml`;
- UI changes meet WCAG 2.2 AA (automated checks pass; keyboard and screen reader usable) and have Finnish and English texts;
- the hard rules above hold;
- CI is green, and the review agent has found no open P0 or P1 bug (see "Review").
