# Judokisa — Specifications

The specifications turn [requirements/](requirements/README.md) (the *what* and *why*) into the *how*: data, API, rules and acceptance criteria that code and tests are built from.

- **Source of truth for intent:** `requirements/`, one file per section. A spec never contradicts it silently. If a spec needs a change in the requirements, update the requirements in the same change or raise it as an open question.
- **Domain rules not yet confirmed:** [open-questions.md](open-questions.md). Specs build the *working assumption* and cite the question (e.g. `Q24`).
- **Design and flows:** [ux-brief.md](ux-brief.md) (flows F1–F10). **Test and seed data:** [sample-data.md](sample-data.md) only.

> **Location:** everything that says what to build lives in this folder; code lives in its own folders next to it. Specs, code and generated tests change together in the same commits.

---

## Index

Status: **Planned** (not started) · **Draft** (being written) · **Review** (ready for Markus) · **Approved** (build from it). Only Approved specs are built; a Draft may be built against with Markus's agreement.

### Product

| Document | What it is |
|---|---|
| [requirements/](requirements/README.md) | What the system does and why, one file per section. Source of truth for intent |
| [appendix-clubs.md](appendix-clubs.md) | Club list |
| [open-questions.md](open-questions.md) | Domain rules still to be confirmed, with working assumptions |
| [decision-log.md](decision-log.md) | Confirmed domain decisions by original question ID |
| [ux-brief.md](ux-brief.md) | Personas, design principles, flows F1–F10 |
| [design/](design/) | Mockups and clickable prototypes (HTML) |
| [sample-data.md](sample-data.md) | The only allowed source of test and seed data |

### Shared

| Spec | Covers (requirements §) | Status |
|---|---|---|
| [README.md](README.md) | Index, conventions, IDs, glossary | Review |
| [_template.md](_template.md) | Feature spec template | Review |
| [permissions.yaml](permissions.yaml) | §2.7 permission matrix as data | Review |
| [architecture.md](architecture.md) | Building blocks, cross-cutting rules, service mapping, environments, security and cost guardrails — §4.19 architecture requirements, §7 | Draft |
| [adr/](adr/) | Architecture decision records; list and status in architecture.md §8. [0001](adr/0001-record-architecture-decisions.md) recording decisions (Accepted), [0002](adr/0002-cloud-provider.md) cloud provider: AWS eu-north-1 (Accepted), [0003](adr/0003-database.md) database: Aurora DSQL (Accepted), [0004](adr/0004-identity-service.md) identity service: Cognito (Accepted), [0005](adr/0005-api-style.md) API style: REST + OpenAPI (Accepted), [0007](adr/0007-language-and-frontend.md) language, rendering and frontend: TypeScript, React Router v8 (Accepted), [0008](adr/0008-infrastructure-as-code-and-ci-cd.md) IaC and CI/CD: Pulumi, GitHub Actions (Accepted), [0010](adr/0010-backend-architecture.md) backend application architecture (Proposed), [0011](adr/0011-scheduled-jobs.md) scheduled jobs (Accepted), [0012](adr/0012-email-outbox-and-secret-links.md) email outbox and secret links (Accepted); planned: results interface transport (Q36), analytics tool | Draft |
| [domain-model.md](domain-model.md) | §3 entities, types, constraints; state machines for competition, registration, delegation, referee invitation, page | Draft |
| [authorization.md](authorization.md) | §2, §5 Age Rules, §5 Delegation Rules, §4.19 permission levels; how `permissions.yaml` is enforced | Draft |
| [privacy-and-data.md](privacy-and-data.md) | §2.8 audit log, §4.14 Privacy & GDPR, retention jobs, logging rules, §7 Privacy by Design | Draft |
| [design-system.md](design-system.md) | Tokens, typefaces, components and the rules that keep styling in `packages/ui`; matching screens to the UX brief and prototype — §7 Accessibility, §4.15 | Draft; §5.3 Navigation Approved |
| [delivery-plan.md](delivery-plan.md) | Slices in build order, each defined by acceptance criteria; what is agreed for build | Draft |
| [developer-experience.md](developer-experience.md) | §7 Maintainability: local-first stack, commands, debugging, local sign-in and clock, where each test runs | Draft |
| [operations.md](operations.md) | §7 availability, backups, monitoring, CI harness | Draft |
| [backend-conventions.md](backend-conventions.md) | Backend modules, SQL, transactions, dependency injection and testing | Draft |
| [api/conventions.md](api/conventions.md) | Errors, pagination, rate limits, i18n, versioning | Draft |
| [api/openapi.yaml](api/openapi.yaml) | The API contract. Skeleton: shared components only; each feature spec adds its operations | Draft |
| [research/judoshiai-integration.md](research/judoshiai-integration.md) | JudoShiai's interfaces and data formats as verified from its docs and source; input for ADR-0006 and the results interface (§4.7, §6) | Draft |
| [research/judoshiai-change-requests.md](research/judoshiai-change-requests.md) | Bugs and change requests to discuss with the JudoShiai contributors (§4.7, Q69) | Draft |
| [research/suomisport-integration.md](research/suomisport-integration.md) | What SuomiSport's API offers, how the current Judokisa uses it, proposals and questions for the federation (§4.9, §6, Q146, Q147) | Draft |
| [research/react-router-check.md](research/react-router-check.md) | Slice-0a check of ADR-0007 on the calendar page: JavaScript budget, Lighthouse on mobile 4G, accessibility, local dev loop (§7) | Draft |
| [research/current-site-usage.md](research/current-site-usage.md) | Who uses the current Judokisa, when and on what device, from its web server logs; input for caching, limits and the database (§7, §9) | Draft |
| [tools/judoshiai-mock.md](tools/judoshiai-mock.md) | Development tool that simulates JudoShiai at a venue for testing the results interface (§4.7) | Draft |

### Features (in writing order)

| Spec | Covers (requirements §) | UX flows | Status |
|---|---|---|---|
| [features/identity-accounts.md](features/identity-accounts.md) | §4.14; §4.16 sign-up, identity claims, child logins | F3, F4, F6 | Draft |
| [features/delegations.md](features/delegations.md) | §2.6; §4.16 guardians, coaches, trusted helpers, club blocks, turning 18, "Who can act for me" | F4, F6 | Draft |
| [features/clubs.md](features/clubs.md) | §2.4, §3 Club, §5 First Version: club list, club membership, Club Representatives | F5 | Draft |
| [features/competitions.md](features/competitions.md) | §4.1, §3 categories, §5 levels, §4.7 video | F1, F8 | Draft |
| [features/competition-completion.md](features/competition-completion.md) | §4.1 completing by hand and by the job, corrections after completion, JudoShiai credentials | F8 | Draft |
| [features/competition-staff-video.md](features/competition-staff-video.md) | §2.3 competition roles, §4.7 video streaming | F8 | Draft |
| [features/registration.md](features/registration.md) | §4.3 entries: who and when, form, eligibility, contacts, capacity and waiting list, changes, public list | F4, F5 | Draft |
| [features/registration-organizers.md](features/registration-organizers.md) | §4.3 staff list, licence check, Analyze, close and reopen, late entries, removal; §4.4 exports incl. JudoShiai | F8 | Draft |
| [features/registration-bulk-kata-team.md](features/registration-bulk-kata-team.md) | §4.4 bulk and Excel, §4.5 kata pairs, §4.6 teams | F5 | Draft |
| [features/results-interface.md](features/results-interface.md) | §4.7 upload and results view, §3 Match History | F2, F8 | Draft |
| [features/results-judoshiai-files.md](features/results-judoshiai-files.md) | §4.7, §6 JudoShiai: reading JudoShiai's result files into Judokisa's own results | F8 | Draft |
| [features/competitor-record.md](features/competitor-record.md) | §4.17 public page, private record, visibility; §3 avatars. Later: §4.18 (following, match list) | F9 | Draft |
| [features/open-api.md](features/open-api.md) | §4.19: the API description, app keys and closed mode for the API pilot, and the documentation page (slices 8a, 8b and 8f). Later: app register | — | Draft |
| features/referees.md | §4.2, §5 Referee Invitation States | F7, F8 | Planned |
| features/info-pages.md | §4.12, §4.13 | F1, F8 | Planned |
| [features/notifications.md](features/notifications.md) | The notification service and catalog of emails, push messages and calendar files — §6 Email, §6 Web Push | — | Draft |
| [features/admin.md](features/admin.md) | §2.2, §4.14, §2.8: users, federation roles, account status, change history. Later: duplicate merge, GDPR requests, clubs, reports | F10 | Draft |
| [features/admin-tasks.md](features/admin-tasks.md) | §2.7, §4.16: the highlight of tasks that wait for an Administrator, guardian requests, removing a guardian, inviting to an own login | F10 | Draft |
| features/migration.md | §7 Data Integrity (persons, results, pages, redirects) — **not needed for the beta**; first the competitions, results and people of slice 8c, the rest before production | — | Planned |

The scope is iterated as we go. A beta ships before any real competition; the order above is the current plan, not a commitment.

On hold in requirements, so no spec yet: SuomiSport sync (§4.9), Samurai Cup (§4.10), StarttiCup, training course improvements, system status page (§4.20). Legacy, reference only: SFTP (§4.8), press results (§4.11).

---

## Conventions

### One file per area

- Each spec covers one area and stays under **~500 lines**. If it grows past that, split it (e.g. `registration.md` → `registration-individual.md`, `registration-kata-team.md`) and update the index.
- Feature specs use [_template.md](_template.md). Keep every section; write "None" rather than deleting one.
- Specs are written in **English**. User-visible texts are given in Finnish and English where wording matters (e.g. warnings, email subjects).

### Just in time

Write a spec when its area is next to be built, not earlier. Shared specs come first because every feature depends on them.

### Traceability

- Every spec starts with the requirements sections it covers (`§4.3`), and every business rule links back to the section it comes from.
- Every open question a spec depends on is listed in its *Open questions* section with the working assumption being built.
- An acceptance criterion names the business rules it verifies.

### Stable IDs

IDs are never renumbered or reused. A retired rule keeps its ID and is marked *Retired* with the reason.

| ID | Format | Example | Defined in |
|---|---|---|---|
| Business rule | `BR-<AREA>-nnn` | `BR-REG-004` | The feature spec |
| Acceptance criterion | `AC-<AREA>-nnn` | `AC-REG-012` | The feature spec |
| Notification | `NTF-<AREA>-nnn` | `NTF-REG-001` | `features/notifications.md` |
| Permission action | `<resource>.<verb>` | `registration.create` | `permissions.yaml` |
| API operation | `operationId` in camelCase | `createRegistration` | `api/openapi.yaml` |
| Architecture decision | `ADR-nnnn` | `ADR-0002` | `adr/nnnn-title.md` |
| UX flow | `F1`–`F10` | `F4` | `ux-brief.md` |
| Domain question or decision | `Qn` | `Q24` | `open-questions.md` or `decision-log.md` |

Area codes:

| Code | Area | Code | Area |
|---|---|---|---|
| `ID` | Identity, accounts, delegations | `REC` | Competitor record, following, match list |
| `CMP` | Competitions, categories, video | `API` | Open API |
| `REG` | Registration (all entry types) | `REF` | Referees |
| `RES` | Results interface, match history | `INF` | Info pages, materials library |
| `AUTH` | Authorization | `ADM` | Administration |
| `PRV` | Privacy, audit, retention | `MIG` | Migration |
| `NTF` | Notifications | `OPS` | Operations |
| `JSM` | JudoShiai mock (development tool) | `CLB` | Clubs, memberships, Club Representatives |
| `DEV` | Developer experience, local stack | `UI` | Design system |

### How the pieces connect

- Every API operation in `openapi.yaml` names its permission action with `x-permission: <action id>`. CI fails if an operation has no `x-permission`, or names an action that is not in `permissions.yaml`.
- Authorization tests are **generated from `permissions.yaml`**: for each action and role, the allowed scope is tested as allowed and everything outside it as denied.
- Acceptance criteria (Given / When / Then) become automated tests; a test name starts with the criterion ID.
- Features refer to notifications by `NTF-` ID instead of describing emails inline.
- **Refer by ID, don't repeat.** A rule, question, action or operation is written in one place; everything else names its ID. Code does the same: it names the ID where a rule is enforced (`// BR-ID-017`), never a copy of the rule.

### Spec check

`python3 scripts/check-specs.py` keeps the specs consistent with each other. It runs in CI and should be run after every change here. It fails when:

- a relative link or `#anchor` doesn't resolve;
- a `BR-`/`AC-`/`NTF-` ID is defined twice, uses an area code not in the table above, or is referenced but never defined; an acceptance criterion has no `Verifies:` line naming a business rule;
- a `Qn` doesn't exist, a spec's open-questions table shows an answered question as still open, or a `permissions.yaml` open cell cites an answered question;
- a permission action named in a spec isn't in `permissions.yaml`, or a grant uses an unknown role or scope;
- an `openapi.yaml` operation lacks a valid `operationId`, `x-permission`, `x-public-api` or (for GET) `x-cache`, isn't listed in a feature spec's API table, or has a different permission there; an **Approved** spec lists an operation that isn't in `openapi.yaml`;
- this index and a spec disagree on its status, or a spec isn't linked here.

It warns when a business rule has no acceptance criterion or a spec passes ~500 lines. A retired ID stays defined, as a row or heading marked *Retired*.

### Breaking changes and compatibility

- **Before production:** breaking changes are allowed anywhere — data model, API, URLs, IDs other than the stable spec IDs above. Prefer the simplest correct design over compatibility shims. Development and beta data can be wiped and re-seeded from `sample-data.md`.
- **After production** (the first real competition run on Judokisa): changes must be backwards compatible. The public API is versioned and a breaking change needs a new version; database changes are forward-only migrations that keep existing data; published page and file addresses keep working or redirect.
- The switch happens on a date recorded in this README when production starts. Until then, this section is the rule.

### Working assumptions

Build the working assumption from `open-questions.md` until a question is answered. When an answer arrives, move the question to the [decision log](decision-log.md) under its original ID, update the affected requirements and specs, then update the code. For a partial answer, keep the unresolved part in the open register. In `permissions.yaml`, an open cell is a single `open:` entry, so an answer changes one place.

---

## Glossary

Terms used in specs and code. Finnish terms are the federation's own vocabulary; final UI wording lives in the translation files.

| Term (EN) | Finnish | Meaning |
|---|---|---|
| Finnish Judo Federation | Suomen Judoliitto, Judoliitto | The federation that owns Judokisa |
| Competition | Kilpailu | One judo event; also *contest* in the legacy code |
| Category | Sarja | Age and gender group within a competition (e.g. `P15`), with weight classes |
| Weight class | Painoluokka | e.g. `-66` = up to and including 66 kg, `+100` = over 100 kg |
| Registration | Ilmoittautuminen | One Person entered into one category (also *Competitor*); kata pairs and teams are registrations too |
| Weigh-in | Punnitus | Official weighing before the competition |
| Competition Manager | Kilpailunjohtaja | Competition role that runs the competition (§2.3) |
| Competition Responsible | — | Competition role: local organizer who runs the competition with its manager (§2.3) |
| Competition Organizer | Kilpailujen perustaja | Federation role that may create competitions (§2.2) |
| Administrator | Pääkäyttäjä | Federation role with full access (§2.2). The pages are under *Ylläpito* |
| Guardian | Huoltaja | Delegation type for a minor's parent or legal guardian |
| Club Representative | Seuran edustaja | Club role, typically a coach, acting for a club's members (§2.4) |
| Person | — | Identity of an individual, with or without a login (§3) |
| Account | — | A sign-in, linked to exactly one Person (§3) |
| Delegation | — | Permission for one Person to act for another: Guardian, Coach, Trusted helper (§2.6) |
| Subject / delegate | — | The person acted for / the person acting |
| Act for | — | Holding an active delegation, or Club Representative authority, over a Person |
| Registrant | — | The account that made a registration; not a role |
| Tatami | Tatami | Competition mat area; one match runs per tatami at a time |
| JudoShiai | JudoShiai | Desktop competition management software that produces draws and results |
| Results interface | — | How JudoShiai sends live data to Judokisa (§4.7) |
| Match list | — | Upcoming matches per tatami, from the results interface (§4.18) |
| Ippon, Waza-ari, Yuko | — | Winning scores. Yuko was not in use from 2017 to 2024 |
| Kata | Kata | Forms competition, performed by pairs |
| Kyu / Dan | Kyu / Dan | Judo grades: 6th kyu to 10th dan |
| SM | Suomen mestaruus | Finnish Championships |
| NSM, FJO | — | Competition level codes; meaning to be confirmed (Q1, Q2) |
| SC | Samurai Cup | Points series *(on hold)* |
| KV | Kansainvälinen | International competition |
| StarttiCup | StarttiCup | Beginner competition series *(eligibility check on hold)* |
| SuomiSport | SuomiSport | National sports service platform *(sync on hold)* |
| Area | Alue | One of six geographic areas: Southwest, West, North, East, Southeast, South |
