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
| 6 | F9 Competitor pages | Every judoka has a public page and a private record with wins and losses, and an avatar | Not yet | Proposed |
| 7 | F8, F2 Results after the event | The JudoShiai export and the import of final results: a public Results tab, and real data for the competitor pages | Not yet | Proposed |

**Later**, in an order still to be decided. IDs are the acceptance criteria already written; the rest need a spec first.

- **Before real users:**
  - email delivery on AWS with SES, dead letters and bounces (#212), and the notices that wait for it: `AC-REG-021`, `AC-REG-022`, `AC-REG-023`, `AC-CMP-023`. Until then no screen says that an email was sent. Needs slice 0b;
  - identity claims (#560): `AC-ID-004`, `AC-ID-005`, `AC-ID-006`;
  - erasing contact details 3 months after a competition: `AC-PRV-001`. The job runner exists.
- **Following** in two tiers (§4.18), with its Omat blocks and "Show only followed". Needs slice 6 and a feature spec.
- **Live results and match list** (F2, needs ADR-0006), including `AC-CMP-021` and "match coming up" notifications.
- **Organizer tools:** moving an entry into a full category (`AC-REG-015`), registering and promoting over capacity (`AC-REG-106`), licence checks (`AC-REG-108`), late entries, adding and removing entries, closing registration by hand, Analyze.
- **Competition setup:** copying the previous edition (`AC-CMP-007`), info pages and their editor, content blocks on the video page, NTF-CMP-002 and NTF-CMP-003.
- **Bulk, kata and team registration** (F5).
- **Coaches and trusted helpers:** `AC-ID-023`, `AC-ID-024`, `AC-ID-026`, `AC-ID-028`, `AC-AUTH-008`, `AC-AUTH-009`, `AC-AUTH-016`; the notification fix #372 belongs here.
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
- Haku searches competitions only. Competitor and club search come with their pages.
- The F1, F3 and F8 reference screenshots at 390 px are older than this navigation (design-system.md §5.3).

### Slice 4 — F4 Registration

**Acceptance criteria:** `AC-REG-001`, `AC-REG-002`, `AC-REG-003`, `AC-REG-004`, `AC-REG-005`, `AC-REG-006`, `AC-REG-007`, `AC-REG-008`, `AC-REG-009`, `AC-REG-010`, `AC-REG-011`, `AC-REG-012`, `AC-REG-013`, `AC-REG-014`, `AC-REG-016`, `AC-REG-017`, `AC-REG-018`, `AC-REG-019`, `AC-REG-020`, `AC-CMP-011`, `AC-CMP-012`, `AC-AUTH-001`, `AC-AUTH-004`, `AC-AUTH-005`, `AC-AUTH-014`, `AC-API-001`, `AC-API-003`, `AC-DEV-005`

**Still applies:**
- Every feature sends notifications through the notification service, which decides recipients, grouping and texts (ADR-0012).
- Moving into a full category is refused with 409 `category_full`.

### Slice 4b — F2 Public competitor list

**Acceptance criteria:** `AC-REG-024`

**Still applies:** the screen follows `design/competitor-list-mockup.html`. Names in the list are not links yet.

### Slice 4c — F8 Organizer's competitor list

**Acceptance criteria:** `AC-REG-101`, `AC-REG-102`, `AC-REG-103`

**Still applies:** a Competition Responsible only reads. The table is the same component as in slice 4b.

### Slice 4d — F8 Merging classes

**Acceptance criteria:** `AC-REG-112`, `AC-REG-113`, `AC-REG-114`, `AC-REG-115`, `AC-REG-116`, `AC-REG-118`, `AC-REG-119`, `AC-REG-120`

**Still applies:** the staff-only permission action is `registration.move`. Organizers can use merged classes at a competition only once the JudoShiai export exists (`AC-REG-111`, `AC-REG-117`, proposed for slice 7).

### Slice 5 — F4, F6 Family

**Acceptance criteria:** `AC-ID-007`, `AC-ID-008`, `AC-ID-009`, `AC-ID-010`, `AC-ID-012`, `AC-ID-017`, `AC-ID-018`, `AC-ID-019`, `AC-ID-021`, `AC-ID-022`, `AC-ID-025`, `AC-ID-027`, `AC-ID-030`, `AC-ID-031`, `AC-ID-032`, `AC-ID-033`, `AC-AUTH-002`, `AC-AUTH-003`, `AC-NTF-006`, `AC-NTF-007`, `AC-NTF-008`, `AC-NTF-009`, `AC-NTF-010`, `AC-NTF-011`, `AC-NTF-012`, `AC-NTF-013`, `AC-NTF-014`, `AC-NTF-015`, `AC-NTF-016`, `AC-DEV-006`, `AC-CMP-022`

**Still applies:**
- Nightly jobs are started by hand with `pnpm job` (ADR-0011), and email goes to Mailpit. The schedule on AWS comes with slice 0b (#214), delivery with #212.
- The profile has no picture, public page visibility or change of sign-in email.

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

*Proposed. Not agreed for build.*

**Outcome:**
- **Public page**, no sign-in: avatar, name, club, competitions with placements, podium counts and wins by winning score (§4.17). Names in the public competitor lists link to it, and Haku finds competitors.
- **Private record** for the athlete, their guardians and others who may see it: the same, plus losses, win percentage and every match with its opponent, result and winning score. A guardian opens it from Henkilöt, the athlete from Omat.
- **Avatar:** the person, or a guardian for a child under 13, picks one from a ready-made set. Without a choice the initials stay.
- **Visibility:** the athlete or a guardian can hide the public page. It then disappears from Haku and the links.

**Data:** the Match and Placement tables, filled from the seed only (sample-data.md §6). Most of Aino's past competitions must be added to the seed first. Slice 7 brings real results. Entries in past competitions show without a placement until then.

**Needs before it can be agreed:**
- `features/competitor-record.md` with its business rules and acceptance criteria (area code `REC`); it doesn't exist yet;
- mockups of the public page, the private record and the avatar picker at 390 and 1440 px, reviewed by Markus;
- a set of avatar pictures with a licence that fits CC BY 4.0;
- the answers listed under "Decide first".

**Already there:** the F9 flow in the design prototype, the permission actions `competitor_page.view_public` and `competitor_record.view_full`, the `Avatar` component, person IDs in the public list, and Aino Koskinen's record in the sample data.

**Decide first:**
- Do losses stay private? Q32 says the public page shows wins but not losses. *Proposal: keep Q32.*
- Ready-made avatars only, or photos too? Photos need file storage, image processing, reporting and removal, and most would be of children. *Proposal: avatars now, photos in a later slice.*
- §4.17 says Yuko appears only in results before 2017, but the IJF brought it back in 2025. *Proposal: correct §4.17 and show Yuko like the other scores.*

**Check before launch, not before building:** a page that collects a child's results in one place goes further than a name in a list, so it belongs in the privacy check of Q11 and Q130.

**Not in this slice:** photos and picture reports, head-to-head, season filters, reporting a wrong or missing result, following, results from the current system.

### Slice 7 — F8, F2 Results after the event

*Proposed. Not agreed for build.*

**Outcome:**
- The Competition Manager downloads the JudoShiai file with entry IDs, and is warned when it is out of date. This also makes the merged classes of slice 4d usable at a competition.
- After the event the JudoShiai Operator, or an Administrator, uploads the files JudoShiai writes with "Print All" (`competitors.json`, `results.json`, `matches.json`). Results are linked to persons by entry ID (Q62). Uploading again replaces the earlier results without duplicates.
- The competition gets a public Results tab with placements and matches, and the competitor pages show the new results.

**Acceptance criteria:** `AC-REG-111`, `AC-REG-117`, `AC-AUTH-006`, and new ones for the import and the Results tab, written in `features/results-interface.md` (area code `RES`).

**Why not live results:** JudoShiai can't call an HTTPS API, so live results need a program at the venue or a change in JudoShiai (Q36, Q61), and ADR-0006. The final files need neither. The import reads the same data, so the live interface can reuse its tables, linking and score decoding. Only the receiving side is new.

**Builds** (shared foundation first used here): file storage behind an interface, a local folder until slice 0b, for keeping every upload unchanged (§4.7).

**Needs before it can be agreed:** one real "Print All" folder from a Finnish competition, to confirm the format. It holds real people's data, so it is checked locally and never goes into the repository.

**Decide first:**
- Is an upload after the event enough as a first step? §4.7 asks for real time. *Proposal: yes, with live results in a later slice.*
- The operator's access ends when the competition is completed. *Proposal: later corrections go through an Administrator.*

**What the files allow** (checked against the JudoShiai source, 25.12.2026):
- They hold every placement and match, with opponent, winner and winning score. There is no round.
- `matches.json` is written only when the operator ticks "Create Statistics". Without the tick an old `matches.json` can stay beside new results, so the import compares placements with matches and warns when they disagree.
- The winner comes from the points and the winning score from the scores. The win code is reliable only for 0 to 4, so the mapping in domain-model.md §7 must change before the build. The technique type is known only for ippons marked with it.
- Competitors added by hand at the venue have no entry ID. They show in the results but on no competitor page.

**Not in this slice:** live results, the match list, results from the current system, the review queue for unlinked results.

### Alternatives for slices 6 and 7

| | Slice 6 | Slice 7 | For | Against |
|---|---|---|---|---|
| **A (proposed)** | Competitor pages | Results after the event | The visible part comes first and shows what the import must deliver | Until slice 7 the pages show seed results only |
| **B** | Results after the event | Competitor pages | The pages start with imported data; organizers get the JudoShiai export first | The visible part comes a slice later; the import is built before any screen uses all its data |
| **C** | Competitor pages | Following and Omat | The most for families and fans: their judokas on Omat | Results stay seed data for longer; the match-day value of following needs live results |
| **D** | Identity claims and contact erasure | Competitor pages | Closes gaps that block real users (#560, `AC-PRV-001`) | Little to see; nobody can sign up for real before slice 0b anyway |

When the AWS account is ready, slice 0b can run between any of these.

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

The proposed slices list theirs under "Decide first". Questions found while building go to open-questions.md with a working assumption, and the slice keeps going on that assumption.
