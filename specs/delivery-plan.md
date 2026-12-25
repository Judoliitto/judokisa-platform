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
- **Agreed for build:** Markus agrees a slice before work on it starts. That agreement stands in for the spec being Approved, but only for the listed ACs and the rules they verify (AGENTS.md "Read first"). Each slice's agreement is shown in section 3.
- **Local phase first.** Slices 0a, 1 and 2 run locally. Slice 2 builds mock sign-in with persona shortcuts and roles from the seed data. Slice 0b follows slice 2 once the AWS account is available. From slice 0b onward, each slice also runs on AWS.
- **A slice is done when:**
  - every listed AC has a passing test named after it, in CI. In the local phase CI runs the local stack in containers on the CI runner; after slice 0b it also runs against a preview stack;
  - the slice has been shown: on the local stack in the local phase, on staging afterwards;
  - the specs are updated with what was learned;
  - the definition of done in AGENTS.md holds.
- **After a slice:** the spec sections it covered are proposed for Approved status.
- **Cross-cutting foundations** are built in the first slice that needs them and then reused. Examples are the authorization layer, the logging helper, the retry wrapper and error responses.

## 2. Slice overview

| Slice | Flow | Outcome | Agreed for build |
|---|---|---|---|
| 0a | Local walking skeleton | The local stack and CI run one real page from the database through the API and the authorization layer; the design system foundation exists | Agreed 19.12.2026 |
| 1 | F1 Public calendar | Anyone can browse competitions and see a competition's overview | Agreed 19.12.2026 |
| 2 | F3 Mock sign-in | A developer signs in as any persona from the seed, as in the prototype; an adult signs up; sessions and sign-out work; authorization is real | Agreed 20.12.2026 (local) |
| 0b | Cloud foundation, after slice 2, when the AWS accounts are ready | Pulumi stacks, CI deploys, preview and staging; the AWS verifications; real email-code sign-in with Cognito replaces the shortcuts in deployed environments | Deferred pending the AWS account |
| 3 | F8 Competition setup | A manager creates, sets up, staffs, publishes and completes a competition | Agreed 21.12.2026 |
| 3b | Phone navigation and Omat | Every page has the navigation decided in Q109: the bottom bar on phones, the account menu on the web, Valikko, a first Omat page and a competition search | Agreed 22.12.2026 |
| 4 | F4 Registration | An adult registers themselves, and a guardian registers their children, with capacity, a waiting list, withdrawal and My registrations | Agreed 22.12.2026 |
| 4b | F2 Public competitor list | Anyone can filter, search and sort the competitors of a competition | Agreed 23.12.2026 |
| 4c | F8 Organizer's competitor list | A competition's organizers see and edit every entry in the same table, and promote from the waiting list | Agreed 23.12.2026 |
| 4d | F8 Merging classes | A competition's manager merges weight classes and categories that have too few competitors | Agreed 25.12.2026 |
| 5 | F4, F6 Family | A guardian adds a child, a teen approves her guardian, a child gets their own login, and guardian rights end at 18. The first nightly jobs and local email | Agreed 23.12.2026 |
| 5b | Omat navigation | Omat is the hub of the personal pages: a shorter menu, a way back from every subpage on the web, and an Omat page in four groups | Agreed 25.12.2026 |

Later, in an order decided when slice 5 ends:

- email delivery on AWS with SES, dead letters and bounces (#212), and the cancellation notices it sends (`AC-CMP-023`). It needs slice 0b and slice 4;
- following, in two tiers, and public competitor pages (F9) with competitor search in Haku. This is the first candidate after slice 5: Omat gets most of its value from it, and the close tier can build on the delegations slice 5 creates. It needs a requirements change first (the two tiers are not yet in §4.18) and feature specs for following and the competitor record;
- the club page: a public page edited by the club's representatives, and a member list shown only within the club. It needs a requirements change first, with two-tier following;
- moving an entry into a full category (`AC-REG-015`);
- bulk and club registration (F5);
- the rest of the organizer tools (late entries, licence checks, Analyze, removing entries) and exports, including JudoShiai and `AC-AUTH-006`;
- coaches and trusted helpers, including `AC-AUTH-008`, `AC-AUTH-009` and `AC-AUTH-016`;
- results interface (F2, needs ADR-0006), including `AC-CMP-021`;
- Google, Apple and Microsoft sign-in;
- clubs and memberships, parked until we know what SuomiSport provides (see [Parked slices](#parked-slices--clubs-and-suomisport));
- referees (F7), including `AC-CMP-020`;
- info pages;
- administration (F10).

## 3. Slices

### Slice 0a — Local walking skeleton

**Outcome:**
- A fresh clone runs locally with one command, without an AWS account.
- CI runs the checks and tests against the local stack in containers.
- One public page lists competitions read from the database, through the API and the authorization layer, built with the design system's tokens and base components.

**Agreed for build:** 19.12.2026.

**Builds**
- The monorepo layout, local stack and commands in developer-experience.md.
- The CI checks from operations.md §6 that run without AWS: type check, lint, tests, spec check, secret scanning, SQL subset lint.
- The shared foundations:
  - the authorization layer generated from `permissions.yaml`, with `x-permission` enforced;
  - the logging helper;
  - the retry wrapper;
  - error responses.
- The design system foundation (design-system.md): tokens, base components, the page shell and the Finnish and English message catalogues.
- One read operation (`listCompetitions`) and one page, enough to prove the path. Slice 1 finishes them.

**Acceptance criteria:** `AC-DEV-001`, `AC-DEV-004`, `AC-PRV-005`, `AC-API-004`, `AC-UI-001`, `AC-UI-002`, `AC-UI-003`, `AC-UI-007`

**Also before slice 1:** reference screenshots of the F1 prototype screens (design-system.md §6).

**Local verifications:** the React Router v8 check of ADR-0007, without the CloudFront part: calendar and sign-in screens, JavaScript size, Lighthouse, i18n library and the local loop.

**Not in this slice:** sign-in, any write operation, anything on AWS.

### Slice 1 — F1 Public calendar

**Outcome:** a visitor browses upcoming and past competitions, opens one and sees its overview, categories and registration state. Pages are server-rendered, send the cache headers CloudFront will use from slice 0b, and have link previews. A competition with streams has a read-only video page, whose player loads only when the viewer starts it (Markus, 20.12.2026).

**Agreed for build:** 19.12.2026.

**Acceptance criteria:**
- `AC-CMP-001`, `AC-CMP-002`, `AC-CMP-003`, `AC-CMP-004`, `AC-CMP-019`
- `AC-CLB-001`
- `AC-API-005`
- `AC-PRV-008`
- `AC-UI-004`, `AC-UI-006`

**Not in this slice:** following competitions, results, the public competitor list (slice 4), info pages, editing video streams (`AC-CMP-018`).

### Slice 2 — F3 Mock sign-in

**Outcome:**
- The sign-in screen offers the development personas as shortcuts, as in the design prototype, and the account page (later the account menu) can switch persona (developer-experience.md §5.4).
- "Sign in with another email" lets an adult sign up, getting an Account and a Person. A child under 13 can't sign up alone.
- Sessions, refresh and signing out on one device or everywhere work.
- Every request is authorized from the seed's roles, staff places, memberships and delegations.

**Agreed for build:** 20.12.2026, on the local stack.

**Acceptance criteria:**
- `AC-ID-003`, `AC-ID-011`, `AC-ID-014`, `AC-ID-015`, `AC-ID-016`
- `AC-AUTH-010`, `AC-AUTH-011`, `AC-AUTH-015`
- `AC-DEV-002`

**Not in this slice:**
- Email codes and Cognito (`AC-ID-001`, slice 0b).
- Google, Apple and Microsoft sign-in (`AC-ID-002`), passkeys, identity claims, changing the sign-in email.

### Slice 3 — F8 Competition setup

**Outcome:** an Administrator creates a competition. Its manager sets it up with categories, weight classes and extra fields, assigns its staff and video, publishes it, and completes it after the event. The public pages built in slice 1 show what the manager set up; extra fields first appear on the registration form in slice 4.

**Agreed for build:** 21.12.2026.

**Acceptance criteria:**
- `AC-CMP-005`, `AC-CMP-006`, `AC-CMP-008`, `AC-CMP-009`, `AC-CMP-010`, `AC-CMP-013`, `AC-CMP-014`, `AC-CMP-015`, `AC-CMP-016`, `AC-CMP-017`, `AC-CMP-018`
- `AC-AUTH-007`
- `AC-API-002`
- `AC-PRV-006`

**Builds** (shared foundations first used here): the audit log written in the same transaction as the change, and the hook for notifications (the outbox and local sending come in slice 5, ADR-0012). The six standard info pages are created as drafts with titles only (Q103).

**How the work is split** (Markus, 21.12.2026): each capability has an API issue and a UI issue that the API issue blocks, an exception to AGENTS.md "Picking up work" item 2 for this slice, so the UI can run on a lighter agent tier. The prototype has no F8 screens, so the UI issues wait until Markus approves F8 mockups.

**Not in this slice:**
- Copying the previous edition (`AC-CMP-007`); rules that need entries (`AC-CMP-011`, `AC-CMP-012`, slice 4); the full-registration-list check `AC-AUTH-006` (organizer tools).
- Cancellation notices to referees (`AC-CMP-020`, referee slice) and ending JudoShiai credentials when a competition is completed or cancelled (`AC-CMP-021`, results interface).
- Video page blocks (they need info page blocks), referee setup, the info page editor, NTF-CMP-002 and NTF-CMP-003.
- Cancellation notices to entries and staff (`AC-CMP-023`): they need email delivery on AWS (#212) and registered entries. Markus, 22.12.2026.
- The scheduled completion job and job runner (`AC-CMP-022`, `AC-DEV-006`, NTF-CMP-004): not built in this slice (Markus, 21.12.2026). ADR-0011 now plans them.

### Slice 3b — Phone navigation and Omat

**Outcome:**
- Below 1024 px every page has the bottom bar with Kilpailut, Haku, Omat and Valikko; on the web the header has the main links and an account menu (Q109, design-system.md §5.3, ux-brief.md §3b).
- All other links come from one list and appear in Valikko on the phone and in the header or account menu on the web. The footer links added as a stopgap in slice 3 (Omat kilpailut and Seurat) go.
- Omat is a first personal home page: the signed-in person's competitions (as staff) and their account; signed out, it invites them to sign in.
- Haku searches competitions. Club and competitor search come with their pages.

It comes before slice 4 because slice 4's registration action bar and My registrations follow its rules (BR-UI-011, BR-UI-012).

**Agreed for build:** 22.12.2026.

**Acceptance criteria:**
- `AC-UI-008`, `AC-UI-009`, `AC-UI-010`

**How the work is split:** a `packages/ui` issue (`PageShell` with the bottom bar, Valikko, the phone header with Back and the Valikko button, and the web account menu), then an `apps/web` issue it blocks (`/omat`, Haku, the list of links, removing the footer stopgap, and the new routes in `tools/e2e/routes.mjs`).

**Not in this slice:** following and the blocks it adds to Omat, competitor and club search, the club page, and re-taking the F1, F3 and F8 reference screenshots at 390 px (design-system.md §5.3).

### Slice 4 — F4 Registration

**Outcome:**
- An adult registers themselves.
- A guardian registers their children; delegations come from the seed, and slice 5 adds the flows that create them.
- Proposals, eligibility warnings, contact details and extra fields work.
- The last place is handled correctly, and a freed place goes to the first in the waiting list.
- The recipients and texts of confirmations are worked out through the notification service. Nothing is delivered yet.
- Registrants can withdraw and see My registrations, and the public competitor list shows the registered competitors.

**Agreed for build:** 22.12.2026.

**Acceptance criteria:**
- `AC-REG-001`, `AC-REG-002`, `AC-REG-003`, `AC-REG-004`, `AC-REG-005`, `AC-REG-006`, `AC-REG-007`, `AC-REG-008`, `AC-REG-009`, `AC-REG-010`, `AC-REG-011`, `AC-REG-012`, `AC-REG-013`, `AC-REG-014`, `AC-REG-016`, `AC-REG-017`, `AC-REG-018`, `AC-REG-019`, `AC-REG-020`
- `AC-CMP-011`, `AC-CMP-012`
- `AC-AUTH-001`, `AC-AUTH-004`, `AC-AUTH-005`, `AC-AUTH-014`
- `AC-API-001`, `AC-API-003`
- `AC-DEV-005`

**Builds** (shared foundation first used here): the notification service. Every feature sends notifications through it. Recipients, grouping and texts are built and tested above a delivery port. The port has only a stub that sends and stores nothing until slice 5 adds the outbox and local sending (ADR-0012). The cancellation hook from slice 3 moves onto the service.

**How the work is split** (Markus, 22.12.2026): API and UI issues are separate, as in slice 3, so that each can run on the agent tier it needs. Tests also cover that a guardian can no longer register or change entries from the child's 18th birthday (hard rule 4).

**Navigation:** My registrations is a block on Omat and a link in Valikko and the account menu, not a header link (BR-UI-012). The registration form's action bar hides the bottom bar while it is shown (BR-UI-011).

**Not in this slice:**
- Delivering notifications (`AC-REG-021`, `AC-REG-022`, `AC-REG-023`): after slice 0b, with email delivery on AWS (#212). Until then no screen says that an email was sent.
- Moving into a full category (`AC-REG-015`): the change is refused with 409 `category_full`.
- The organizer tools, the bulk registration screen, kata and team entries.
- Erasing contact details after 3 months (`AC-PRV-001`). Slice 5 builds the job runner it needs (ADR-0011).

**Changed after the build** (Markus, 23.12.2026): the second half of `AC-REG-010` (Q121, #396), and no public list for a cancelled competition and the country codes of `BR-REG-024` (Q124, Q125, #397).

### Slice 4b — F2 Public competitor list

**Outcome:**
- The public Competitors tab is one table with name, country (KV), club, grade, year of birth (Q130) and category with weight, filters by category, weight class and club, a search by name, and sorting by any column.
- The seed has made-up entries for every counted competitor, so there are lists of different sizes to look at: 30 in Vantaan Kesäjudo 2027 and 164 in Lahden Marraskuun Judo 2026.

**Agreed for build:** 23.12.2026. The screen follows the mockup `design/competitor-list-mockup.html`, which Markus approved on 23.12.2026.

**Acceptance criteria:**
- `AC-REG-024`

**Not in this slice:** "Show only followed" comes with following.

### Slice 4c — F8 Organizer's competitor list

**Outcome:**
- My competitions has a Competitors tab for each competition: the same table component with every entry, its contact details and flags. The Competition Manager and Administrators edit and withdraw entries from it, also after the registrants' deadline. A Competition Responsible only reads.
- The manager promotes from the waiting list. Without this, nobody can fill a free place in manual mode or after the changes deadline (Q128).

**Agreed for build:** 23.12.2026. The screen follows the mockup `design/competitor-list-mockup.html`, which Markus approved on 23.12.2026.

**Acceptance criteria:**
- `AC-REG-101`, `AC-REG-102`, `AC-REG-103`

**Not in this slice:** marking licences (`AC-REG-108`), late entries, adding a competitor, registering over capacity, removing entries, closing registration by hand, Analyze and exports.

### Slice 4d — F8 Merging classes

**Outcome:**
- On the organizer's Competitors tab the Competition Manager and Administrators select several entries and move them to one weight class, also after registration has closed. They see the resulting class and every warning first. Everyone is moved or nobody is, and each family gets one message.
- The Categories tab shows the entries of each weight class, marks the small ones, and opens a class in the Competitors tab.
- When the right class is missing, they add it on the Categories tab and continue the same move. Weight classes without entries can be removed.

**Agreed for build:** 25.12.2026. The move follows the mockup `design/merge-classes-mockup.html` and the Categories tab `design/categories-mockup.html`. Markus approved both on 25.12.2026.

**Acceptance criteria:**
- `AC-REG-112`, `AC-REG-113`, `AC-REG-114`, `AC-REG-115`, `AC-REG-116`, `AC-REG-118`, `AC-REG-119`, `AC-REG-120`

**Builds:** the staff-only permission action `registration.move`.

**Not in this slice:** the JudoShiai export and its out-of-date warning (`AC-REG-111`, `AC-REG-117`), which organizers need before they can use merged classes at a competition; registering and promoting over capacity one entry at a time (`AC-REG-106`).

### Slice 5 — F4, F6 Family

**Outcome:** a guardian adds a new or existing child, a teen approves or refuses her guardian, a guardian invites a child to their own login, and guardian rights end at 18 even before the job runs. "Who can act for me" lists everyone who can. Users edit their own and their children's profile.

**Agreed for build:** 23.12.2026.

**Acceptance criteria:**
- `AC-ID-007`, `AC-ID-008`, `AC-ID-009`, `AC-ID-010`, `AC-ID-012`
- `AC-ID-017`, `AC-ID-018`, `AC-ID-019`, `AC-ID-021`, `AC-ID-022`, `AC-ID-025`, `AC-ID-027`, `AC-ID-030`, `AC-ID-031`, `AC-ID-032`, `AC-ID-033`
- `AC-AUTH-002`, `AC-AUTH-003`
- `AC-NTF-006`, `AC-NTF-007`, `AC-NTF-008`, `AC-NTF-009`, `AC-NTF-010`, `AC-NTF-011`, `AC-NTF-012`, `AC-NTF-013`, `AC-NTF-014`, `AC-NTF-015`, `AC-NTF-016`
- `AC-DEV-006`, `AC-CMP-022`

**Builds** (shared foundations first used here):
- the job runner and the first nightly jobs, started by hand with `pnpm job` (ADR-0011). The schedule on AWS comes in slice 0b (#214);
- the email outbox, with messages shown locally in Mailpit (ADR-0012). Delivery on AWS comes with #212, and until then no screen says that an email was sent.

**Profile screen:** a first version, for the user's own and their children's details. Not the picture, the public page's visibility or changing the sign-in email (Markus, 23.12.2026).

**Known gaps** (Markus, 23.12.2026):
- When a child already has a record but no guardian, and is under 13 or has no account, only an Administrator can approve the guardian request, and only through the API. The clubs slice adds approval by the club (Q134).
- "Who can act for me" shows a coach by name, but a coach link gives no rights yet. Such links exist only in test data (Q135).

**Navigation:** My people and "Who can act for me" are blocks on Omat and links in Valikko and the account menu, not header links (BR-UI-012). Slice 5b takes "Who can act for me" out of the menus.

**Not in this slice:** coaches and trusted helpers (`AC-ID-023`, `AC-ID-024`, `AC-ID-026`, `AC-ID-028`, `AC-AUTH-008`, `AC-AUTH-009`, `AC-AUTH-016`), club vouching and club blocks (`AC-ID-020`, `AC-ID-029`), identity claims (`AC-ID-004` to `AC-ID-006`).

### Slice 5b — Omat navigation

**Outcome** (Q144, design-system.md §5.3):
- On the web every subpage has a link above its title that names the page Back goes to. The phone keeps Back in its header.
- The account menu and Valikko list Ilmoittautumiset, Henkilöt, Omat tiedot and the tasks, and no longer repeat Omat and the rest of its links.
- Omat has the groups Ilmoittautumiset, Tehtävät, Henkilöt and Tili, and leaves out Tehtävät for someone who manages nothing.
- "Omat henkilöt", "Omat ilmoittautumiset" and "Omat kilpailut" are called Henkilöt, Ilmoittautumiset and Tehtävät, page titles included. The addresses don't change.

**Agreed for build:** 25.12.2026. The screens follow the mockup `design/omat-navigation-mockup.html`, which Markus reviewed on 25.12.2026.

**Acceptance criteria:**
- `AC-UI-011`, `AC-UI-012`, `AC-UI-013`

**Not in this slice:** the empty sections of "Kuka voi toimia puolestani", and new blocks on Omat (following, results).

### Slice 0b — Cloud foundation

Deferred until after slice 2 and availability of the AWS account (Markus, 20.12.2026). Slice 0b adds Cognito email-code sign-in to the account flow built in slice 2 (AC-ID-001) and verifies that the preview API rejects a token from the slice 2 local issuer (AC-DEV-003).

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

Progress is measured, not ticked. Once the code exists, CI reports, for each slice, which listed ACs have a passing test. The report is posted on every merge to main, and it is the record of what is done. This file changes only when scope or order changes.

## 5. Open questions

None. Questions found while building go to open-questions.md with a working assumption, and the slice keeps going on that assumption.
