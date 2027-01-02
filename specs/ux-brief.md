# Judokisa — UX Brief

> **Purpose:** Input for the visual UX work (Claude Design). It describes who uses Judokisa, the main flows for key users, the screens and states each flow needs, and the design constraints. It is derived from [requirements/](requirements/README.md) — when design work changes a requirement, update the requirements too.
>
> **Status:** Draft — main flows for key users and a loose visual direction. Full palette and component details are developed in Claude Design.

---

## 1. Product in one paragraph

Judokisa is the Finnish Judo Federation's (Judoliitto) web service for judo competitions: finding and following competitions, registering competitors (mostly children, often by parents or coaches), recruiting referees, and publishing competition info, results and video streams. Most visitors are on a phone ([77 % of page requests](research/current-site-usage.md) on the current site), often at a venue or on the go. The service is in Finnish (default) and English.

---

## 2. Key users

| Persona | Who | Main goals | Context |
|---|---|---|---|
| **Sanna, parent** | Mother of two judoka (9 and 14). Not technical | Register her children, know where and when to be, watch the stream when she can't attend | Phone, evenings, in a hurry |
| **Mikko, club coach** (Club Representative) | Volunteer coach registering 20–40 club members per competition | Register many athletes fast with the right categories; keep the club's member list in order | Laptop at home or phone at the dojo; before deadlines |
| **Aino, teen athlete** | 15-year-old with her own login | See her own competitions, results and record; register herself; decide who can act for her | Phone only |
| **Jari, referee** | B-license referee, refs 6–10 competitions a season | Answer invitations quickly, tell when he's available, see the practical details | Phone, mostly from email |
| **Leena, competition manager** | Organizes her club's annual tournament | Set up the competition, get enough referees, handle registrations and changes, publish info | Laptop; intense in the last two weeks before the event |
| **Spectator** | Grandparent, fan, journalist — not signed in | Find the competition, see who competes, watch streams and see results | Phone or TV-sized screen |
| *Secondary:* **Commission / Admin** | Federation staff and volunteers | Calendar, referee pool and licenses, users, clubs, duplicate review | Laptop |

---

## 3. Design principles and constraints

- **Mobile first.** Every public and personal flow must work fully on a phone. Staff tools must work on a phone for quick tasks (check, approve, mark) but may assume a laptop for heavy editing.
- **Accessible:** WCAG 2.2 AA — keyboard and screen reader support, sufficient contrast, usable at 200 % text size, touch targets at least 24×24 px (aim for 44×44).
- **Bilingual:** Finnish and English. Finnish words are long ("Ilmoittautuminen", "Kilpailunjohtaja") — layouts must allow ~30–40 % longer labels than English. Dates D.M.YYYY, no leading zeros (e.g. 1.5.2027), times in Finnish time.
- **Warn, don't block.** Validation issues (age/gender eligibility, unchecked license) never stop a registration; they are shown clearly to the registrant and as flags to organizers.
- **Act for others, visibly.** Many users act on behalf of someone else (parent → child, coach → athlete). The UI must always make clear *whose* data or registration is being handled.
- **Few steps for frequent tasks.** Replying to a referee invitation, registering a child, and checking a schedule should each take seconds.
- **Consistent and calm.** Volunteer-run, used a few times a season — predictable patterns over novelty. No dark patterns.
- **No custom code in content.** Info pages are built from fixed blocks, so they all look consistent.
- **Brand:** see [§3a Visual direction](#3a-visual-direction).

### 3a. Visual direction

A loose direction. The full palette, typography scale and components were developed in the prototype and are specified in [design-system.md](design-system.md), which is the source of truth for implementation.

- **Logo:** Suomen Judoliitto logo, [`judoliitto-logo-rgb.svg`](../packages/ui/assets/brand/judoliitto-logo-rgb.svg) (bold, italic, condensed letterforms with a dynamic swoosh mark); use and variants: [design-system.md §4.4](design-system.md#44-logo)
- **Main colors (from the logo):**
  - **Dark blue `#16447E`** — the primary brand color: headers, primary actions, key text
  - **White `#FFFFFF`** — the main background and the color used on dark blue
  - **Sky blue `#17ACE4`** — secondary accent from the logo: highlights, links, active states; a candidate for the "followed competitor" highlight
  - Build the rest of the palette (neutrals, success / warning / error, status badge colors) around these, keeping WCAG AA contrast. Warning and error colors must be clearly distinguishable from the blues
- **Feel:** **clear** and **sporty**
  - Clear: plenty of white space, strong hierarchy, high contrast, few colors per screen, plain language — easy to scan on a phone at a noisy venue
  - Sporty: energy from the logo's italic, forward-leaning shapes; bold condensed headings; crisp results tables and live indicators — but not loud or gimmicky
- **Typography:** a bold, condensed sans-serif for headings (echoing the logo) and a highly legible sans-serif for body text and tables; must support Finnish characters (ä, ö, å) and long Finnish words
- **Imagery:** judo action photos; example hero images are in `images/` (`hero.avif`, `fjo-2022c-scaled-1.jpg`, `emmakrapuljubljana2025.jpg`) — check usage rights before production use. The front page uses an AI-generated image, with no real people in it, until there is a photo whose rights and people's consent are in order
- **Avoid:** heavy gradients, decorative clutter, red as a brand color (keep red for errors), dark-pattern styling

### 3b. Navigation

Decided by Markus on 22.12.2026 (decision Q109). Prototype: [design/navigation-prototype.html](design/navigation-prototype.html), reference screenshots `design/reference/NAV-*.png`.

**What it is built around.** Most visits are one of two jobs: find or browse a competition (to read its info, register, follow it on the day or see its results), and get to an athlete (their next match, a new registration, their record). People already care about specific athletes (their children, their club, a friend), so those athletes come to them on **Omat** without searching; search is for everyone else. Most regular users are expected to have an account, so Omat is their home; spectators who arrive from a shared link must not need one.

**Three places and a menu, the same for everyone:**

| Place | What it is | Who |
|---|---|---|
| **Kilpailut** | The front page: competitions running today in a band at the top, then the list with filters, the same for every visitor; and every public competition page | Everyone |
| **Haku** | One search for competitions, competitors (whose public page is visible) and clubs, with results grouped by kind | Everyone |
| **Omat** | The personal home: today's matches of the people close to me, registrations that are open to them, my tasks as competition staff, the people close to me, my club and my follows. Each slice adds its part. Signed out, it shows what this device follows and invites the visitor to sign in | Everyone |
| **Valikko** | Everything else: public links (Seurat, Materiaalit), my personal pages, my tasks, the language, and sign-out or sign-in | Everyone |

**On the phone and tablet (below 1024 px)** the four are a fixed bar at the bottom of the screen, within thumb reach. New links never go in the bar, only in Valikko, so the bar stays at four. The header keeps the logo and, on subpages, Back. The bar is hidden on the video page, in a task that has its own action bar at the bottom (for example registration), and when the screen is low (a phone on its side, zoom); then a Valikko button appears in the header, so the visitor is never left without navigation. Valikko opened from there also lists Kilpailut, Haku and Omat. It costs 64 px; together with the header and a competition's sticky tabs, about a quarter of a 390 × 844 screen.

**On the web (1024 px and up)** the header carries Kilpailut, Seurat, Materiaalit and Omat, the same for every visitor (signed out, Omat shows what this device follows and invites to sign in), then Haku, the language and the account button. The account button opens a menu with the same personal links and tasks as Valikko, and sign-out. Signed out it is a Kirjaudu button. Every subpage has a link above its title that names the page Back goes to, e.g. "‹ Omat".

**Omat is the hub of the personal pages** (Q144, mockup [design/omat-navigation-mockup.html](design/omat-navigation-mockup.html)). It has four groups: Ilmoittautumiset, Tehtävät, Henkilöt and Tili. There is no sub navigation: people come for one page and leave, and competition management already has tabs. The menus are shortcuts to the pages used most (Ilmoittautumiset, Henkilöt, Omat tiedot and the tasks), not a list of every page.

**Ylläpito is a section of its own** (Q190), for the federation's Administrators and apart from Omat: the last tab in the web header, and its own group at the top of Valikko on the phone. Unlike Omat, it gets a sub navigation once it has more than one view.

**Why the bar is the same signed in and out:** public pages are cached and are the same for every visitor (ADR-0007), so anything that depends on the session is added in the browser after the page loads. A bar that never changes is right in the cached page and never jumps. Only the web header changes after load: the account button, which keeps its width, and for Administrators the Ylläpito tab, which comes last.

**Still open:** whether the bar hides while scrolling down (Q112).

---

## 4. Main flows

Each flow lists the goal, the steps, the screens involved and the states the design must cover. References (§) point to [requirements/](requirements/README.md).

**Priority order** (flow IDs are kept stable; flows below are listed in this order):

1. **F1** — Find a competition and get the essentials
2. **F2** — Follow a competition on the day
3. **F3** — Sign in for the first time
4. **F4** — Parent adds a child and registers them
5. **F5** — Coach registers club members in bulk
6. **F9** — View a competitor record
7. **F8** — Manager sets up and runs a competition
8. **F7** — Referee answers an invitation
9. **F6** — Teen athlete takes control
10. **F10** — Admin housekeeping

### F1. Find a competition and get the essentials — *Spectator, Sanna*
**Goal:** Find an upcoming competition and understand when, where, and what to do.
1. Open the front page → upcoming competitions list (search; filter by area, level, month, on the phone behind a button)
2. Open a competition → **Overview** tab: name, dates, venue with map, status, key facts (weigh-in times, entry fee, payment instructions, invitation PDF), registration status and deadline
3. Browse the **Info** tab pages (schedule, travel, contacts)

**Screens:** Front page / competition list · Competition overview · Info page
**States:** registration not yet open / open (with deadline countdown) / full (waiting list) / closed · competition Cancelled (prominent banner) · Completed · past competitions list · English page missing → Finnish shown with notice
*Refs: §4.1, §4.12, §3 Competition*

### F2. Follow a competition on the day — *Spectator, Sanna*
**Goal:** See who competes, follow specific athletes, watch the stream, see results.
1. **Follow** competitors — from the competitor list, results or a public competitor page (signed in: saved to the account; not signed in: on this device). Parents can follow all their children in one click, coaches their club members
2. Competition → **Competitor list**: a table with filters (category, weight class, club, name) and counts per category; followed competitors highlighted; "show only followed" filter
3. **Match list:** upcoming matches per tatami, followed competitors' matches highlighted, "next match" indicator, link to that tatami's stream (live — updates automatically from JudoShiai)
4. **Video** tab: grid of all tatami streams, or one large stream with a tatami selector
5. **Results** tab: live during the competition, final afterwards, updating automatically; migrated results for past competitions; followed competitors highlighted
6. **Following** list in the personal area: followed competitors and their upcoming competitions

**Screens:** Competitor list · Match list · Video page (2 layouts) · Results · Following list · Follow button / state
**States:** no streams yet · stream offline · phone portrait vs landscape · TV/large screen grid · nothing followed yet · followed competitor not in this competition · followed athlete hid their public page · not signed in (device-only follows, prompt to sign in to keep them) · match list before the draw / between rounds · match-coming-up notification
*Refs: §4.7, §4.3 (public list), §4.18*

### F3. Sign in for the first time — *all signed-in users*
**Goal:** Get in without a password.
1. "Sign in" → enter email → receive one-time code / magic link — or choose passkey, Google, Apple, Microsoft
2. First time: confirm name and date of birth (creates or claims the Person)

**Screens:** Sign in · Code entry · First-time profile
**States:** code expired / wrong · email already linked to an existing Person (claim flow, see F6) · under 13 trying to sign up (blocked with guidance to ask a guardian) · migrated person with missing date of birth
*Refs: §4.14, §5 Age Rules*

### F4. Parent adds a child and registers them — *Sanna*
**Goal:** Get her children into a competition with the right category.
1. **My people** → "Add child": create a new child, or request a link to an existing child (e.g. already in the club's members)
2. Link request waits for verification (child 13+ approves, club rep vouches, existing guardian invites, or admin) — pending state visible
3. Competition → **Register** → choose who to register: herself, or one or more of her children. Someone who can register only themselves skips this step
4. For each child: the category is **proposed** from date of birth and gender (saved default first, otherwise youngest eligible); weight class pre-filled if saved; extra competition fields
5. Ineligible category chosen → clear warning explaining why, still allowed
6. Contact details default to Sanna's
7. Review & submit → confirmation (and email); if full → waiting list position
8. Later: **My registrations** → change category/weight or withdraw until the changes deadline

**Screens:** My people · Add child / link existing · Registration form (multi-person) · Review · Confirmation · My registrations
**States:** link pending / rejected · child has no login vs has own login · registration warning (age, gender) · waitlisted (with position) · past changes deadline (read-only, "contact the organizer") · registration closed · competition cancelled
*Refs: §4.3, §4.16, §2.6*

### F5. Coach registers club members in bulk — *Mikko*
**Goal:** Register 30 athletes in one go, with correct categories, before the deadline.
1. **Club members** list: members with confirmed membership; pending membership requests to confirm; "Add member"
2. Competition → **Bulk registration**: club member list with a proposed category per member; tick members, adjust categories/weights inline
3. Warnings shown per row (eligibility, unchecked license); members whose guardian has blocked the club are not selectable (with explanation)
4. Submit → summary of all club entries (and one summary email)
5. Alternative: download / upload Excel; row-level error report

**Screens:** Club members · Membership confirmations · Bulk registration grid · Club entries summary · Excel upload result
**States:** many rows (30–80) on laptop and phone · per-row warnings · partially failed submit · waitlisted rows · deadline approaching banner
*Refs: §4.4, §2.4, §5 First Version Without SuomiSport Sync*

### F9. View a competitor record — *Aino, Sanna, Mikko, Spectator*
**Goal:** See an athlete's judo career: competitions, podiums, wins and losses, and how they fared against specific opponents.
1. **Public:** from a competitor list, results or competitor search → **public competitor page**: profile picture, name, club, competitions with placements, podium counts (1st / 2nd / 3rd), wins by score (Ippon / Waza-ari / Yuko / other)
2. **Personal (athlete, guardians, helpers, coaches, club reps):** **My record** → summary (competitions, podiums, wins/losses, win %, wins by score) · competition history · full match history (opponent, round, result, winning score, technique type) · head-to-head per opponent
3. Filter by season and category; summary updates
4. Report a wrong or missing result
5. **Settings:** hide or show the public page (visible by default); set profile picture or avatar

**Screens:** Competitor search · Public competitor page · My record (summary, competitions, matches, head-to-head, opponent detail) · Profile picture editor · Public page visibility setting
**States:** no results yet · details not available for older results · public page hidden (names in lists not linked) · initials avatar when no picture · long careers (100+ matches) on phone · viewing a child's or club member's record ("acting for" indicator)
*Refs: §4.17, §3 Person (profile picture)*

### F8. Manager sets up and runs a competition — *Leena*
**Goal:** Publish the competition, staff it, manage registrations, keep participants informed.
1. **Create competition** (Draft): basic details, dates, registration times, changes deadline, capacity and waiting list mode, key facts, categories (defaults editable), referee need, video layout — or **copy from previous year's edition**
2. **Info pages:** standard draft page set; block editor; Draft / Published / Unlisted; Finnish and English with missing-translation hints
3. **Publish**
4. **Staffing view:** needed vs invited / Maybe / Accepted / Declined; ranked suggestions; bulk invite; open call; reply deadline
5. **Registrations:** full list with flags (eligibility, license unchecked, duplicates); mark licenses checked; Analyze; waiting list (manual promotion if chosen); close/reopen; late entries
6. **Notify registrants** when publishing an info change
7. **On the day:** results upload status (JudoShiai connected, last update, errors); live results and match list
8. After the event: **attendance** (pre-marked Attended, change no-shows) → **Complete**; or **Cancel** (notifies everyone)

**Screens:** Competition setup (multi-section form) · Category editor · Info page block editor · Staffing view · Referee suggestions / invite · Registrations management · Notify dialog · Results upload status · Attendance · Cancel confirmation
**States:** draft vs published · incomplete setup checklist · shortfall in referees · many flags · waiting list · deadline passed · cancelled · completed
*Refs: §4.1, §4.2, §4.3, §4.12*

### F7. Referee answers an invitation — *Jari*
**Goal:** Reply in seconds and know the practicalities.
1. Email invitation with **Yes / Maybe / No** buttons → lands on a confirmation page without signing in; optional note
2. Accepted → calendar invite (.ics); reminders 7 days and 1 day before; messages from the manager
3. Signed in: **Invitations & open calls** list; offer himself for open calls
4. **My availability:** mark available/unavailable dates for the season
5. **My career page:** competitions, courses, license history; export

**Screens:** One-click response landing · Invitations & open calls · Availability calendar · Career page
**States:** link expired · answer changed · cancelling after accepting (reason required) · competition cancelled · reply deadline passed
*Refs: §4.2, §5 Referee Invitation States*

### F6. Teen athlete takes control — *Aino*
**Goal:** Use her own login, register herself, and manage who can act for her.
1. Signs up → system finds her existing Person → **claim** request approved by a guardian, club rep or admin
2. Registers herself for a competition (same form as F4, for herself)
3. **Who can act for me:** sees guardians, coaches, trusted helpers and club reps; adds a personal coach; can block a club's representatives
4. *Turning 18:* notification that guardian links have ended; can invite a parent back as trusted helper

**Screens:** Claim identity · Who can act for me · Add coach · 18th-birthday notice
**States:** claim pending / rejected · guardian request waiting for her approval · under-18 limits (cannot edit identity fields or add guardians)
*Refs: §4.16, §2.6, §5 Age Rules*

### F10. Admin housekeeping — *Commission / Admin (secondary)*
Duplicate person review & merge · unmatched results and result reports · inappropriate picture reports · pending clubs (approve/merge) · federation role assignment · referee license levels & expiry · user search, deactivate, blacklist · GDPR export/deletion requests · audit log.
**Screens:** simple list + detail patterns; laptop-first.
*Refs: §2.7, §4.14, §5*

---

## 5. Screen inventory (first implementation)

| Area | Screens |
|---|---|
| Navigation | Bottom bar (phone) · Valikko (phone) · web header with account menu — see [§3b](#3b-navigation) |
| Public | Front page / competition list (with a "today" band) · Search (competitions, competitors, clubs) · Competition: Overview, Info, Competitors, Registration, Results, Video · Public competitor page · Global materials library |
| Account | Sign in · Code entry · First-time profile |
| Personal | Omat (personal home) · My profile (incl. profile picture, public page visibility) · My record · Following · My people · Add child / link · Who can act for me · My registrations · My data |
| Club | Club members · Membership confirmations · Bulk registration · Club entries summary · Club representatives |
| Referee | Invitation response landing · Invitations & open calls · Availability · Career page |
| Competition staff | Setup · Categories · Info page editor · Staffing & invites · Registrations management · Video settings · Results upload status · Attendance |
| Admin | Referee directory & licenses · Users & roles · Clubs · Duplicate review · Result reports · Picture reports · GDPR requests · Audit log · Global library editor |

## 6. Recurring UI elements to design

- Status badges: competition (Draft / Published / Cancelled / Completed), registration (Registered / Waitlisted / Withdrawn / Removed), invitation (Invited / Maybe / Accepted / Declined / Cancelled / Attended / No-show), delegation (Requested / Active / …)
- Warning and flag patterns (registrant-facing warning vs organizer-facing flag)
- "Acting for" indicator — whose data is shown or registered
- Category chooser with proposed / eligible / ineligible states
- Person picker (myself, my children, club members)
- Deadline and countdown indicators
- Empty states for every list
- Info page blocks: text, heading, image, file, button, table, timetable, venue + map, contact card, FAQ, embed
- Read-only field indicator (for future SuomiSport-owned fields)
- Profile picture / initials avatar in several sizes
- Record statistics: podium counts, wins by score, win %, head-to-head summary
- Match row: opponent, round, result, winning score, technique type (throw / hold-down / choke / armlock, when known)
- Follow button and "followed" highlight style (must work in lists, results, match list and on the video page)
- Navigation: bottom bar, Valikko sheet, account menu, the "today" band and the Omat blocks ([§3b](#3b-navigation))

## 7. Out of scope for the first implementation

Legacy SFTP upload, press results, Samurai Cup, StarttiCup eligibility, SuomiSport sync, training course improvements, payments, referee compensation. Do not design screens for these yet. See §1 Scope in [requirements/1-overview.md](requirements/1-overview.md).

## 8. Open items affecting design

- Full palette and typography: done in the prototype; specified in [design-system.md](design-system.md)
- Kata pair and team registration rules use working assumptions (open questions Q24–Q28)
- Sample data for prototypes: [sample-data.md](sample-data.md) (real clubs, made-up people)
