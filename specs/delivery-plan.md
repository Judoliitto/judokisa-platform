# Delivery plan

| | |
|---|---|
| **Status** | Draft |
| **Requirements** | [§1](requirements/1-overview.md), [§7](requirements/7-non-functional.md) |
| **Depends on** | Every feature spec it lists; developer-experience.md; ADR-0003, ADR-0004, ADR-0007, ADR-0008 |
| **Last updated** | 27.12.2026 |

This file says **what** is built and in which order: slices, the acceptance criteria that define each one, and what is left out. GitHub says **who and when**: issues, assignments and the project board. Tests say **what is done**. See AGENTS.md "Picking up work".

## 1. How slices work

- **A slice is one user flow working end to end:** database, API, authorization, screens in Finnish and English, deployed to a preview stack. It is never a single layer.
- **A slice is defined by acceptance criteria IDs.** Its business rules are the ones those criteria verify. Nothing outside the list is built in that slice, even if the same spec describes it.
- **An AC belongs to the first slice where its whole scenario can pass.** A slice may build part of a rule that a later AC completes, but an AC counts as done only when every line of it passes.
- **Agreed for build:** Markus agrees a slice before work on it starts. That agreement stands in for the spec being Approved, but only for the listed ACs and the rules they verify (AGENTS.md "Read first"). Section 2 shows each slice's agreement.
- **Local phase first.** Until the AWS account is available, slices are built and shown on the local stack. Slice 0b moves what exists to AWS. From then on, each slice also runs there.
- **A slice is done when:**
  - every listed AC has a passing test named after it, in CI. In the local phase CI runs the local stack in containers on the CI runner; after slice 0b it also runs against a preview stack;
  - the slice has been shown: on the local stack in the local phase, on staging afterwards;
  - the specs are updated with what was learned;
  - the definition of done in AGENTS.md holds.
- **After a slice:** the spec sections it covered are proposed for Approved status.
- **Cross-cutting foundations** are built in the first slice that needs them and then reused. Examples are the authorization layer, the logging helper, the retry wrapper and error responses.

## 2. Slice overview

| Slice | Flow | Outcome | Agreed for build | Status |
|---|---|---|---|---|
| 0a | Local walking skeleton | The local stack and CI run one real page from the database through the API and the authorization layer; the design system foundation exists | 19.12.2026 | Delivered |
| 1 | F1 Public calendar | Anyone can browse competitions and see a competition's overview, with a read-only video page | 19.12.2026 | Delivered |
| 2 | F3 Mock sign-in | A developer signs in as any persona from the seed; an adult signs up; sessions and sign-out work; authorization is real | 20.12.2026 (local) | Delivered |
| 3 | F8 Competition setup | An authorized creator makes a draft and becomes its manager; the manager sets it up, staffs, publishes and completes it | 21.12.2026 | Delivered |
| 3b | Phone navigation and Omat | The bottom bar, Valikko, the account menu, a first Omat page and competition search (Q109) | 22.12.2026 | Delivered |
| 4 | F4 Registration | An adult registers themselves, and a guardian registers their children, with capacity, a waiting list, withdrawal and My registrations | 22.12.2026 | Delivered |
| 4b | F2 Public competitor list | Anyone can filter, search and sort the competitors of a competition | 23.12.2026 | Delivered |
| 4c | F8 Organizer's competitor list | Organizers see every entry; the manager edits, withdraws and promotes from the waiting list | 23.12.2026 | Delivered |
| 4d | F8 Merging classes | The manager moves entries from classes with too few competitors to another class in one action | 25.12.2026 | Delivered |
| 5 | F4, F6 Family | A guardian adds a child, a teen approves her guardian, a child gets their own login, and guardian rights end at 18. The job runner and local email | 23.12.2026 | Delivered |
| 5b | Omat navigation | Omat is the hub of the personal pages, with a shorter menu and a way back from every subpage (Q144) | 25.12.2026 | Delivered |
| 0b | Cloud foundation | Offline infrastructure checks, on-demand PR sandboxes, staging and real email-code sign-in with Cognito | Not yet | To be replanned with the API pilot first. Cloud work waits for AWS access |
| 6 | F9 Competitor pages | Everyone who has competed has a public page and a private record with wins and losses, and an avatar | 25.12.2026 | Delivered |
| 7 | F8, F2 Results after the event | Anyone can see a past competition's placements, matches, brackets and pools. Results are uploaded from JudoShiai after the event and link to competitor pages, and the JudoShiai file carries the entry IDs | 26.12.2026 | Delivered |
| 8a | API description | The API describes the operations it offers to outside apps, and a pilot guide explains how to use them | 27.12.2026 | Needs no AWS. Its new permission (#737) is merged first |
| 8b | Pilot access | Only the pilot's keys can read the API, and each key can be revoked | 27.12.2026 | Can start; needs no AWS |
| 8c | Import from the current system | Competitions, results and competitor history come from the current system with a repeatable import | Not yet | Planned in detail when the export arrives. Needs a place for it in the cloud (0b), the result files, Q173 and Q174 |
| 8d | Pilot on sample data | The pilot's Android app reads a deployed API with sample data | Not yet | Needs 8a, 8b and stage A of 0b |
| 8e | Pilot on real data | The same app reads real competitions, results and competitor histories | Not yet | Needs 8c, 8d, stage B of 0b and the privacy decisions |

**Later**, in an order still to be decided. IDs are the acceptance criteria already written; the rest need a spec first.

- **Before real users:**
  - email delivery on AWS with SES, dead letters and bounces (#212), and the notices that wait for it: `AC-REG-021`, `AC-REG-022`, `AC-REG-023`, `AC-CMP-023`. Until then no screen says that an email was sent. Needs slice 0b;
  - identity claims (#560): `AC-ID-004`, `AC-ID-005`, `AC-ID-006`;
  - erasing contact details 3 months after a competition: `AC-PRV-001`. The job runner exists.
- **The API as a product, after the pilot (8a to 8e):** API documentation on the site (#762), registering apps and getting keys without us, terms of use, "Sign in with Judokisa" and write access (§4.19).
- **Following** in two tiers (§4.18), with its Omat blocks and "Show only followed". Needs a feature spec.
- **Live results and match list** (F2, needs ADR-0006), including `AC-CMP-021` and "match coming up" notifications.
- **Organizer tools:** the Excel export (`AC-REG-121`), moving an entry into a full category (`AC-REG-015`), registering and promoting over capacity (`AC-REG-106`), licence checks (`AC-REG-108`), late entries, adding and removing entries, closing registration by hand, Analyze.
- **Competition setup:** copying the previous edition (`AC-CMP-007`), info pages and their editor, content blocks on the video page, NTF-CMP-002 and NTF-CMP-003.
- **Bulk, kata and team registration** (F5).
- **Coaches and trusted helpers:** `AC-ID-023`, `AC-ID-024`, `AC-ID-026`, `AC-ID-028`, `AC-AUTH-008`, `AC-AUTH-009`, `AC-AUTH-016`; the notification fix #372 belongs here. Until then coaches and trusted helpers get neither a person's private competitor record nor its settings (avatar and public page visibility) (Q135).
- **Clubs:** the slices in [Parked slices](#parked-slices--clubs-and-suomisport), and the public club page with its members-only list (#316), which needs a requirements change first.
- **Sign-in:** Google, Apple and Microsoft (`AC-ID-002`), passkeys, changing the sign-in email.
- **Referees** (F7), including `AC-CMP-020`, and **administration** (F10).

## 3. Slices

Sections of delivered slices keep only their acceptance criteria and what still matters for later work. Their full text is in this file's git history.

### Slice 0a — Local walking skeleton

**Acceptance criteria:** `AC-DEV-001`, `AC-DEV-004`, `AC-PRV-005`, `AC-API-004`, `AC-UI-001`, `AC-UI-002`, `AC-UI-003`, `AC-UI-007`

### Slice 1 — F1 Public calendar

**Acceptance criteria:** `AC-CMP-001`, `AC-CMP-002`, `AC-CMP-003`, `AC-CMP-004`, `AC-CMP-019`, `AC-CLB-001`, `AC-API-005`, `AC-PRV-008`, `AC-UI-004`, `AC-UI-006`

**Not in this slice**, and still not built: following, results, info pages, the map and the invitation PDF (Q98).

### Slice 2 — F3 Mock sign-in

**Acceptance criteria:** `AC-ID-003`, `AC-ID-011`, `AC-ID-014`, `AC-ID-015`, `AC-ID-016`, `AC-AUTH-010`, `AC-AUTH-011`, `AC-AUTH-015`, `AC-DEV-002`

**Still applies:** mock sign-in exists only on the local stack; slice 0b refuses it in deployed environments (BR-DEV-005).

### Slice 3 — F8 Competition setup

**Acceptance criteria:** `AC-CMP-005`, `AC-CMP-006`, `AC-CMP-008`, `AC-CMP-009`, `AC-CMP-010`, `AC-CMP-013`, `AC-CMP-014`, `AC-CMP-015`, `AC-CMP-016`, `AC-CMP-017`, `AC-CMP-018`, `AC-AUTH-007`, `AC-API-002`, `AC-PRV-006`

**Still applies:**
- The audit log is written in the same transaction as the change.
- The six standard info pages exist as drafts with titles only (Q103).

### Slice 3b — Phone navigation and Omat

**Acceptance criteria:** `AC-UI-008`, `AC-UI-009`, `AC-UI-010`

**Still applies:**
- New links go to the one list that feeds Valikko, the header and the account menu, by the rules BR-UI-011 and BR-UI-012.
- Haku searches competitions and competitors. Club search comes with the club pages.
- The F1, F3 and F8 reference screenshots at 390 px are older than this navigation (design-system.md §5.3).

### Slice 4 — F4 Registration

**Acceptance criteria:** `AC-REG-001`, `AC-REG-002`, `AC-REG-003`, `AC-REG-004`, `AC-REG-005`, `AC-REG-006`, `AC-REG-007`, `AC-REG-008`, `AC-REG-009`, `AC-REG-010`, `AC-REG-011`, `AC-REG-012`, `AC-REG-013`, `AC-REG-014`, `AC-REG-016`, `AC-REG-017`, `AC-REG-018`, `AC-REG-019`, `AC-REG-020`, `AC-CMP-011`, `AC-CMP-012`, `AC-AUTH-001`, `AC-AUTH-004`, `AC-AUTH-005`, `AC-AUTH-014`, `AC-API-001`, `AC-API-003`, `AC-DEV-005`

**Still applies:**
- Every feature sends notifications through the notification service, which decides recipients, grouping and texts (ADR-0012).
- Moving into a full category is refused with 409 `category_full`.

### Slice 4b — F2 Public competitor list

**Acceptance criteria:** `AC-REG-024`

**Still applies:** the screen follows `design/competitor-list-mockup.html`. A name links to the competitor's public page when there is a visible one.

### Slice 4c — F8 Organizer's competitor list

**Acceptance criteria:** `AC-REG-101`, `AC-REG-102`, `AC-REG-103`

**Still applies:** a Competition Responsible only reads. The table is the same component as in slice 4b.

### Slice 4d — F8 Merging classes

**Acceptance criteria:** `AC-REG-112`, `AC-REG-113`, `AC-REG-114`, `AC-REG-115`, `AC-REG-116`, `AC-REG-118`, `AC-REG-119`, `AC-REG-120`

**Still applies:** the staff-only permission action is `registration.move`. Merged classes reach the competition through the JudoShiai file (`AC-REG-111`, `AC-REG-117`, slice 7).

### Slice 5 — F4, F6 Family

**Acceptance criteria:** `AC-ID-007`, `AC-ID-008`, `AC-ID-009`, `AC-ID-010`, `AC-ID-012`, `AC-ID-017`, `AC-ID-018`, `AC-ID-019`, `AC-ID-021`, `AC-ID-022`, `AC-ID-025`, `AC-ID-027`, `AC-ID-030`, `AC-ID-031`, `AC-ID-032`, `AC-ID-033`, `AC-AUTH-002`, `AC-AUTH-003`, `AC-NTF-006`, `AC-NTF-007`, `AC-NTF-008`, `AC-NTF-009`, `AC-NTF-010`, `AC-NTF-011`, `AC-NTF-012`, `AC-NTF-013`, `AC-NTF-014`, `AC-NTF-015`, `AC-NTF-016`, `AC-DEV-006`, `AC-CMP-022`

**Still applies:**
- Nightly jobs are started by hand with `pnpm job` (ADR-0011), and email goes to Mailpit. The schedule on AWS comes with slice 0b (#214), delivery with #212.
- The profile has no change of sign-in email.

**Known gaps** (Markus, 23.12.2026):
- When a child already has a record but no guardian, and is under 13 or has no account, only an Administrator can approve the guardian request, and only through the API (Q134).
- "Who can act for me" shows a coach by name, but a coach link gives no rights yet. Such links exist only in test data (Q135).

### Slice 5b — Omat navigation

**Acceptance criteria:** `AC-UI-011`, `AC-UI-012`, `AC-UI-013`

**Still applies:** the sections of "Kuka voi toimia puolestani" for coaches and helpers stay empty until those slices.

### Slice 0b — Cloud foundation

The offline infrastructure harness can be tested before AWS access is available. The cloud work adds Cognito email-code sign-in to the account flow built in slice 2 (AC-ID-001) and verifies that the preview API rejects a token from the slice 2 local issuer (AC-DEV-003).

**Outcome:** infrastructure checks run offline. A selected PR revision can be deployed to its sandbox by explicit request after checks and a Pulumi preview pass. Merges deploy to staging, and sign-in in deployed environments uses email codes through Cognito. The slices built so far run on AWS.

**Agreed for build:** not yet.

**Builds**
- Pulumi stacks for preview and staging (ADR-0008); the OIDC deploy roles; the CI deploy jobs; the infrastructure policy check.
- Cognito with email one-time codes and SES (ADR-0004). The sign-in screens get the email and code steps from identity-accounts.md, and mock sign-in is refused there (BR-DEV-005).
- CloudFront, WAF and rate limits in front of the web and API Lambdas.

**Acceptance criteria:** `AC-DEV-003`, `AC-ID-001`, `AC-PRV-007`, `AC-OPS-008`

#### First PR — Offline Pulumi harness

Foundation for `AC-PRV-007`. No AWS access is needed. The criterion is complete when the CI harness checks the full infrastructure program.

- Add `infra/` as a private pnpm workspace package and the TypeScript Pulumi project from ADR-0008. Use the root lockfile, pin the Pulumi SDK and AWS provider, and use the repo's `node:test` runner. Give the project a thin entry point and one real resource module for a CloudWatch log group.
- Add `pnpm infra:check` for the package's type check, lint and tests. Run the stack code with `pulumi.runtime.setMocks`, using fixture configuration and recording resources registered by the program. Check that the log group declares retention of at most 30 days. Add the retention rule to the local policy pack and exercise the real rule with allowed, missing and over-limit retention. Keep assertions on resource properties and failure messages.
- Document the fresh-checkout command (`pnpm install --frozen-lockfile`, then `pnpm infra:check`), the expected failure for a missing retention value, and the difference between offline tests, a Pulumi preview and a sandbox deployment.
- Verify a clean run without AWS credentials, a Pulumi CLI, state access or a running app. Temporarily remove retention from the resource and verify that the same command fails with a resource-specific error. Run the repository checks before review.

Follow with a separate CI PR that uses `tools/ci/scope.mjs` to select the infra and app suites independently. Keep the existing status checks, run both suites when shared inputs change or scope is unclear, and test the skip cases. Update operations §6 and BR-OPS-013 in that PR. Changes to merge-gating checks require Markus's approval and merge under AGENTS.md.

Once AWS access is ready, provision the S3 state backend and OIDC roles, pin the Pulumi CLI, and exercise the policy pack in a real Pulumi preview. Then deploy one selected PR revision to its sandbox, run a smoke check, and verify cleanup. Keep IAM, application packaging, Cognito, DSQL, CloudFront and WAF work out of the offline PR.

#### Replanning brief — API pilot first

The API pilot (slices 8a to 8e) is the first user of the cloud, before the website. This slice is to be replanned in that order. The brief says what the pilot needs; how the slice is split is open. The offline harness and the CI scope selection are done (#752, #753); progress is in #751.

**Stage A — the API on staging with sample data. Blocks slice 8d.** In this order:

| # | Need | Notes |
|---|---|---|
| A1 | AWS access, the Pulumi state backend and the deploy roles | Blocks everything below. Getting the accounts isn't development work, so start it first |
| A2 | The database: the DSQL spike and the connection with IAM tokens, or the fallback of ADR-0003 | The largest technical risk. #288, and migration 0067 on DSQL (#698) |
| A3 | The API on Lambda behind API Gateway | At an address that stays the same, because the app contains it |
| A4 | Migrations, the sample-data seed and a smoke test as deploy steps | Also the command that makes and revokes pilot keys (slice 8b) must work against staging |
| A5 | Limits, log retention and a cost alert | A limit for each key and API Gateway throttling. Logs contain no keys, search texts or other personal data |

**Stage B — a place for real data. Blocks the data work of slice 8c, and slice 8e.** Plan it alongside stage A, because the export may arrive first:

| # | Need | Notes |
|---|---|---|
| B1 | The production account, with its own state backend and deploy role | Only A1 comes before it |
| B2 | A private, encrypted bucket for the export and the result files | Files go there straight from the current system's server, not through a laptop |
| B3 | A temporary MySQL database that the export is loaded into | Reachable only from inside the account. Deleted when the import no longer needs it |
| B4 | A way to run the import scripts inside the account | The code comes from the repository through a deploy. Only counts and IDs come out |
| B5 | Access for at most two named operators, with every session recorded | operations.md §11 |
| B6 | The API and its database in production | Same code as A2 to A5. Only this need waits for stage A |

**Can wait until after the pilot:** Cognito and the sign-in screens, SES (#212), CloudFront and WAF, the web app, nightly jobs (#214), storage for uploaded files and PR sandboxes. `AC-DEV-003` and `AC-ID-001` therefore move to a later part. So does `AC-OPS-008`, which limits callers without a key by IP address in WAF; the pilot refuses those callers.

**To settle in the replanning**
- **Order of environments:** ADR-0008 and the plan above start with a PR sandbox. *Recommended:* staging first, because the pilot needs a permanent address.
- **Production before beta:** architecture.md §5 has production only from beta onward. Stage B needs the account earlier.
- **The network rule:** no Lambda may be in a VPC (architecture.md §4), but a private MySQL database is in one. *Recommended:* run the import as a one-off container task and keep the rule for Lambdas.
- **New services:** the temporary database and the import task need a row in architecture.md §4 and a cost estimate.
- **No shared cache in the pilot:** if CloudFront comes during it, it must not answer before the key check.
- **The address:** `judokisa.fi/api/v1` goes through CloudFront (ADR-0005). The pilot needs a temporary name, and somebody who can change the DNS records.

**Verifications** (results go into the named ADR or spec; ADR-0007 and ADR-0008 call them slice 0):

| Item | Where it is recorded |
|---|---|
| Aurora DSQL spike, all six points | ADR-0003 |
| Pulumi S3 state locking; preview stack time; DSQL, Cognito and Lambda Web Adapter through Pulumi; policy pack | ADR-0008 |
| React Router v8 behind CloudFront: cold start, cache headers, same-origin `/api` | ADR-0007 |
| Cognito email-code sign-in: API in eu-north-1 on Essentials, SES sender, code lifetime and resend limits, request quotas, Finnish and English texts | architecture.md §9, identity-accounts.md |

Until this slice, the local phase builds on PostgreSQL within the ADR-0003 SQL subset. Both the DSQL plan and its Aurora PostgreSQL fallback accept that code, so the DSQL spike can come later without rework.

### Slice 6 — F9 Competitor pages

**Acceptance criteria:** `AC-REC-001`, `AC-REC-002`, `AC-REC-003`, `AC-REC-004`, `AC-REC-005`, `AC-REC-006`, `AC-REC-007`, `AC-REC-008`, `AC-REC-009`, `AC-REC-010`, `AC-REC-011`, `AC-REC-012`, `AC-REC-013`, `AC-REC-014`, `AC-REC-015`, `AC-REC-016`, `AC-REC-017`, `AC-REC-018`

**Still applies:**
- The screens follow `design/competitor-pages-mockup.html`.
- Matches and placements come from published results (slice 7) and the seed (sample-data.md §6). Entries in a past competition without results show without a placement.
- Coaches and trusted helpers don't get the private record or its settings (avatar and public page visibility) until those roles are built (Q135).

**Decided** (Markus, 25.12.2026):
- Losses are shown only in the private record (Q32).
- The project draws the avatars itself, so they are free of royalties. The first set is a judo gi, two judoka, a fox and a bear, each in seven belt colours. The person's grade decides the belt (Q153). Photos come in a later slice.
- Yuko is shown like the other scores, because the IJF brought it back in 2025.

**Check before launch:**
- A page that collects a child's results in one place goes further than a name in a list, so it belongs in the privacy check of Q11 and Q130.
- The public competitor search needs a decision on a rate limit (#642).

**Left out:** photos and picture reports, head-to-head, season filters, reporting a wrong or missing result, following, results from the current system.

### Slice 7 — F8, F2 Results after the event

**Acceptance criteria:** `AC-RES-001`, `AC-RES-002`, `AC-RES-003`, `AC-RES-004`, `AC-RES-005`, `AC-RES-006`, `AC-RES-007`, `AC-RES-008`, `AC-RES-009`, `AC-RES-010`, `AC-RES-011`, `AC-RES-012`, `AC-RES-013`, `AC-RES-014`, `AC-RES-015`, `AC-RES-016`, `AC-RES-017`, `AC-RES-018`, `AC-RES-019`, `AC-RES-020`, `AC-RES-021`, `AC-RES-022`, `AC-RES-023`, `AC-RES-024`, `AC-RES-025`, `AC-RES-026`, `AC-RES-027`, `AC-RES-028`, `AC-RES-029`, `AC-REG-111`, `AC-REG-117`, `AC-AUTH-006`

**Still applies:**
- Specs: [results-interface.md](features/results-interface.md) and [results-judoshiai-files.md](features/results-judoshiai-files.md). The public pages follow the [mockup](design/results-mockup.html), variant B.
- Results link to people only if the competition was set up in JudoShiai from Judokisa's own file, which carries the entry IDs.
- JudoShiai's bracket tables are GPL and are not copied. The structure is worked out from the matches (results-interface.md §6.1).
- The seeded matches have no source, so a file import replaces everything for the competition (`BR-RES-023`).

**Decided** (Markus, 26.12.2026):
- **Results are our own model, not JudoShiai's files.** One adapter knows the file format and hands neutral results to one import service. A real-time API can later be a second adapter (`BR-RES-029`).
- **Real JudoShiai files never enter the repository.** Trial runs use invented people (`BR-RES-032`). The importer may be tested against the old site's real files on a developer's computer and in memory only, never in CI (`BR-RES-033`).
- Matches and brackets are public, with limits (Q159). The operator uploads until completion, then an Administrator (Q161). Classes made in JudoShiai are published with a warning to the uploader (Q163).
- Results is the first tab once the competition is over (Q169).

**Before real use:**
- Uploaded files are kept in a local folder. Slice 0b brings cloud storage; check its size limit for an upload there, and run migration 0067, which drops columns, on DSQL (#698).
- Public results of children belong in the privacy check of Q11 and Q130.
- Not tried yet: results entered with JudoTimer, JudoShiai on Windows, and a screen reader used by a person.
- Whether Finnish competitions scan IDs with JudoWeight is open (Q171).

**Ready for live results later:** the tables, the import service, the linking, the API and the components. New then: the real-time API and its adapter, the sender, its credentials and automatic updating (Q61, ADR-0006).

**Left out:** live results, a real-time API, the Excel export (`AC-REG-121`), the match list, several JudoShiai databases for one competition (Q63), taking results down, results from the current system, the review queue for unlinked results, following.

### Slices 8a to 8e — API pilot

The API becomes a product in steps. The first user is one pilot: an Android app that shows the calendar, upcoming competitions, results and competitor history. It only reads.

**Agreed for build:** 8a and 8b on 27.12.2026; 8c, 8d and 8e not yet. The acceptance criteria of 8a and 8b are in [features/open-api.md](features/open-api.md). Those of 8d and 8e are added there, and those of 8c go to `features/migration.md`.

**Order:** 8a and 8b need no AWS. Four criteria of 8a, `AC-API-008`, `AC-API-009`, `AC-API-020` and `AC-API-021`, use a key, so they pass once 8b's keys and closed mode are built. 8c waits for the export and a place for it in the cloud. 8d needs 8a and 8b. 8e needs 8c and 8d.

**Decided** (Markus, 27.12.2026):
- The pilot is an Android app.
- It gets the calendar, upcoming competitions, results with matches and brackets, and competitor history from public profiles.
- We get a full export of the current system's database, with its whole history. How much of it is imported depends on how clean the data is.
- The import is repeatable on the real pilot.
- The export is loaded into a new database in the cloud, and the import scripts run there, so the data never leaves the cloud. The details are planned when we have the export.
- The privacy questions are settled before real data goes live.
- Competitor search is offered to outside apps, with a limit (Q175), and the pilot's keys have a limit and an end date (Q176).

#### Slice 8a — API description

**Outcome:** an outside developer can build against the API from its own description.

**Acceptance criteria:** `AC-API-006`, `AC-API-007`, `AC-API-008`, `AC-API-009`, `AC-API-020`, `AC-API-021` ([open-api.md](features/open-api.md))

**Builds**
- `GET /api/v1/openapi.json` (#737).
- Checked descriptions, examples and error codes for the operations the pilot uses.
- A short pilot guide: address, key, paging, caching, errors, limits, and that anything may still change.
- Competitor search for outside apps. `searchCompetitors` is `first-party` today, so the app could reach a competitor's page only through a result or a competition's competitor list.

**Decided** (Markus, 27.12.2026)
- `public` gets a new permission for reading the description (#737).
- Outside apps may search competitors, with a limit for each key (Q175). The site's own search limit is still open (#642).
- The pilot gets all public competition data, also matches and brackets (`getClassResults`, Q159), and competitors' public profiles unless the person has hidden theirs. Private records with losses (`getCompetitorRecord`) aren't public, so the pilot doesn't get them.
- The description lists only built operations that are offered to outside apps.

#### Slice 8b — Pilot access

**Outcome:** the pilot API answers only callers with a valid key.

**Acceptance criteria:** `AC-API-010`, `AC-API-011`, `AC-API-012`, `AC-API-013`, `AC-API-014`, `AC-API-015`, `AC-API-016`, `AC-API-017`, `AC-API-018`, `AC-API-019` ([open-api.md](features/open-api.md))

**Builds**
- The app key of [api/conventions.md §9](api/conventions.md#9-credentials), checked where every credential is resolved. It gives the role `public` and nothing more. Only a hash of a key is stored.
- Closed mode, a setting of the environment: a request without a valid key gets 401, also for public data. No shared cache may answer in front of that check.
- Several keys at a time, each with its own limit. A command makes and revokes them; there is no screen. Logs name a key by its ID.

**The key in an Android app** (Q172)

| Option | Protects the key? | |
|---|---|---|
| One fixed key built into the app | No. Anyone with the app file can take it out. Android Keystore doesn't help, because the key has to be in the file before Keystore can hold it | Not with real data |
| A fixed key for each tester, pasted in once and stored encrypted with a Keystore key | Yes, against copying the app file or its stored data. Not against a tester who takes it from their own phone; that key is then revoked | **Chosen** |
| A key pair made in Keystore on each phone, which signs the requests | Better: the private key can't be copied. Needs device registration and signature checks on both sides | Later, if the pilot grows |

**Decided** (Markus, 27.12.2026, Q172): a key for each tester, and an API closed to everyone else. Closed mode is a temporary exception to `BR-AUTH-022` (public data needs no key), and it ends with the pilot. The first 10 to 20 testers get their key as text. How it is done for more is open (Q177).

#### Slice 8c — Import from the current system

**Outcome:** one command brings competitions, results and competitors in from the current system, and can be run again with a newer export.

**What the source has** (from its code, 27.12.2026):
- **The result files aren't in the database.** JudoShiai's files are in folders on the server, so we need a copy of them besides the export.
- Nothing identifies a person across competitions. Each entry is a row of its own with name, club, birth year, gender and grade.
- The oldest results are web pages only. JudoShiai writes `matches.json` only with a certain setting on, and the importer needs it (`BR-RES-017`).

**Where it runs:** in the cloud only, in stage B of slice 0b's [replanning brief](#replanning-brief--api-pilot-first). The export is loaded into a temporary MySQL database, the scripts read it there and write to Judokisa's database in the same account.

**When the export arrives,** this slice is planned in detail. Until then the steps and rules below are a starting point, and nothing is built.

**Steps**
1. **Look at the data:** a report with counts only: competitions per year, which have complete result files, and how many people look the same, unclear or different. It decides how far back we go.
2. **Competitions and results:** past and upcoming competitions, and results through the import service of slice 7. This is enough for the calendar and results.
3. **People:** results are linked to persons, which gives the competitor history.

**Rules to start from**
- **Repeatable:** the source's IDs are stored with ours, so a new run updates the same records and their IDs stay the same in the app. A dry run shows the changes first. What a person hid or had erased in Judokisa stays so.
- **Only what is needed:** the import reads a fixed list of tables and columns. Passwords, contact details and addresses are never read.
- **No invented dates:** only a birth year is known, so the date of birth stays empty. The person then counts as a minor (authorization.md §7).
- **Upcoming competitions** are shown, but nobody can register in the pilot. The current system stays the place to register.
- Tests use invented data in the source's format (hard rule 3). The report and logs contain counts and IDs only.

**Decide first**
- Which account the export is in, who may open it and when it is deleted (Q173).
- How people are matched without a wrong link (Q174). Until then only steps 1 and 2 can be built.
- Results without `matches.json`: placements only, or left out. History needs only placements, but wins by score need matches.
- How often the import is run. Between runs, upcoming competitions in the app are out of date.

#### Slice 8d — Pilot on sample data

**Outcome:** the Android app reads the staging API, with sample data only.

**Needs from slice 0b:** stage A of its [replanning brief](#replanning-brief--api-pilot-first). Without an identity service the API refuses every sign-in, which suits a pilot that only reads.

**Done when** the pilot's app shows all four kinds of data, a revoked key stops working, and the pilot's feedback is in issues.

#### Slice 8e — Pilot on real data

**Outcome:** the same app reads real data from the production account.

**Needs**
- Stage B of slice 0b's [replanning brief](#replanning-brief--api-pilot-first): the production account and a safe way to run the import there. Today's command refuses anything but a local database (`BR-RES-031`).
- Erasing or hiding a person on request, also after a new import.

**Blockers to settle first.** Several need the federation, so they should be started early:
- The federation's permission to use the data in the pilot.
- The legal basis (Q11) and the impact assessment (DPIA, §7).
- Whether birth years and competitor pages of minors are shown (Q130).
- The pilot's role in data protection and the terms it accepts, including what the app may store on a phone (Q39).
- Names of people who asked to be removed (Q13).

This is still before production in the sense of AGENTS.md "Compatibility": the API may change and the data may be wiped and imported again.

### Parked slices — Clubs and SuomiSport

**Not agreed for build. Don't pick these up.** Markus parked them on 25.12.2026 until we know whether Judokisa gets people's clubs from SuomiSport (Q15, Q146, Q147). If it does, §5 SuomiSport-owned Fields makes the club read-only in Judokisa, and most of "My clubs" isn't needed. They get a number and a place in the order when Markus takes them up.

**Until then** nobody can change a club in Judokisa. A guardian can choose one when adding a child. An adult who signs up can't compete for a club, and a child who changes clubs stays in the old one.

| Slice | Outcome | Acceptance criteria | What the answer changes |
|---|---|---|---|
| Clubs from SuomiSport | A person's club comes from SuomiSport and is shown as such | Written when the sync is taken off hold (§4.9, Q21) | Built only if SuomiSport provides the clubs |
| My clubs | The person, if 13 or older, or their guardian sees the person's clubs, asks to join an approved club, cancels a request and leaves a club | `AC-CLB-007`, `AC-CLB-009`, `AC-CLB-010`, `AC-CLB-011`, `AC-CLB-019`, `AC-CLB-020` | Built if SuomiSport doesn't provide the clubs, or comes too late. Otherwise perhaps only for people who aren't in SuomiSport |
| Club representatives' tools | Becoming a representative, the member and previous competitor lists, adding and confirming members, club names typed in by users, vouching for guardians and club blocks | `AC-CLB-002` to `AC-CLB-006`, `AC-CLB-008`, `AC-CLB-012` to `AC-CLB-017`, `AC-ID-020`, `AC-ID-029` | Representatives are needed either way. Adding and confirming members may not be |

**If "My clubs" is taken up as it is**, decide first:
- Confirming and rejecting would work only through the API, for representatives and Administrators, until the representatives' tools are built. Nobody is notified (`NTF-CLB-001` to `NTF-CLB-003`), so a request can wait long. The person can compete for the club meanwhile (BR-CLB-008); its representatives can't act for them.
- Only clubs in the list can be chosen.
- No prototype shows the screens, so they need a mockup that Markus has reviewed.
- The database allows one membership row per person and club, so rejoining a club while keeping the history needs a migration.

## 4. Progress

Progress is measured, not ticked: an AC is done when a test named after it passes in CI. On 26.12.2026 every AC of the delivered slices had one. The per-slice report that CI should post on every merge to main isn't built yet; until it is, the check is made from the CI test logs when a slice ends. This file changes only when scope or order changes.

## 5. Open questions

Slices not yet agreed list theirs under "Decide first". Questions found while building go to open-questions.md with a working assumption, and the slice keeps going on that assumption.
