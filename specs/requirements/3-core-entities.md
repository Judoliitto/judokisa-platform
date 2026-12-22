# 3. Core Entities

## Competition (Contest)
Represents a judo competition event.

**Attributes:**
- Name, city/venue, full address
- Status: Draft / Published / Cancelled / Completed (see [§4.1](4.01-competition-lifecycle.md))
- Start date, end date
- Registration opens at (date and time) and registration deadline (date and time, Finnish time)
- Changes allowed until (date and time; after this only competition staff can change entries)
- Key facts: weigh-in times, entry fee, payment instructions (payments are handled outside the system), invitation PDF (shown on the overview)
- Geographic area (one of the six areas in [§5 Geographic Areas](5-business-rules.md#geographic-areas))
- Number of tatami mats
- Target number of referees needed, optionally broken down by minimum license level
- Default reply deadline for referee invitations; open call for referees (on/off)
- Match duration (minutes per bout)
- Competition level — one of the codes in [§5 Competition Levels](5-business-rules.md#competition-levels)
- Manual registration override: closed / reopened by staff regardless of the configured times
- Maximum competitor capacity, and optional maximum per category
- Waiting list promotion: automatic (default) or decided by the manager
- Current competitor count (calculated from registrations)
- Up to 4 video stream URLs (one per tatami)
- Video page layout: grid of all tatami streams, or one large stream with a tatami selector
- Extra competitor data field definitions — a configurable per-competition schema for event-specific fields (e.g. "Weight category note" or "Training camp")
- Staff list — users holding competition roles for this competition (see [§2.3](2-roles-and-permissions.md#23-competition-roles)), with one manager optionally marked as primary contact
- Reference to the previous year's edition of the same competition (for continuity)
- Categories (see below)

For the full field list and data types, see [domain-model.md](../domain-model.md).

**Competition Categories:**
Each competition has its own configurable set of categories. The structure of a category and the rules that apply to it are defined in [§5 Category Definition Rules](5-business-rules.md#category-definition-rules).

The default category set and their standard weight classes are:

| Code | Name (EN) | Name (FI) | Min age | Max age | Gender | Weight classes |
|---|---|---|---|---|---|---|
| M | Men | Miehet | 18 | — | Men | -60, -66, -73, -81, -90, -100, +100 |
| M21 | U21 men | U21 miehet | 18 | 21 | Men | -55, -60, -66, -73, -81, -90, +90 |
| P18 | U18 boys | U18 pojat | 15 | 18 | Men | -45, -50, -60, -66, -73, -81, +81 |
| P15 | U15 boys | U15 pojat | 13 | 15 | Men | -34, -38, -42, -46, -50, -55, -60, -66, +66 |
| P13 | U13 boys | U13 pojat | 11 | 13 | Men | -30, -34, -38, -42, -46, -50, -55, +55 |
| P11 | U11 boys | U11 pojat | 9 | 11 | Men | -27, -30, -34, -38, -42, -46, -50, -55, +55 |
| N | Women | Naiset | 18 | — | Women | -48, -52, -57, -63, -70, -78, +78 |
| N21 | U21 women | U21 naiset | 15 | 21 | Women | -48, -52, -57, -63, -70, +70 |
| T18 | U18 girls | U18 tytöt | 15 | 18 | Women | -44, -48, -52, -57, -63, +63 |
| T15 | U15 girls | U15 tytöt | 13 | 15 | Women | -32, -36, -40, -44, -48, -52, -57, -63, +63 |
| T13 | U13 girls | U13 tytöt | 11 | 13 | Women | -28, -32, -36, -40, -44, -48, -52, +52 |
| T11 | U11 girls | U11 tytöt | 9 | 11 | Women | -25, -28, -32, -36, -40, -44, -48, -52, +52 |

Categories and weight classes are fully configurable per competition — the table above represents the standard defaults.

---

## Person
The identity of an individual — adult or child, Finnish or foreign, with or without a login. Every competitor, referee, guardian, coach, club representative and staff member is a Person. A Person carries the individual's history (registrations, results, referee invitations, courses) across years.

**Mandatory fields:** first name, last name, gender (man / woman / unspecified; must be chosen, never empty), date of birth (exact date — needed for the age 13 and 18 rules and for duplicate detection). Exception: persons migrated from the current system may lack a date of birth; they are marked "date of birth missing" and asked for it the next time they sign in or are registered.

**Optional fields:** nationality (IOC code, default FIN), club membership(s) (club from the club table, or free text for clubs not in it; each membership is confirmed by a Club Representative of that club), judo grade (6th kyu through 10th dan), referee license level (D / C / B / A / INT B / INT A), referee active/inactive flag, SuomiSport IDs (internal and public), phone, email, postal address, geographic area (one of six Finnish regions), profile picture (photo or avatar — see below), default competition category code and default weight class (pre-fill registration forms), GDPR no-sync flag (blocks SuomiSport sync), blocked club representatives (clubs whose representatives may not act for this person), public competitor page visible (default: yes — see [§4.17](4.17-competitor-record.md)).

**Field ownership:** once the SuomiSport sync is in place, every field records whether it is **SuomiSport-owned** (synced, read-only in Judokisa) or **Judokisa-owned** (editable). See [§5 SuomiSport-owned fields](5-business-rules.md#suomisport-owned-fields); in the first version all fields are Judokisa-owned.

**Profile picture:** every Person can have a profile picture — an uploaded photo or a chosen avatar. Without one, an initials avatar is shown.
- Set by the person themselves (13+), or by a guardian or trusted helper (§2.6); for children under 13, only guardians can set it
- Uploaded photos are cropped to a square, resized, and stripped of embedded metadata (e.g. location)
- Shown on the person's profile, personal record page and — if the public page is visible — the public competitor page
- Anyone can report an inappropriate picture; Administrators can remove it

**Contact details for minors:** for a person under 18, notifications go to their guardians (and to the child if they have a login). The event contact on a registration is pre-filled with the child's own email, otherwise a guardian's; if neither exists, the registrant types a parent's email (Q88).

A Person can be created by: migration from the current system, self sign-up, a guardian adding a child, a Club Representative adding a club member, an Administrator or Coordinator adding a referee, a registrant adding a competitor not yet in the system (e.g. a foreign athlete), or — once in place — the SuomiSport sync. Every new Person is checked against existing ones (name + date of birth + club); possible matches go to a merge review instead of creating a duplicate.

---

## Account
A way to sign in. An Account is linked to exactly one Person; a Person has at most one Account. A Person without an Account (e.g. a young child, or a foreign athlete) can still be registered by others.

**Fields:** linked person, sign-in methods (verified email one-time code / magic link, passkeys, Google, Apple, Microsoft — no passwords), notification email, language preference, federation roles (zero or more of Administrator, Commission, Coordinator, Course Instructor, Content Editor, Maintainer — see [§2.2](2-roles-and-permissions.md#22-federation-roles)), created by (self / guardian / administrator), blacklist flag (blocks sign-in), last sign-in.

Competition roles are stored on the competition's staff list and Club Representative roles on the club, not on the account. Whether a person is a referee follows from their referee license level (see [§2.5](2-roles-and-permissions.md#25-profile-attributes-not-permissions)).

---

## Delegation
Permission for one person (the **delegate**) to act for another (the **subject**). See [§2.6](2-roles-and-permissions.md#26-acting-on-behalf-of-others-delegations) for what each type allows.

**Mandatory fields:** subject person, delegate person, type (Guardian / Coach / Trusted helper), status (Requested / Active / Rejected / Revoked / Expired), requested by, requested at.

**Optional fields:** approved by, approved at, verification method (SuomiSport guardian match / approved by the athlete / vouched by club representative / invited by existing guardian / admin), valid until (for Guardian: the subject's 18th birthday), revoked by, revoked at.

---

## Competitor (Registration)
A registration of one Person into one competition category.

**Mandatory fields:** competition, person, competition category (including weight class), contact email for the event (for minors: see Contact details for minors under Person), registered by (account), registered on behalf of via (self / guardian / coach / trusted helper / club representative / staff).

**Status:** Registered / Waitlisted (with waiting list position) / Withdrawn (the competitor pulled out; still visible to organizers and kept in history) / Removed (entered by mistake; only the Competition Manager or an Administrator can remove).

**Optional fields:** contact phone for the event (pre-filled from the registrant's profile; an organizer who needs a phone for every entry adds it as a required extra field), extra field values for competition-specific data, license validity flag (null = not yet checked), license checked by and at, age eligibility flag and gender eligibility flag (null = not yet checked), withdrawn at, removed by and at.

Event contact details (email and phone) are removed automatically 3 months after the competition.

Name, date of birth, gender, club, nationality and grade come from the linked Person; the registration stores a snapshot of club and grade as they were at registration time, so historical results stay correct.

For field-level data types and constraints, see [domain-model.md](../domain-model.md).

---

## Referee Invitation
Links a referee to a competition they have been asked to officiate, or have offered themselves for. One invitation per referee per competition.

**Mandatory fields:** competition, referee (Person), status, origin (invited by manager / offered via open call).

**Optional fields:** invited by (account), invited at, reply deadline, responded at, response note, response channel (one-click link / signed in / on referee's behalf by manager or admin), reminders sent at, cancellation reason, attendance recorded at, attendance recorded by.

Status values and allowed transitions are defined in [§5 Referee Invitation States](5-business-rules.md#referee-invitation-states). Used by [§4.2 Referee Recruitment](4.02-referee-recruitment.md).

---

## Referee Availability
A referee's own indication of when they can or cannot officiate.

**Mandatory fields:** referee (Person), start date, end date, type (available / unavailable).

**Optional fields:** note.

---

## Kata Pair
A registration entry for a kata (forms) competition, consisting of two athletes performing together.

**Mandatory fields:** competition, category, person 1 and person 2 (each a [Person](#person)), registered by (account).

**Optional fields:** grade, soft-delete flag.

Used by [§4.5 Kata Registration](4.05-kata-registration.md).

---

## Team
A registration entry for a team event, registered as a group for a specific category.

**Mandatory fields:** competition, category, team name, club.

**Optional fields:** registered by (account), team members (Persons), soft-delete flag.

Used by [§4.6 Team Event Registration](4.06-team-registration.md).

---

## Club

**Mandatory field:** display name (as used in Judokisa). **Optional:** country (default Finland), official SuomiSport name (kept for the future sync; null if no mapping established — 21 clubs currently have no mapping), Club Representatives (accounts approved to act for the club). Club members are the Persons with a confirmed membership in the club.

**Club page.** Each club has a public page, edited by the club's Club Representatives; no login is needed to view it. The page does not show who the representatives are or who edited it (representatives are not public, see [features/clubs.md](../features/clubs.md) BR-CLB-018). The club's **member list** is not public: it is shown only to signed-in people within the club, that is the club's members and the guardians of member children (through their child), and to the club's representatives (§2.7). Members whose public competitor page is hidden (§4.17) still appear in this list, but it does not link to a hidden page or let them be followed (§4.18). The list never shows contact details (§2.6).

140 Finnish clubs are pre-loaded in the system. See [Appendix: Pre-loaded Finnish Judo Clubs](../appendix-clubs.md) for the full list with both display names and SuomiSport mappings.

---

## Training Course

**Mandatory fields:** name, location, start date, end date.

**Optional fields:** level (Update / Main Training / Other / Seminar), SuomiSport course ID (set when synced from the national database). Each course has a list of instructors and a list of participating referees (many-to-many), with a completion status per participant recorded by the instructor.

For field-level data types and constraints, see [domain-model.md](../domain-model.md).

---

## Info Pages & Files
Content published for a competition (its **info section**) or for the Federation as a whole (the **global materials library**). Both use the same model.

**Page** — mandatory: scope (a competition, or global), address slug, Finnish title, status (Draft / Published / Unlisted). Optional: English title, Finnish content, English content, parent page (menus are at most two levels deep), menu order, category (global library only), last published at, last published by.

**Page content** is an ordered list of **blocks** — no raw HTML. Available block types:
- Text (basic formatting: bold, italic, lists, links), heading
- Image (automatically resized), file attachment, button link
- Table, timetable / schedule, venue (address + map), contact card, FAQ / expandable sections
- Embed from an allow-listed provider only (e.g. YouTube, Google Maps)

**File** — name, uploaded by, size, content type, versions. Replacing a file creates a new version and keeps its address unchanged. Files have a maximum upload size (see specifications).

**Menu** — the tree of published pages, plus optional external links and direct file links. Unlisted pages and files are reachable by direct link but not shown in the menu.

**Standard page set:** a new competition starts with a standard set of draft pages: General info, Schedule, Weigh-in, Entry fee & payment, Travel & accommodation, Contacts.

Storage details are specified in features/info-pages.md (planned).

---

## Match History
A separate, regeneratable record of match results received from JudoShiai (through the results interface, or migrated from the current system). Each entry records the competition, category, round, the competitors (each linked to a Person where matched), the result, and the result details in JudoShiai's own terms: win code (e.g. ippon, waza-ari, decision, hansoku-make, fusen-gachi), golden score, the scores of both competitors and the technique type (throw, hold-down, choke, armlock) where available. Technique names are not recorded, because JudoShiai does not record them (Q64). Used for:
- Displaying past competition results
- Competitor records: podium counts, wins/losses, match history and head-to-head (§4.17)
- Samurai Cup points calculation *(on hold)*
- StarttiCup eligibility checking *(on hold)*
