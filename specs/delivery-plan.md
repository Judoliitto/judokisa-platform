# Delivery plan

| | |
|---|---|
| **Status** | Draft |
| **Requirements** | [§1](requirements/1-overview.md), [§7](requirements/7-non-functional.md) |
| **Depends on** | Every feature spec it lists; developer-experience.md; ADR-0003, ADR-0004, ADR-0007, ADR-0008 |
| **Last updated** | 2.1.2027 |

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
| 5c | Simpler roles | A competition has two roles, only people with a federation role create competitions, and there are four federation roles (Q225, Q226, Q231) | 1.1.2027, changed 2.1.2027 | Not started. The built app has the old roles until this slice |
| 0b | Cloud foundation | The current app runs on staging: website, API and database, with sample data and mock sign-in | 28.12.2026, changed 31.12.2026 and 2.1.2027 | Delivered. Publishing results waits for file storage (slice 7b) |
| 0c | Sign-in and email on staging | People sign in with email codes through Cognito, and the app's emails are delivered. Mock sign-in leaves staging | Not yet | After 0b |
| 0d | Operations on staging | Nightly jobs run by themselves, a PR can get its own sandbox, and the tests run on Aurora DSQL every week | Not yet | After 0b. Doesn't need 0c |
| 6 | F9 Competitor pages | Everyone who has competed has a public page and a private record with wins and losses, and an avatar | 25.12.2026 | Delivered |
| 7 | F8, F2 Results after the event | Anyone can see a past competition's placements, matches, brackets and pools. Results are uploaded from JudoShiai after the event and link to competitor pages, and the JudoShiai file carries the entry IDs | 26.12.2026 | Delivered |
| 7b | Publishing results on staging | An organizer can upload and publish a competition's results on staging, and the files are kept in the cloud | 31.12.2026, as step A10 of slice 0b | Not started |
| 8a | API description | The API describes the operations it offers to outside apps, and a pilot guide explains how to use them | 27.12.2026 | Delivered |
| 8b | Pilot access | Each tester has a key that can be revoked, and an environment can be closed to everyone without one | 27.12.2026 | Delivered |
| 9a | F10 Users and roles | Administrators find people, correct their details, give federation roles and shut accounts out | 28.12.2026 | Delivered |
| 9b | F10 Waiting tasks and family help | Every Administrator sees what waits for them, decides guardian requests, removes a guardian and invites people to their own login | 29.12.2026 | Not started |
| 9c | F10 Duplicates and claims | A sign-up is connected to an existing record, and Administrators merge duplicates | Not yet | Before real users (#560) |
| 9d | F10 GDPR requests and audit log | People ask for their data or its deletion, Administrators handle the requests, and the whole audit log can be searched | Not yet | Before real users |
| 9e | F10 Lost sign-in email | An Administrator changes the sign-in email of somebody who has lost access to it | Not yet | Needs sign-in and email delivery (0c) |
| 8c | Import from the current system | Competitions, results and competitor history come from the current system with a repeatable import | Not yet | Planned in detail when the export arrives. Needs the production environment (slice 10), the result files, Q173 and Q174 |
| 8d | Pilot on sample data | The pilot's Android app reads the staging API with sample data | Not yet | Phase 2 of the pilot. Needs A1 to A5 of 0b, a lasting address and the decision of the app's author to join |
| 8e | Pilot on real data | The same app reads real competitions, results and competitor histories | Not yet | The first production release. Needs 8c, 8d, slice 10 and the privacy decisions |
| 8f | API documentation page | Anyone can read the API's documentation on the site and try requests there | 29.12.2026 | Delivered |
| 10 | API to production | A hardened production environment for the first release: the API only, read-only and with a key | Not yet | Doesn't need 0c or 0d (#938) |
| 11 | Whole service to production | The website, sign-in, registration and email are ready for real users, and the system has passed a penetration test | Not yet | After 0c, 0d, 7b and slice 10 |

**Later**, in an order still to be decided. IDs are the acceptance criteria already written; the rest need a spec first.

- **Before real users:**
  - email delivery on AWS with SES, dead letters and bounces (#212), and the notices that wait for it: `AC-REG-021`, `AC-REG-022`, `AC-REG-023`, `AC-CMP-023`. Until then no screen says that an email was sent. Slice 0c;
  - identity claims (#560), slice 9c: `AC-ID-004`, `AC-ID-005`, `AC-ID-006`;
  - GDPR requests, slice 9d;
  - erasing contact details 3 months after a competition: `AC-PRV-001`, slice 11 (#959). The job runner exists.
- **The API as a product, after the pilot (8a to 8e):** registering apps and getting keys without us, terms of use, "Sign in with Judokisa" and write access (§4.19).
- **Following** in two tiers (§4.18), with its Omat blocks and "Show only followed". Needs a feature spec.
- **Live results and match list** (F2, needs ADR-0006), including `AC-CMP-021`, "match coming up" notifications and the front page's "Käynnissä nyt" card.
- **Organizer tools:** the Excel export (`AC-REG-121`), moving an entry into a full category (`AC-REG-015`), registering and promoting over capacity (`AC-REG-106`), licence checks (`AC-REG-108`), late entries, adding and removing entries, closing registration by hand, Analyze.
- **Competition setup:** copying the previous edition (`AC-CMP-007`), info pages and their editor, content blocks on the video page, NTF-CMP-002 and NTF-CMP-003.
- **Bulk, kata and team registration** (F5).
- **Coaches and trusted helpers:** `AC-ID-023`, `AC-ID-024`, `AC-ID-026`, `AC-ID-028`, `AC-AUTH-008`, `AC-AUTH-009`, `AC-AUTH-016`; the notification fix #372 belongs here. Until then coaches and trusted helpers get neither a person's private competitor record nor its settings (avatar and public page visibility) (Q135).
- **Clubs:** the slices in [Parked slices](#parked-slices--clubs-and-suomisport), and the public club page with its members-only list (#316), which needs a requirements change first.
- **Sign-in:** Google, Apple and Microsoft (`AC-ID-002`), passkeys, changing the sign-in email.
- **Referees** (F7), including `AC-CMP-020`, and the parts of **administration** (F10) outside slices 9a to 9d: clubs, result and picture reports, referee licences and the materials library. Each comes with its own feature.

## 3. Slices

Sections of delivered slices keep only their acceptance criteria and what still matters for later work. Their full text is in this file's git history.

### Slice 0a — Local walking skeleton

**Acceptance criteria:** `AC-DEV-001`, `AC-DEV-004`, `AC-PRV-005`, `AC-API-004`, `AC-UI-001`, `AC-UI-002`, `AC-UI-003`, `AC-UI-007`

### Slice 1 — F1 Public calendar

**Acceptance criteria:** `AC-CMP-001`, `AC-CMP-002`, `AC-CMP-003`, `AC-CMP-004`, `AC-CMP-019`, `AC-CLB-001`, `AC-API-005`, `AC-PRV-008`, `AC-UI-004`, `AC-UI-006`

**Not in this slice**, and still not built: following, results, info pages, the map and the invitation PDF (Q98).

### Slice 2 — F3 Mock sign-in

**Acceptance criteria:** `AC-ID-003`, `AC-ID-011`, `AC-ID-014`, `AC-ID-015`, `AC-ID-016`, `AC-AUTH-010`, `AC-AUTH-011`, `AC-AUTH-015`, `AC-DEV-002`

**Still applies:** production refuses mock sign-in. Staging has it from slice 0b until Cognito replaces it in slice 0c (BR-DEV-005, Q220).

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

**Still applies:** a Competition Responsible only reads, until slice 5c. The table is the same component as in slice 4b.

### Slice 4d — F8 Merging classes

**Acceptance criteria:** `AC-REG-112`, `AC-REG-113`, `AC-REG-114`, `AC-REG-115`, `AC-REG-116`, `AC-REG-118`, `AC-REG-119`, `AC-REG-120`

**Still applies:** the staff-only permission action is `registration.move`. Merged classes reach the competition through the JudoShiai file (`AC-REG-111`, `AC-REG-117`, slice 7).

### Slice 5 — F4, F6 Family

**Acceptance criteria:** `AC-ID-007`, `AC-ID-008`, `AC-ID-009`, `AC-ID-010`, `AC-ID-012`, `AC-ID-017`, `AC-ID-018`, `AC-ID-019`, `AC-ID-021`, `AC-ID-022`, `AC-ID-025`, `AC-ID-027`, `AC-ID-030`, `AC-ID-031`, `AC-ID-032`, `AC-ID-033`, `AC-AUTH-002`, `AC-AUTH-003`, `AC-NTF-006`, `AC-NTF-007`, `AC-NTF-008`, `AC-NTF-009`, `AC-NTF-010`, `AC-NTF-011`, `AC-NTF-012`, `AC-NTF-013`, `AC-NTF-014`, `AC-NTF-015`, `AC-NTF-016`, `AC-DEV-006`, `AC-CMP-022`

**Still applies:**
- Nightly jobs are started by hand with `pnpm job` (ADR-0011), and email goes to Mailpit. The schedule on AWS comes with slice 0d (#214), delivery with slice 0c (#212).
- The profile has no change of sign-in email.

**Known gaps** (Markus, 23.12.2026):
- When a child already has a record but no guardian, and is under 13 or has no account, only an Administrator can approve the guardian request, and only through the API (Q134).
- "Who can act for me" shows a coach by name, but a coach link gives no rights yet. Such links exist only in test data (Q135).

### Slice 5b — Omat navigation

**Acceptance criteria:** `AC-UI-011`, `AC-UI-012`, `AC-UI-013`

**Still applies:** the sections of "Kuka voi toimia puolestani" for coaches and helpers stay empty until those slices.

### Slice 5c — Simpler roles

**Outcome:** a competition's staff are Competition Managers and Competition Responsibles. The JudoShiai Operator and Video Operator roles are gone, and managing one competition no longer lets anybody create others (Q225, Q226). The federation roles are Administrator, Commission, Competition Organizer and Maintainer (Q231).

**Agreed for build:** 1.1.2027. On 2.1.2027 Markus added the federation roles (Q231).

**Acceptance criteria:** the changed `AC-AUTH-007`, `AC-ADM-002`, `AC-ADM-003`, `AC-ADM-020`, `AC-CMP-005`, `AC-CMP-008`, `AC-CMP-016`, `AC-CMP-017`, `AC-CMP-018`, `AC-REG-102`, `AC-REG-111`, `AC-REG-112` and `AC-RES-012`, and the new `AC-ADM-031`. Until the slice is built, the tests of the changed ones check the old rules.

**Changes with the code**, because the authorization layer and its tests are generated from `permissions.yaml`, and the API's types from `openapi.yaml`:

| `permissions.yaml` | Change |
|---|---|
| Roles | Add `competition_organizer` (federation). Remove `judoshiai_operator`, `video_operator`, `coordinator`, `course_instructor` and `content_editor`, with their grants |
| `referee_license.maintain` | Add `commission: all` |
| `samurai_cup.generate` (on hold) | The open cell Q8 of `coordinator` moves to `commission` |
| `competition.create`, `competition.create_kv` | Add `competition_organizer: all`, remove `competition_manager` |
| `registration.create`, `registration.edit`, `registration.move`, `registration.manage_waitlist`, `registration.create_person` | Add `competition_responsible: competition` |
| `video.manage` | Add `competition_manager: competition` and `competition_responsible: competition` |
| `results.upload` | Add `competition_manager: competition`, which ends with the competition |
| `referee_invitation.manage`, `open_call.manage`, `referee_directory.browse`, `info_page.edit`, `info_page.notify_registrants` | Add `competition_responsible: competition`. They have no endpoints yet |
| `competition_staff.assign` | The same grants. Its condition follows BR-CMP-024 |

**Notes for building**
- A results client gets its two actions without a role. Issuing upload credentials needs an action of its own, and comes with them in the live results slice. Until then a Competition Manager or an Administrator uploads.
- Existing operator rows are wiped with the development data; there is no conversion. In the seed and sample-data.md, Sanna Lehtinen becomes a Competition Responsible of Lahden Marraskuun Judo 2026, and Mikko Rantanen has no competition role (Markus, 1.1.2027). The captions of design/results-upload-mockup.html and design/navigation-prototype.html, which name their old roles, change too.
- Nobody in the sample data is a Course Instructor or Content Editor. Petri Honkanen, the Coordinator, becomes a Commission member in the seed and sample-data.md. Tests that used him as somebody without rights use Ville Mattila (Maintainer). The texts of the roles in the app and in design/admin-users-mockup.html and design/admin-tasks-mockup.html change too.
- Staging keeps old role rows until its next reset, because the seed only adds rows. A stored role that the matrix doesn't have gives no rights and must not fail the request.
- The Users page explains each federation role (BR-ADM-031), with the same texts as the person's page.
- The page for federation roles gets a row for Competition Organizer, in Finnish "Kilpailujen perustaja" (Markus, 1.1.2027).
- The other decisions of the same day come with their own features: representatives aged 13–17 (Q227, `AC-CLB-015`, `AC-CLB-021`) with the club representatives' tools, and the list of accepted referees (Q228) with referees, as a new action.

### Slice 0b — Cloud foundation

**Outcome:** the app as it is today works end to end on staging: the website and the API, with sample data and mock sign-in. Infrastructure changes are checked offline before they reach AWS, only CI deploys, and merges deploy to staging. Progress is in #751.

**Not in this slice** (Markus, 30.12.2026): Cognito and email (slice 0c), nightly jobs, PR sandboxes and weekly tests on DSQL (slice 0d), and everything that only production needs, such as backups, limits per visitor and data retention (slices 10 and 11).

**Which data is where** (Markus, 28.12.2026; [architecture.md §5](architecture.md#5-environments)):

| Environment | Data | Used for | Exists |
|---|---|---|---|
| Local and CI | Made-up, from `sample-data.md` | Development and tests | Now |
| Staging | Made-up, from `sample-data.md`. Always, also after we go live | The first beta: Judokisa itself, then the API for one outside app (slice 8d). Later, trying out each release | Now |
| Production | Real. The only place for it, including the export from the current system | First the API (slices 10 and 8e), then the whole service (slice 11) | Created in slice 10 |

**Agreed for build:** P1 to P4 and A1 to A6 on 28.12.2026. On 30.12.2026 and 31.12.2026 Markus narrowed A5, added A10 to A13 and moved the rest to other slices. On 2.1.2027 he moved A10 to slice 7b and P3 to slice 0d, so that this slice can close.

**Acceptance criteria:** `AC-PRV-007` and, with A12, `AC-DEV-009` and `AC-DEV-010`. The rest have none of their own, so the agreement covers the needs as listed.

Steps keep their numbers when they move to another slice. A7 is in slice 0c, A8 and the B steps are in slices 10 and 8c, A9 and P3 are in slice 0d, and A10 is in slice 7b.

| # | Need | Notes |
|---|---|---|
| P1, P2, P4 | Guardrails, infrastructure policies and the API's package for Lambda | Delivered (#943, #947, #971) |
| A1 to A4 | Deploys from CI, the database on Aurora DSQL, the API on Lambda behind API Gateway, and migrations, sample data and a smoke test in each deploy | Delivered (#834, #908, #975, #978, #979). Staging sets `JUDOKISA_API_ACCESS` to `open` (Q208) |
| A5 | Basic protection: a cost alert | On staging (PR #1019). Seeing its email arrive and removing its temporary alert are left to #991, outside this slice (Markus, 2.1.2027). API Gateway's throttling and the 30-day log retention exist. Logs contain no keys, search texts or other personal data |
| A6 | The website: server rendering on Lambda, static files on S3, and CloudFront in front of both the site and `/api` | Uses the cache times of [conventions §10](api/conventions.md#10-caching). The site says that it is a test site with made-up data, and search engines are told not to index it. The deploy role needs rights to CloudFront and S3, so a person runs the account setup again |
| A11 | A reset every week, and by hand whenever it is needed: empty the database and load the sample data again (#980) | Both start the same workflow. Keeps the testers' keys and the list of migrations. Never runs at the same time as a deploy. Exists only on staging, so production has nothing that can wipe data |
| A12 | Mock sign-in on staging, open to everyone (Q220, BR-DEV-005) | **After A11.** Anybody can act as any sample person, Administrators included, so the sign-in page asks people to use made-up details. Any email address can sign in, and the weekly reset deletes the accounts that people make (Q222, BR-DEV-013). The key that signs its tokens is made for staging and kept in the secret store |
| A13 | More simultaneous Lambda runs on staging | Delivered (#977). The account's quota is 1,000 instead of 10, and 35 requests at the same moment all got an answer (1.1.2027) |

**Done when** a visitor can use the public pages on staging, sign in as a sample person, register for a competition, and edit a competition as an organizer.

**What still doesn't work on staging after 0b:** publishing results answers 503 until slice 7b. No email is sent, so invitations to guardians and children can't be accepted there. Nothing runs at night, so competitions are completed by hand.

**To settle first:**
- **No shared cache for requests with a key or a session (A6, A12):** CloudFront must not answer them before the key check (BR-API-026), and one person's page must never be shown to another.
- **The address (A6):** the address that CloudFront gives is enough here. The outside app needs a lasting one (slice 8d).

**Verifications:** React Router v8 behind CloudFront (cold start, cache headers, same-origin `/api`) is recorded in ADR-0007, and what is open for Pulumi in ADR-0008.

Local development and the checks of a pull request stay on PostgreSQL within the ADR-0003 SQL subset.

### Slice 0c — Sign-in and email on staging

**Outcome:** people sign in on staging with a code sent by email, as they will in production, and the app's emails are delivered. Mock sign-in is then refused there again (BR-DEV-005).

**Agreed for build:** not yet.

**Acceptance criteria:** `AC-ID-001`, `AC-REG-021`, `AC-REG-022`, `AC-REG-023`, `AC-CMP-023`

| # | Need | Notes |
|---|---|---|
| A7 | Sign-in with Cognito's email one-time codes (ADR-0004) | The sign-in screens get the email and code steps from identity-accounts.md. Verify the points in architecture.md §9. The command for the first Administrator finds the account in Cognito (Q200) |
| E1 | Email delivery with SES: sending, bounces, dead letters and their alerts (#212) | A guard against sending to made-up addresses is in place before the first real message |

**Decide first:** how a tester acts as a sample person when mock sign-in is gone, because sample people have made-up addresses.

### Slice 0d — Operations on staging

**Outcome:** what runs and checks the app without a person is in place, and it is tried on staging before production needs it.

**Agreed for build:** only P3. The needs don't depend on each other.

**Acceptance criteria:** `AC-DEV-003`

| # | Need | Notes |
|---|---|---|
| P3 | Offline preview: `pnpm infra:plan` and a CI step ([ADR-0008](adr/0008-infrastructure-as-code-and-ci-cd.md#test-loop), #997) | Agreed for build on 28.12.2026 in slice 0b, and moved here on 2.1.2027. The trial works. Left: the command and the CI step for the real stack, and showing that they make no calls to AWS. Blocks nothing |
| O1 | Nightly jobs: the schedule, the failure queue and the alerts (#214) | ADR-0011. Retention gets a database role of its own |
| O2 | PR sandboxes, deployed on explicit request (ADR-0008) | `AC-DEV-003` needs one |
| A9 | The integration tests on Aurora DSQL every week ([#919](https://github.com/Judoliitto/judokisa-platform/issues/919)) | Proposed in developer-experience.md §6.1. Needs a new access right from Markus |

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
- The public competitor search gets a lower rate limit of its own, built in slice 11 (`AC-OPS-009`, Q183).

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
- Matches and brackets are public, with limits (Q159). The operator uploads until completion (the Competition Manager from slice 5c), then an Administrator (Q161). Classes made in JudoShiai are published with a warning to the uploader (Q163).
- Results is the first tab once the competition is over (Q169).

**Before real use:**
- Uploaded files are kept in a local folder. Slice 7b brings cloud storage. Migration 0067, which drops columns, runs on DSQL (#698).
- Public results of children belong in the privacy check of Q11 and Q130.
- Not tried yet: results entered with JudoTimer, JudoShiai on Windows, and a screen reader used by a person.
- Whether Finnish competitions scan IDs with JudoWeight is open (Q171).

**Ready for live results later:** the tables, the import service, the linking, the API and the components. New then: the real-time API and its adapter, the sender, its credentials and automatic updating (Q61, ADR-0006).

**Left out:** live results, a real-time API, the Excel export (`AC-REG-121`), the match list, several JudoShiai databases for one competition (Q63), taking results down, results from the current system, the review queue for unlinked results, following.

### Slice 7b — Publishing results on staging

**Outcome:** an organizer can publish results on staging as on the local stack, and the original JudoShiai files are kept in the cloud. Moved out of slice 0b on 2.1.2027 (Markus).

**Agreed for build:** A10 on 31.12.2026, as a step of slice 0b.

**Acceptance criteria:** none of its own. Those of slice 7 keep passing, and `AC-RES-022` holds with the cloud storage too.

| # | Need | Notes |
|---|---|---|
| A10 | Storage for uploaded result files in a private S3 bucket (#995) | Without it, publishing results answers 503. Only the API can use the bucket. CI's right to set rules that expire uploaded files is settled here (#1013). The step also lowers the limit of an upload from 5 MB to 4 MB, in the code and in `BR-RES-017`, because a request through Lambda holds about 4.5 MB (Markus, 31.12.2026) |
| A11 | The weekly reset (#980) deletes the uploaded files too | It already empties the database |

**Done when** an organizer publishes results on staging, and the weekly reset deletes their files.

**Needed by** the whole service in production (slice 11), and perhaps the import's result files (slice 8c). Slices 0c, 0d and 8d don't need it.

### Slices 8a to 8f — API pilot

The API becomes a product in steps. The first user is one pilot: an Android app that shows the calendar, upcoming competitions, results and competitor history. It only reads.

**Agreed for build:** 8a and 8b on 27.12.2026, 8f on 29.12.2026; 8c, 8d and 8e not yet. The acceptance criteria of 8a, 8b and 8f are in [features/open-api.md](features/open-api.md). Those of 8d and 8e are added there, and those of 8c go to `features/migration.md`.

**Order:** 8a and 8b are delivered. 8c waits for the export and the production environment (slice 10). 8d is phase 2 of the pilot: it waits for A1 to A5 of slice 0b and for the author of the app to join. 8e needs 8c, 8d and slice 10. 8f needs only 8a and can be built at any time.

**Decided** (Markus, 27.12.2026):
- The pilot is an Android app.
- It gets the calendar, upcoming competitions, results with matches and brackets, and competitor history from public profiles.
- We get a full export of the current system's database, with its whole history. How much of it is imported depends on how clean the data is.
- The import is repeatable on the real pilot.
- The export is loaded into a new database in the cloud, and the import scripts run there, so the data never leaves the cloud. The details are planned when we have the export.
- The privacy questions are settled before real data goes live.
- Competitor search is offered to outside apps, with a limit (Q175), and the pilot's keys have a limit and an end date (Q176).

#### Slice 8a — API description

**Acceptance criteria:** `AC-API-006`, `AC-API-007`, `AC-API-008`, `AC-API-009`, `AC-API-020`, `AC-API-021` ([open-api.md](features/open-api.md))

**Still applies:**
- Whatever packages the API for deployment must include `specs/api/openapi.yaml`. Without it the API doesn't start.
- The address in the [pilot guide](../apps/api/PILOT-GUIDE.md) is filled in with slice 8d.
- The site's own competitor search has no limit yet (#642).

**Decided** (Markus, 27.12.2026): the pilot gets all public competition data, also matches and brackets (Q159), and competitors' public profiles unless the person has hidden theirs. Private records with losses aren't public, so the pilot doesn't get them.

#### Slice 8b — Pilot access

**Acceptance criteria:** `AC-API-010`, `AC-API-011`, `AC-API-012`, `AC-API-013`, `AC-API-014`, `AC-API-015`, `AC-API-016`, `AC-API-017`, `AC-API-018`, `AC-API-019` ([open-api.md](features/open-api.md))

**Still applies:**
- Closed mode is a temporary exception to `BR-AUTH-022` (public data needs no key), and it ends with the pilot (Q172). Staging doesn't use it (Q208).
- The API description can be read without a key, also in closed mode (Q181, #802).
- Each tester has a key of their own, pasted into the app once and stored encrypted with an Android Keystore key. A key built into the app could be taken out of the app file. If the pilot grows, a key pair made on each phone would protect better.
- The first 10 to 20 testers get their key as text. How it is done for more is open (Q177).

**For the cloud (slices 0b and 8d):**
- Counting requests for the limits works on Aurora DSQL: its tests passed there on 29.12.2026 (#907).
- The nightly `retention` job deletes old `app_requests` rows. The pilot's environment has no nightly jobs before slice 0d (#214), so there the rows stay. The count never reads them.

#### Slice 8c — Import from the current system

**Outcome:** one command brings competitions, results and competitors in from the current system, and can be run again with a newer export.

**What the source has** (from its code, 27.12.2026):
- **The result files aren't in the database.** JudoShiai's files are in folders on the server, so we need a copy of them besides the export.
- Nothing identifies a person across competitions. Each entry is a row of its own with name, club, birth year, gender and grade.
- The oldest results are web pages only. JudoShiai writes `matches.json` only with a certain setting on, and the importer needs it (`BR-RES-017`).

**Where it runs:** in the cloud only, in the production account of [slice 10](#slice-10--api-to-production). The export is loaded into a temporary MySQL database, the scripts read it there and write to Judokisa's database in the same account.

**When the export arrives,** this slice is planned in detail. Until then the steps and rules below are a starting point, and nothing is built.

**Steps**
1. **Look at the data:** a report with counts only: competitions per year, which have complete result files, and how many people look the same, unclear or different. It decides how far back we go.
2. **Competitions and results:** past and upcoming competitions, and results through the import service of slice 7. This is enough for the calendar and results.
3. **People:** results are linked to persons, which gives the competitor history.

**What it needs in the cloud** (moved here from slice 0b on 30.12.2026). If the export is ready before the production account, it stays on the current system's server: staging never holds it, not even for a trial import.

| # | Need | Notes |
|---|---|---|
| B2 | A private, encrypted bucket for the export and the result files | Files go there straight from the current system's server, not through a laptop |
| B3 | A temporary MySQL database that the export is loaded into | Reachable only from inside the account. Deleted when the import no longer needs it |
| B4 | A way to run the import scripts inside the account | The code comes from the repository through a deploy. Only counts and IDs come out |

**Rules to start from**
- **Repeatable:** the source's IDs are stored with ours, so a new run updates the same records and their IDs stay the same in the app. A dry run shows the changes first. What a person hid or had erased in Judokisa stays so.
- **Only what is needed:** the import reads a fixed list of tables and columns. Passwords, contact details and addresses are never read.
- **No invented dates:** only a birth year is known, so the date of birth stays empty. The person then counts as a minor (authorization.md §7).
- **Upcoming competitions** are shown, but nobody can register in the pilot. The current system stays the place to register.
- Tests use invented data in the source's format (hard rule 3). The report and logs contain counts and IDs only.

**Decide first**
- **The network rule (B3, B4):** no Lambda may be in a VPC (architecture.md §4), but a private MySQL database is in one. *Recommended:* run the import as a one-off container task and keep the rule for Lambdas.
- **New services (B3, B4):** the temporary database and the import task need a row in architecture.md §4 and a cost estimate.
- Which account the export is in, who may open it and when it is deleted (Q173).
- How people are matched without a wrong link (Q174). Until then only steps 1 and 2 can be built.
- Results without `matches.json`: placements only, or left out. History needs only placements, but wins by score need matches.
- How often the import is run. Between runs, upcoming competitions in the app are out of date.

#### Slice 8d — Pilot on sample data

**Outcome:** the Android app reads the staging API, with sample data only. The API is open there (Q208), and the app still sends its key, which is checked and counted.

**Needs**
- A1 to A5 of [slice 0b](#slice-0b--cloud-foundation). The app only reads and doesn't sign in, so it needs neither the website nor sign-in.
- An address that stays the same, because the app contains it, and somebody who can change the DNS records. `judokisa.fi/api/v1` goes through CloudFront (ADR-0005).
- The decision of the app's author to join. It is an offer of early access: they get a key and can affect the API while it may still change, and in return give feedback. Until they decide, nothing else waits for this slice.

**Done when** the pilot's app shows all four kinds of data, a revoked key stops working, and the pilot's feedback is in issues.

#### Slice 8e — Pilot on real data

**Outcome:** the same app reads real data from the production account. This is the first production release: the API only, read-only and with a key (Markus, 30.12.2026, Q221).

**Needs**
- [Slice 10](#slice-10--api-to-production), the production environment, and slice 8c, the import. Today's import command refuses anything but a local database (`BR-RES-031`).
- Erasing or hiding a person on request, also after a new import.
- A key for each tester in production. The API there is in closed mode (Q221).

**Blockers to settle first.** Several need the federation, so they should be started early:
- The federation's permission to use the data in the pilot.
- The legal basis (Q11) and the impact assessment (DPIA, §7).
- Whether birth years and competitor pages of minors are shown (Q130).
- The pilot's role in data protection and the terms it accepts, including what the app may store on a phone (Q39).
- Names of people who asked to be removed (Q13).

This is still before production in the sense of AGENTS.md "Compatibility": the API may change and the data may be wiped and imported again.

#### Slice 8f — API documentation page

**Acceptance criteria:** `AC-API-022`, `AC-API-023`, `AC-API-024`, `AC-API-025`, `AC-API-026`, `AC-API-027`, `AC-API-028` ([open-api.md](features/open-api.md))

**One issue:** #762. The page, the footer link, and the page in the browser tests' [route list](../tools/e2e/routes.mjs).

**Decided** (Markus, 29.12.2026): the viewer is Scalar, and the web app hosts it. The footer links to the page (Q217).

**Not in this slice:** operations offered and described only to certain customers (Q218).

### Slices 9a to 9e — Administration

Today an Administrator's work needs a developer or the API. These slices give Administrators their own pages under "Ylläpito". The rules of 9a are in [features/admin.md](features/admin.md) and those of 9b in [features/admin-tasks.md](features/admin-tasks.md). The rest are written when each slice is planned.

**Agreed for build:** 9a on 28.12.2026, with the screens of [design/admin-users-mockup.html](design/admin-users-mockup.html). 9b on 29.12.2026, with the screens of [design/admin-tasks-mockup.html](design/admin-tasks-mockup.html). 9c, 9d and 9e not yet.

**Order:** 9a first, because the others use its search and person page. 9b next, because 9c and 9d add their tasks to its highlight. 9c and 9d must be done before real users sign up. 9e waits for sign-in.

**Decided** (Markus, 28.12.2026):
- There is always an active Administrator, and nobody removes their own Administrator role (Q184).
- The first Administrator is made with a command (Q185).
- An Administrator opening another person's page is recorded (Q186), at most once an hour for the same person (Q196).
- Federation roles have no age limit, but the age rules still hold for the holder's own record (Q187).
- When a corrected date of birth no longer fits a category, the entries stay and are flagged for the Competition Manager (Q189).
- The administration has its own tab, apart from Omat (Q190).
- An Administrator is "Pääkäyttäjä" in Finnish. The other role names are those of the mockup.
- Giving the Administrator role asks for the person's name, and shutting out an account warns if a child is left with nobody who can sign in for them.
- Creating a person from scratch and a second sign-in factor (Q40) are left out for now.

#### Slice 9a — Users and roles

**Acceptance criteria:** `AC-ADM-001`, `AC-ADM-002`, `AC-ADM-003`, `AC-ADM-004`, `AC-ADM-005`, `AC-ADM-006`, `AC-ADM-007`, `AC-ADM-008`, `AC-ADM-009`, `AC-ADM-010`, `AC-ADM-011`, `AC-ADM-012`, `AC-ADM-013`, `AC-ADM-014`, `AC-ADM-015`, `AC-ADM-016`, `AC-ADM-017`, `AC-ADM-018`

**Notes for building**
- The header's links are the same for every visitor today, so that cached pages fit everybody. "Ylläpito" appears once the session is restored, last in the row, so nothing else moves.
- An Administrator's rights cover every record today, also their own. BR-ADM-009 needs a check in the authorization layer for a minor's own record.
- The site's Finnish texts say "ylläpitäjä" on 17 lines of `fi.json`. Those that mean the Administrator change to "pääkäyttäjä".
- With five tabs the header is tight at 1024 px, and the mockup narrows the gaps up to 1151 px. Check it also with a long name and in English.
- New in packages/ui: a fourth navigation section, a link shown by role, and a count on a `TabNav` item (the last only from 9b).
- Changing details already works in the API (`updatePerson`), and so does the change of account status, but without a reason or an audit entry.
- `getPerson` starts to write an audit entry when an Administrator opens somebody's details. That is new for a `GET`.
- The rule that one Administrator always stays also holds on Aurora DSQL when two changes happen at the same moment: its tests passed there (#907).
- It can be built and shown on the local stack. On staging it needs mock sign-in (A12 of slice 0b).

#### Slice 9b — Family and access help

**Acceptance criteria:** `AC-ADM-019`, `AC-ADM-020`, `AC-ADM-021`, `AC-ADM-022`, `AC-ADM-023`, `AC-ADM-024`, `AC-ADM-025`, `AC-ADM-026`, `AC-ADM-027`, `AC-ADM-028`, `AC-ADM-029`, `AC-ADM-030`, `AC-NTF-017`, and the changed `AC-NTF-012`

**Screens:** [design/admin-tasks-mockup.html](design/admin-tasks-mockup.html)

- The highlight: every Administrator sees on any page how many tasks wait for them, and Omat links to them (Markus, 29.12.2026). 9c and 9d add their own kinds.
- A list of the guardian requests that only an Administrator can decide. It closes the known gap of slice 5 (Q134).
- The other open guardian requests, which the family can decide, in a group of their own: who can approve them, and deciding them with a recorded check (Q224, added 31.12.2026). The mockup doesn't show this group.
- Removing a guardian, and inviting a person to their own login.

**Notes for building**
- Deciding, removing and inviting work in the API today. New are the number, the list, how a guardianship or an address was checked, the refusal of BR-ADM-025, and what `getUser` tells of links and invitations.
- An Administrator can remove the other guardian of their own child today, and decide another person's request about a child they have asked for themselves. BR-ADM-025 needs a check in the authorization layer (authorization.md §6.3).
- Emails: `NTF-ID-009` goes to Administrators only about requests that wait for one (Q213), and `NTF-ID-016` is new (Q214). They reach only Mailpit until #212.
- `listDelegationRequestsToDecide` is each person's own list. It stays as it is.
- The cached, server-rendered pages are the same for everybody. The number appears once the session is restored, like "Ylläpito", and nothing else may move.
- New in packages/ui: a number that can be read on the navy header, on Valikko's button and row, and on a `TabNav` item. `CountBadge` is navy and can't be seen there.
- The seed has no request that waits for an Administrator, and only one Administrator. Add both requests of admin-tasks.md §7 and a second Administrator to sample-data.md and the seed, without breaking the tests that count on one.
- The notes about checks are only in the audit entries. When exports and erasure are built (9d), exports leave the notes out (Q216) and erasure clears them (privacy-and-data.md §5).
- The number and Omat's notice are added to design-system.md §5.3 when they are built.

#### Slice 9c — Duplicates and claims

Issue #560: `AC-ID-004`, `AC-ID-005`, `AC-ID-006`, the missing history request, and the queue in which Administrators merge records.

#### Slice 9d — GDPR requests and the audit log

- Asking for one's data or its deletion, and the Administrator's list of requests ([privacy-and-data.md §5](privacy-and-data.md)). The federation's answers to Q11 and Q13 affect it.
- The audit log of the whole system, with search by person, action and time.

#### Slice 9e — Lost sign-in email

Changing the sign-in email of somebody who can't use the old one any more (BR-ID-030). Moved out of 9b on 29.12.2026: it needs Cognito sign-in, and its notices need email delivery (both slice 0c).

### Slice 10 — API to production

**Outcome:** a production environment that is safe for real data and serves the first release, slice 8e: outside apps read competitions, results and public competitor profiles with a key. It has no website, no sign-in and no writes from outside (Q221). Progress is in #938.

**Agreed for build:** not yet. Acceptance criteria are written when the slice is planned in detail. It needs A1 to A5 of slice 0b, not slices 0c and 0d.

| # | Need | Notes |
|---|---|---|
| B1 | The production account, with its own state backend and deploy role | The account type is settled first, see below |
| B5 | Access only for people whom the federation has approved, with a second factor and every session recorded | operations.md §11 |
| B6 | The API and its database in production | Same code as on staging, in closed mode and without sample data, mock sign-in or the weekly reset. The key command works against it |
| B7 | Point-in-time recovery from the start (#920) | Only in production. The steps of a restore are written down and tried once |
| B8 | Alerts and a health check: service down, errors and cost (#973, operations.md §7) | The health check needs a public permission from Markus |
| B9 | Enough simultaneous Lambda runs | A person asks AWS for 1,000 ([architecture.md §5](architecture.md#5-environments)) as soon as the production account exists (B1), and a burst of requests checks it. Staging's higher quota doesn't cover production |
| A8 | Indexes, and cheaper queries on DSQL (#917, then #918) | Before the import loads real data |
| H1 | Narrower CI roles in AWS | The deploy role can reach the database as admin through an app role (#820), and the preview role can read secret values in the Pulumi state (#821). A person runs the account setup again |
| H2 | An approved release for production, with a smoke test and rollback (`AC-OPS-003`) | operations.md §5: a release tag, approved by a Maintainer. Agents can merge to `main` without a person, so a merge must never be enough to change production |
| H3 | Dependency scanning and updates | operations.md §6. Not built yet |
| H4 | Security alerts | operations.md §7: root sign-in, changes to IAM and to the audit table's grants |

The limits of each key are built (slice 8b), and API Gateway's throttling covers calls without one.

**Stays in other slices:** the import and its infrastructure (8c), and the privacy decisions and the DPIA (8e).

**Decide first: the account type (B1).** Staging is an AWS *project*, owned by the federation. Everybody invited to it is an admin, so "only CI deploys" is an agreement there. AWS WAF with CloudFront and copies to a second region don't work in a project. All three are solved by activating AWS's advanced features, which creates the organization and can't be undone. *Recommended:* do it before the production account is created. Staging stays in its project.

### Slice 11 — Whole service to production

**Outcome:** the website, sign-in, registration and email run in production for real users, and the system has passed a penetration test. Tracking starts when slice 10 is under way.

**Agreed for build:** not yet. This is a first grouping, extended closer to the rollout. It needs slices 0c, 0d, 7b and 10.

**Acceptance criteria so far:** `AC-OPS-008`, `AC-OPS-009`, `AC-PRV-001`

| # | Need | Notes |
|---|---|---|
| W1 | The website, file storage, sign-in, email and nightly jobs in production | Same code as in slices 0b, 0c, 0d and 7b. The API opens to callers without a key |
| W2 | Limits per visitor with AWS WAF, also for competitor search (#642, #810) | Isn't available in an AWS project |
| W3 | Caching and crawlers, decided from the [current site's traffic](research/current-site-usage.md) (#909) | Needs the logs of a busy weekend |
| W4 | Full backups: copies in a second region and the quarterly restore test | operations.md §9. B7 of slice 10 comes first |
| W5 | The missing steps of the retention job (#959) | The first release has no contact details or audit entries old enough to erase |
| W6 | Writes that can pass DSQL's row limit: long waiting lists and very large competitions (#571) | The first release has no such writes |
| W7 | The remaining alerts and the competition-day dashboard | operations.md §7 |
| H5 | Security headers and `security.txt` | §7 Security: HSTS and a strict Content Security Policy |
| H6 | A second sign-in factor for federation roles | Only if Q40 says so |
| H7 | A check against OWASP ASVS level 2, then a penetration test | Last, because it tests the finished system. Leave time to fix what it finds |

**Stays in other slices:** identity claims (9c), GDPR requests (9d) and a lost sign-in email (9e).

**Decide first:**
- Whether federation roles need a second factor (Q40).
- Who carries out the penetration test, and its budget. It probably has to be booked well before the launch.

### Parked slices — Clubs and SuomiSport

**Not agreed for build. Don't pick these up.** Markus parked them on 25.12.2026 until we know whether Judokisa gets people's clubs from SuomiSport (Q15, Q146, Q147). If it does, §5 SuomiSport-owned Fields makes the club read-only in Judokisa, and most of "My clubs" isn't needed. They get a number and a place in the order when Markus takes them up.

**Until then** nobody can change a club in Judokisa. A guardian can choose one when adding a child. An adult who signs up can't compete for a club, and a child who changes clubs stays in the old one.

| Slice | Outcome | Acceptance criteria | What the answer changes |
|---|---|---|---|
| Clubs from SuomiSport | A person's club comes from SuomiSport and is shown as such | Written when the sync is taken off hold (§4.9, Q21) | Built only if SuomiSport provides the clubs |
| My clubs | The person, if 13 or older, or their guardian sees the person's clubs, asks to join an approved club, cancels a request and leaves a club | `AC-CLB-007`, `AC-CLB-009`, `AC-CLB-010`, `AC-CLB-011`, `AC-CLB-019`, `AC-CLB-020` | Built if SuomiSport doesn't provide the clubs, or comes too late. Otherwise perhaps only for people who aren't in SuomiSport |
| Club representatives' tools | Becoming a representative, the member and previous competitor lists, adding and confirming members, club names typed in by users, vouching for guardians and club blocks | `AC-CLB-002` to `AC-CLB-006`, `AC-CLB-008`, `AC-CLB-012` to `AC-CLB-017`, `AC-CLB-021`, `AC-ID-020`, `AC-ID-029` | Representatives are needed either way. Adding and confirming members may not be |

**If "My clubs" is taken up as it is**, decide first:
- Confirming and rejecting would work only through the API, for representatives and Administrators, until the representatives' tools are built. Nobody is notified (`NTF-CLB-001` to `NTF-CLB-003`), so a request can wait long. The person can compete for the club meanwhile (BR-CLB-008); its representatives can't act for them.
- Only clubs in the list can be chosen.
- No prototype shows the screens, so they need a mockup that Markus has reviewed.
- The database allows one membership row per person and club, so rejoining a club while keeping the history needs a migration.

## 4. Progress

Progress is measured, not ticked: an AC is done when a test named after it passes in CI. On 26.12.2026 every AC of the delivered slices had one. The per-slice report that CI should post on every merge to main isn't built yet; until it is, the check is made from the CI test logs when a slice ends. This file changes only when scope or order changes.

## 5. Open questions

Slices not yet agreed list theirs under "Decide first". Questions found while building go to open-questions.md with a working assumption, and the slice keeps going on that assumption.
