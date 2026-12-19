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

Build only from specs with status **Approved**, or a Draft that the product owner has agreed to.

## Working agreement

- **Recommend, don't decide.** Product and domain decisions belong to the product owner (Markus). Present options with a recommendation. Ask sharp questions when something is unclear.
- **Never guess a domain rule silently.** If the specs and requirements don't answer it, add it to `open-questions.md` with a proposed working assumption and say so.
- **Work in small steps.** One area at a time; show what changed; **ask before committing**. Don't push anywhere unless asked.
- **No AI attribution in git.** Commit messages and pull request descriptions contain no `Co-Authored-By` lines for AI tools, no session links (e.g. `Claude-Session:`) and no "Generated with" footers.
- **Languages:** requirements, specs, code and commit messages in English. The UI is Finnish (default) and English only — no Swedish. Federation-facing material is in Finnish.

## Licences and contributions

Code is EUPL-1.2 ([LICENSE](LICENSE)); documents are CC BY 4.0 ([LICENSE-docs](LICENSE-docs)).

- **Contributions are made under the project's licences** (inbound = outbound). No sign-off or contributor agreement is required.
- **Check a dependency's licence before adding it.** Permissive licences (MIT, BSD, ISC, Apache-2.0) are fine, and so are weak-copyleft libraries used unmodified (MPL-2.0, LGPL). Anything else, including GPL and AGPL, is raised as a question before it is added.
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

| Command | What it does |
|---|---|
| `python3 scripts/check-specs.py` | Spec check: links, IDs, questions, permissions, API tables, index. Run it after every change under `specs/`; a change with errors is not done |

More are added when the code and CI exist (install, type check, lint, unit tests, generated authorization tests, OpenAPI contract tests, accessibility tests).

## Definition of done

A change is done when:
- it implements an Approved spec (or an agreed Draft), and the spec is updated if the implementation taught us something;
- acceptance criteria it touches have passing tests; authorization tests generated from `permissions.yaml` pass;
- every new endpoint has `x-permission` and is in `api/openapi.yaml`;
- UI changes meet WCAG 2.2 AA (automated checks pass; keyboard and screen reader usable) and have Finnish and English texts;
- the hard rules above hold;
- CI is green and one human has reviewed it.
