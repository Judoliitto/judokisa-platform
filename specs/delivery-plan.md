# Delivery plan

| | |
|---|---|
| **Status** | Draft |
| **Requirements** | [§1](requirements/1-overview.md), [§7](requirements/7-non-functional.md) |
| **Depends on** | Every feature spec it lists; developer-experience.md; ADR-0003, ADR-0004, ADR-0007, ADR-0008 |
| **Last updated** | 25.12.2026 |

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
| 3 | F8 Competition setup | An Administrator creates a competition; its manager sets it up, staffs, publishes and completes it | 21.12.2026 | Delivered |
| 3b | Phone navigation and Omat | The bottom bar, Valikko, the account menu, a first Omat page and competition search (Q109) | 22.12.2026 | Delivered |
| 4 | F4 Registration | An adult registers themselves, and a guardian registers their children, with capacity, a waiting list, withdrawal and My registrations | 22.12.2026 | Delivered |
| 4b | F2 Public competitor list | Anyone can filter, search and sort the competitors of a competition | 23.12.2026 | Delivered |
| 4c | F8 Organizer's competitor list | Organizers see every entry; the manager edits, withdraws and promotes from the waiting list | 23.12.2026 | Delivered |
| 4d | F8 Merging classes | The manager moves entries from classes with too few competitors to another class in one action | 25.12.2026 | Delivered |
| 5 | F4, F6 Family | A guardian adds a child, a teen approves her guardian, a child gets their own login, and guardian rights end at 18. The job runner and local email | 23.12.2026 | Delivered |
| 5b | Omat navigation | Omat is the hub of the personal pages, with a shorter menu and a way back from every subpage (Q144) | 25.12.2026 | Delivered |
| 0b | Cloud foundation | Pulumi stacks, CI deploys, preview and staging; the AWS verifications; real email-code sign-in with Cognito | Not yet | Waits for the AWS account |
| 6 | F9 Competitor pages | Everyone who has competed has a public page and a private record with wins and losses, and an avatar | 25.12.2026 | Delivered |
| 7 | F8, F2 Results after the event | Anyone can see a past competition's placements, matches, brackets and pools. Results are uploaded from JudoShiai after the event and link to competitor pages, and the JudoShiai file carries the entry IDs | 26.12.2026 | Next |

**Later**, in an order still to be decided. IDs are the acceptance criteria already written; the rest need a spec first.

- **Before real users:**
  - email delivery on AWS with SES, dead letters and bounces (#212), and the notices that wait for it: `AC-REG-021`, `AC-REG-022`, `AC-REG-023`, `AC-CMP-023`. Until then no screen says that an email was sent. Needs slice 0b;
  - identity claims (#560): `AC-ID-004`, `AC-ID-005`, `AC-ID-006`;
  - erasing contact details 3 months after a competition: `AC-PRV-001`. The job runner exists.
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

**Still applies:** the staff-only permission action is `registration.move`. Organizers can use merged classes at a competition only once the JudoShiai export exists (`AC-REG-111`, `AC-REG-117`, planned for slice 7).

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

Waits for the AWS account (Markus, 20.12.2026). Slice 0b adds Cognito email-code sign-in to the account flow built in slice 2 (AC-ID-001) and verifies that the preview API rejects a token from the slice 2 local issuer (AC-DEV-003).

**Outcome:** pull requests get a preview stack, merges deploy to staging, and sign-in in deployed environments uses email codes through Cognito. The slices built so far run on AWS.

**Agreed for build:** not yet.

**Builds**
- Pulumi stacks for preview and staging (ADR-0008); the OIDC deploy roles; the CI deploy jobs; the infrastructure policy check.
- Cognito with email one-time codes and SES (ADR-0004). The sign-in screens get the email and code steps from identity-accounts.md, and mock sign-in is refused there (BR-DEV-005).
- CloudFront, WAF and rate limits in front of the web and API Lambdas.

**Acceptance criteria:** `AC-DEV-003`, `AC-ID-001`, `AC-PRV-007`, `AC-OPS-008`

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
- Matches and placements come from the seed only (sample-data.md §6). Slice 7 brings real results; until then entries in other past competitions show without a placement.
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

**Agreed for build:** 26.12.2026, when Markus merges the pull request with this plan. Specs: [results-interface.md](features/results-interface.md) and [results-judoshiai-files.md](features/results-judoshiai-files.md). The public pages follow the [mockup](design/results-mockup.html), variant B.

**Outcome:** anyone can open a past competition, find a class and see its placements and matches, as a bracket, a pool table or a list. Results are uploaded after the event, and competitor pages show them.

| Part | What it gives | Acceptance criteria |
|---|---|---|
| 7a Seeing results | The public pages, on made-up results loaded by the real import code | `AC-RES-001`, `AC-RES-002`, `AC-RES-003`, `AC-RES-004`, `AC-RES-005`, `AC-RES-006`, `AC-RES-007`, `AC-RES-008`, `AC-RES-009`, `AC-RES-010`, `AC-RES-011`, `AC-RES-016`, `AC-RES-017`, `AC-RES-019`, `AC-RES-024`, `AC-RES-025`, `AC-RES-026`, `AC-RES-027`, `AC-RES-028`, `AC-RES-029`; last and optional `AC-RES-023` |
| 7b Uploading | Check, preview, publish and correct in the browser | `AC-RES-012`, `AC-RES-013`, `AC-RES-014`, `AC-RES-015`, `AC-RES-018`, `AC-RES-020`, `AC-RES-021`, `AC-RES-022` |
| 7c JudoShiai file | The CSV with entry IDs and the out-of-date warning; makes the merged classes of slice 4d usable | `AC-REG-111`, `AC-REG-117`, `AC-AUTH-006` |

**Decided** (Markus, 26.12.2026):
- **Results are our own model, not JudoShiai's files.** Tables, API and pages use Judokisa's terms. One adapter knows the file format and hands neutral results to one import service. A real-time API can later be a second adapter (`BR-RES-029`). It isn't designed or built here.
- Results can be imported with a local command, so the pages and trial runs don't wait for 7b.
- **Real JudoShiai files never enter the repository.** Trial runs use invented people (`BR-RES-032`). The importer may also be tested against the old site's real files, on a developer's computer and in memory only, never in CI (`BR-RES-033`).
- The upload screens may be built after an independent agent has reviewed their mockup, without waiting for Markus.
- Matches and brackets are public, with limits (Q159). The medal table is last and optional (Q160). The operator uploads until completion, then an Administrator (Q161). Four draw systems are drawn (Q162). Classes made in JudoShiai are published with a warning to the uploader (Q163).
- The Excel export is split from `AC-REG-111` into `AC-REG-121`, for a later slice.

**Order:** 7a, 7b, 7c, after a check of JudoShiai's real files (7.0). 7c touches other files and can be built beside 7a. For a real competition it is needed first: without entry IDs in JudoShiai, results link to nobody. If a pilot competition gets a date, 7c goes first.

**Steps.** Each is about one issue and one pull request. Models are the grades of AGENTS.md; "Stronger" is for work where a quiet mistake is costly.

| Step | Work | Main files | Criteria | After | Model |
|---|---|---|---|---|---|
| 7.0 | **Done 26.12.2026 ([#649](https://github.com/Judoliitto/judokisa-platform/issues/649)).** *Trial run, no product code:* a real JudoShiai in Docker, built from his local source checkout, with invented competitors: import a CSV with entry IDs, fight classes of 2 to 32 competitors, "Print All". Of its output, only the result files are kept, as test files (7.0b) | — | None. Done when assumptions A1–A4, A6 and A10 of results-judoshiai-files.md are each confirmed, corrected or listed as open | — | General-purpose |
| 7.0b | Correct the assumptions, the generator of the test files and their README by the findings of 7.0 | `packages/db` test files, results-judoshiai-files.md, research note | None. The test files match what JudoShiai writes | 7.0 | General-purpose |
| 7.1 | The neutral results; the JudoShiai file adapter, alone in its own folder; working out the structure from neutral matches. Pure code without a database | new `packages/results` | Unit tests for `BR-RES-012`, `BR-RES-014`, `BR-RES-017` to `BR-RES-020`, `BR-RES-029`, `BR-RES-030`, `BR-RES-034` to `BR-RES-038` | 7.0b | Stronger |
| 7.1b | The check of real files in memory, and one run of it by hand against the old site's files (`contests/r1210/files`). Reports only counts and error types | `packages/results` | `AC-RES-027` | 7.1 | Stronger |
| 7.2a | Tables; the one import service with linking and replacing in batches; the local import command | `packages/db`, `apps/api/src/results` (import) | `AC-RES-016`, `AC-RES-020` (import part), `AC-RES-024` (import part), `AC-RES-025`, `AC-RES-026` | 7.1 | Stronger |
| 7.2b | Records read the shown results, and the winner and win reason instead of JudoShiai's win code and points; a made-up competition with varied classes in sample-data.md and the seed | `apps/api/src/records`, `packages/db` seed, sample-data.md | `AC-RES-019` | 7.2a | Stronger |
| 7.3 | `listCompetitionResults` and `getClassResults`, with name links and the one rule for what is public; `getCompetition` gives the tab | `apps/api/src/results` (read), `openapi.yaml` | API part of `AC-RES-001`, `AC-RES-002`, `AC-RES-008`, `AC-RES-009`, `AC-RES-024` | 7.2b | Stronger |
| 7.4 | Components: match, bracket, pool table, placements | `packages/ui`, design-system.md | Component tests for `BR-RES-008` to `BR-RES-013` | — | General-purpose |
| 7.5 | Tulokset tab: classes, placements, category choice and search | `apps/web` tab route | `AC-RES-001`, `AC-RES-002`, `AC-RES-017` | 7.3, 7.4 | General-purpose |
| 7.6 | Class page: bracket, pools, list | `apps/web` class route | `AC-RES-003` to `AC-RES-011`, `AC-RES-028`, `AC-RES-029` | 7.3, 7.4 | General-purpose |
| 7.7 | File storage behind an interface, a local folder until slice 0b; `uploadResults` with dry run, `listResultsUploads`, on the same adapter and import service | `apps/api/src/results` (upload), `apps/api/src/storage`, `openapi.yaml` | `AC-RES-012`, `AC-RES-020`, `AC-RES-021`, `AC-RES-022` | 7.2a | Stronger |
| 7.8 | *Mockup, no product code:* the upload screens, a class that isn't finished ("Kesken"), and a pool from which someone withdrew. Reviewed by an independent agent; it doesn't wait for Markus, who can ask for changes later | `specs/design` | None | — | General-purpose |
| 7.9 | Upload screens for the operator and Administrators | `apps/web` management route | `AC-RES-013`, `AC-RES-014`, `AC-RES-015`, `AC-RES-018` | 7.7, 7.8 reviewed | General-purpose |
| 7.10 | JudoShiai CSV with the entry ID in its short form (`BR-RES-036`), record of downloads, out-of-date check | `apps/api/src/registration`, `packages/db`, `openapi.yaml` | `AC-REG-111`, `AC-REG-117`, `AC-AUTH-006` | —; the findings of 7.0 before it is done | General-purpose |
| 7.11 | Download and warning on the organizers' Competitors tab | `apps/web` manage-competitors | Screen part of `AC-REG-117` | 7.10 | Lightweight |
| 7.12 | The whole flow end to end; reference screenshots; a trial run through JudoShiai with Judokisa's own CSV and invented people | `tools/e2e` | All but `AC-RES-023` | 7.6, 7.9, 7.11 | General-purpose |
| 7.13 | *Last and optional:* medal table by club | API read, tab | `AC-RES-023` | 7.5, 7.12 | Lightweight |

**In parallel** (at most three at a time):
1. 7.0, 7.4 and 7.10 share no product files. 7.8 can take any free place. 7.0b and then 7.1 follow 7.0.
2. 7.2a, then 7.2b, with 7.1b and 7.11. The migrations of 7.2a and 7.10 only add files; the later one takes the next numbers.
3. 7.3 and 7.7 both add to `openapi.yaml` and the route list, additions only. The second merges main and runs the checks again.
4. 7.5, 7.6 and 7.9 are separate routes. All add to the translation files, additions only.

**Why the check comes first:** the test files were written from JudoShiai's source, not by running it, and 7.1 and every later step are tested against them. The form of the files was checked against one real export of the current system on 25.12.2026; no data from it was kept. The run of 26.12.2026 confirmed how a walkover and a third shido are marked and that the entry ID comes back, and corrected the time in golden score, the default pool points and the length of the ID ([results-judoshiai-files.md §8](features/results-judoshiai-files.md#8-assumptions)). Its files are now test files beside the generated ones.

**Known when planning:**
- JudoShiai's 10, 7, 5 and 1 are codes for how a match was won. Pool tables use the points of the Finnish competition rules, 100, 10 and 1 (`BR-RES-034`), and official places always come from the results.
- The seeded matches have no source, so an import would put duplicates beside them. A file import therefore replaces everything for the competition (`BR-RES-023`).
- In the files, Aino's opponents in Savon Judo 2026 have no entry ID, while the seed links them. Step 7.2b therefore uses a competition of its own for the demo data, so the criteria of slice 6 stay true.
- In a bracket of eight the first round is the quarter-final. sample-data.md §6.3 calls Aino's first match in Savon Judo 2026 "Round 1", so that row changes in step 7.2b.
- A real competition can pass the limit of 3,000 changed rows in one transaction (ADR-0003), so replacing is done in batches (`BR-RES-024`).
- JudoShiai's bracket tables are GPL and are not copied. The structure is worked out from the matches (results-interface.md §6.1).

**Ready for live results later:** the tables, the import service, the linking, the API and the components. New then: the real-time API and its adapter, the sender, its credentials and automatic updating (Q61, ADR-0006).

**Not in this slice:** live results, a real-time API, the Excel export (`AC-REG-121`), the match list, several JudoShiai databases for one competition (Q63), taking results down, results from the current system, the review queue for unlinked results, following.

When the AWS account is ready, slice 0b can run before or after slice 7.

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

Progress is measured, not ticked: an AC is done when a test named after it passes in CI. On 25.12.2026 every AC of the delivered slices had one. The per-slice report that CI should post on every merge to main isn't built yet; until it is, the check is made from the CI test logs when a slice ends. This file changes only when scope or order changes.

## 5. Open questions

Slices not yet agreed list theirs under "Decide first". Questions found while building go to open-questions.md with a working assumption, and the slice keeps going on that assumption.
