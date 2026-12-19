# Judokisa — Product Requirements Document

> **Purpose:** This document captures the *what* and *why* of the Judokisa system — complete enough for Claude to design and build a new implementation from scratch. Implementation details from the original codebase have been intentionally omitted.
>
> **Related documents:** [specifications.md](specifications.md) (*to be re-created*) · [appendix-clubs.md](appendix-clubs.md) (*to be added*) · [open-questions.md](open-questions.md) (items to confirm with domain experts)

---

## 1. System Overview

**Judokisa** is a web application used by the Finnish Judo Federation (Judoliitto) to manage the full lifecycle of judo competitions in Finland — from creating a competition and recruiting referees, to registering competitors and publishing results and video streams. It also tracks referee careers, licenses, and training.

**Core problem it solves:** Before this system, competition organizers had no unified platform to coordinate referees, accept competitor registrations, validate licenses, and publish results. The Federation needed a single source of truth for all competitions, which can later be connected to the national sports platform (SuomiSport).

**Languages:** the whole UI is available in Finnish (default) and English — see [§4.15](#415-language-support).

### Scope of the first implementation

**Results from JudoShiai — in scope, interface to be specified:** JudoShiai data reaches Judokisa in real time through an **HTTPS results interface** (see [§4.7](#47-results--video-streaming)). JudoShiai itself can only upload by FTP/SFTP (Q36), so the data is sent either by a small Judokisa uploader at the venue or by an HTTPS upload added to JudoShiai; which one is decided later (Q61). The protocol details, authentication and data format are defined in the specification.

**Out of scope (parked — legacy implementation, kept for reference):** the current system's SFTP-based upload mechanism. It may inform the interface design but is not built as such.
- [§4.8 SFTP User Management](#48-sftp-user-management) — entirely
- [§4.11 Competition Results for Press](#411-competition-results-for-press) — entirely
- [§5 SFTP Access Security](#sftp-access-security)

Ideas to evaluate when specifying the results interface: per-competition tokens instead of SFTP and SSH keys, a Live → Provisional → Final results lifecycle, and versioned storage of uploaded data.

**Not included:**
- Referee travel expenses, daily allowances and other compensation
- Payments — entry fees are paid outside the system; each competition publishes payment instructions in its key facts and info pages (§4.12)

**On hold (to be revisited):**
- Training course improvements (Q23) — current course management (course data, instructors, participant lists) stays as described in §3
- [§4.9 SuomiSport Integration](#49-suomisport-integration) and the [§6 SuomiSport](#suomisport-national-sports-service-platform) integration — the sync design is to be revisited (Q21). Features that depend on SuomiSport data use the stand-ins in [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync)
- [§4.10 Samurai Cup Rankings](#410-samurai-cup-rankings)
- [§5 StarttiCup Eligibility](#startticup-eligibility) and the StarttiCup restriction in §4.3
- [§4.20 System Status Page](#420-system-status-page) for Maintainers — in the first implementation, maintainers use the cloud provider's own monitoring tools and the alerts in §7 Monitoring & Operations

**In scope:** video streaming and live results (§4.7), the upcoming match list (§4.18), match history and competitor records (§4.17), and the open API for clubs and personal apps (§4.19) — public read access only in the first implementation; user-delegated and app-to-app access come later. Results come from the real-time results interface for new competitions and from migrated data for past ones.

The permission matrix row for managing SFTP users and keys (§2.7) refers to the legacy mechanism and is on hold.

---

## 2. User Roles & Permissions

Access is based on four things: **federation roles** (apply across the whole system), **competition roles** (apply to one competition only), **club roles** (apply to one club only), and **delegations** (one person acting on behalf of another, e.g. a guardian for a child). Facts about a person — such as holding a referee license — are profile attributes, not permissions. A user may hold several roles at the same time, and different roles in different competitions and clubs.

Every individual in the system — adult or child, with or without a login — has a **Person** identity. A login is a separate **Account** linked to a Person (see [§3 Person](#person) and [Account](#account)).

### 2.1 Signed-in user (baseline)

Every signed-in user, without any extra role, can:
- View and edit their own profile (once the SuomiSport sync is in place, fields synced from SuomiSport are read-only — see [§5 SuomiSport-owned fields](#suomisport-owned-fields))
- Register **themselves** for competitions with open registration — at any age, as long as they can sign in
- Register the **persons they act for** through an active delegation (e.g. guardian → child, coach → athlete)
- View, edit and withdraw the registrations that concern themselves or persons they act for, and the registrations they made for as long as they can still register that athlete (access ends when the delegation is revoked, the club is blocked or the membership ends)
- Manage their own delegations: invite guardians, coaches or trusted helpers, approve or reject requests, revoke links, block club representatives
- Download their own data and request deletion (see [§4.14](#414-accounts--sign-in))

Unauthenticated visitors (**Public**) can view all public pages: competition listings, competition overview, info pages, competitor lists, results, video streams and the global materials library.

### 2.2 Federation roles

Assigned by an Administrator. Apply to all competitions and data. Whether federation roles require a second sign-in factor is an open question (Q40).

| Role | Purpose |
|---|---|
| **Administrator** | Full access to everything, including user management, role assignment, GDPR operations, identity merge review, clubs, SuomiSport sync *(on hold)* and system configuration |
| **Commission** | Create and oversee international (KV-level) competitions; add referees to the system; assign competition staff |
| **Coordinator** | Manage the competition calendar; add referees to the system; maintain referee license levels and expiry dates; use the referee directory, career pages and season statistics |
| **Course Instructor** | Manage referee training courses and their participant lists |
| **Content Editor** | Edit the global materials library (e.g. the Federation's communications staff), without other admin rights |
| **Maintainer** | Keep the system running: view the system status page — health, logs, integrations, background jobs ([§4.20](#420-system-status-page), *on hold*) — and receive technical alerts. For the volunteer developers who maintain the code base and operations. No access to competition, registration or personal data through this role, and no admin rights |

### 2.3 Competition roles

Assigned per competition (stored as the competition's **staff list**). A competition role gives rights **only for that competition**.

| Role | Purpose |
|---|---|
| **Competition Manager** | Runs the competition: recruits referees, manages registrations, edits competition details and info pages. One manager can be marked as **primary contact**. (Replaces the former separate Manager and Assistant roles, which had identical capabilities.) |
| **Competition Responsible** | Local organizer: edits logistics and sees invited/confirmed referees and their contact details |
| **JudoShiai Operator** | Runs JudoShiai at the venue and uploads live and final results for the competition through the results interface |
| **Video Operator** | Manages the competition's video stream links and video page layout |

Because the role is tied to a specific competition, the former rule "managers recruit referees for competitions in their region" is no longer needed — a manager acts on the competitions they are assigned to.

### 2.4 Club roles

| Role | Purpose |
|---|---|
| **Club Representative** | Acts for one club — typically a coach. Can register any **member of their club** (club membership as recorded in Judokisa — confirmed by a Club Representative in the first version, see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync)) for competitions without a per-athlete link, see the club's previous competitors, vouch for guardian links of club members, and approve new representatives for the same club. |

A user becomes a Club Representative when approved by an Administrator or by an existing representative of the same club. A guardian (or an athlete aged 13+) can **block** a club's representatives from acting for that athlete.

### 2.5 Profile attributes (not permissions)

- **Referee** — a user is a referee when they hold a referee license level (D / C / B / A / INT B / INT A), set by an Administrator or Coordinator (synced from SuomiSport once the sync is in place). Referees can see and respond to their own invitations and see their own competition and course history. Active/inactive status is kept on the profile.
- **Registrant** — not a role. "Registrant" is simply the account recorded as having made a registration.

### 2.6 Acting on behalf of others (delegations)

A **delegation** lets one person act for another. There are three types; club-wide authority is handled by the Club Representative role (§2.4) instead.

| Type | Typical use | Ends |
|---|---|---|
| **Guardian** | Parent or legal guardian of a minor | Automatically on the child's 18th birthday |
| **Coach** | A personal coach, or a coach from another club | When revoked by the athlete or a guardian |
| **Trusted helper** | An adult athlete invites someone (e.g. a parent after the athlete turns 18) to keep helping | When revoked by the athlete |

**What each relationship allows:**

| | Register for competitions | Edit contact & Judokisa-only details | Edit identity (non-SuomiSport fields only, once the sync is in place) | Add / remove coaches & helpers | Add guardians |
|---|---|---|---|---|---|
| Guardian | ✓ | ✓ | ✓ | ✓ | ✓ |
| The athlete themselves (any age, if they have a login) | ✓ | ✓ | – (under 18) / ✓ (18+) | ✓ (13+) | – |
| Coach delegation | ✓ | – | – | – | – |
| Trusted helper | ✓ | ✓ | – | – | – |
| Club Representative (club members) | ✓ | – | – | – | – |

**Who sees contact details:** a person's phone, email and postal address are visible to those who may edit them — the person, guardians and trusted helpers — and to Administrators. Coaches and Club Representatives see name, date of birth, gender, club and grade, but not contact details.

How delegations are requested, verified and ended is described in [§4.16](#416-identity-guardianship--delegation) and [§5 Delegation Rules](#delegation-rules).

### 2.7 Permission matrix

Legend: ✓ = allowed · **own** = records the user created, records about themselves, or records about persons they may act for (§2.6) · **club** = members of the club they represent · **?** = to be confirmed (see [open questions](open-questions.md)). Competition- and club-role columns apply only to competitions or clubs where the user holds that role.

| Action | Public | Signed-in | Referee | Course Instr. | Coordinator | Commission | Admin | Comp. Manager | Comp. Responsible | JudoShiai Op. | Video Op. | Club Rep. |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| View public competition pages, results, video, documents | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| View public competitor pages (competition record) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| View full competitor record (match history, head-to-head) | | own | own | own | own | own | ✓ | | | | | own + club |
| Follow competitors (not signed in: on this device only) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Report a wrong or missing result | | own | own | own | own | own | ✓ | | | | | |
| Report an inappropriate profile picture | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Remove a profile picture (moderation) | | | | | | | ✓ | | | | | |
| Edit own profile; manage own delegations | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Register competitors / kata pairs / teams (registration open) | | own | own | own | own | own | ✓ | ✓ | own | own | own | own + club |
| Edit / remove registrations | | own | own | own | own | own | ✓ | ✓ | own | own | own | own + club |
| View all registrations incl. contact details and validation flags | | | | | | | ✓ | ✓ | ✓ | | | |
| Run Analyze; close / reopen registration | | | | | | | ✓ | ✓ | | | | |
| Create competition (non-KV) | | | | | ? (Q6) | | ✓ | | | | | |
| Create KV competition | | | | | | ✓ | ✓ | | | | | |
| Edit competition logistics (venue, tatami, duration, referee target) | | | | | | | ✓ | ✓ | ✓ | | | |
| Edit level, categories and registration settings | | | | | | | ✓ | ✓ | | | | |
| Publish, cancel or complete a competition | | | | | | | ✓ | ✓ | | | | |
| Assign competition staff | | | | | ? (Q7) | ✓ | ✓ | | | | | |
| Invite referees; record responses on a referee's behalf; record attendance | | | | | | | ✓ | ✓ | | | | |
| View invited / offered referees of the competition and their contact details | | | | | | | ✓ | ✓ | ✓ | | | |
| Publish an open call; approve or decline offers | | | | | | | ✓ | ✓ | | | | |
| Respond to own referee invitations; mark own availability; offer self for open calls | | | ✓ | | | | ✓ | | | | | |
| Browse referee directory and suggestions (without contact details) | | | | | ✓ | ✓ | ✓ | ✓ | | | | |
| View all referees' contact details | | | | | ✓ | ✓ | ✓ | | | | | |
| Add referees to the system | | | | | ✓ | ✓ | ✓ | | | | | |
| Maintain referee license levels and expiry dates | | | | | ✓ | | ✓ | | | | | |
| Mark a competitor's license as checked | | | | | | | ✓ | ✓ | | | | |
| Referee directory export, career pages and season statistics | | | own career page | | ✓ | ✓ | ✓ | | | | | |
| Manage training courses and participants | | | | ✓ | | | ✓ | | | | | |
| Edit competition info pages & files; copy from previous year | | | | | ✓ | ✓ | ✓ | ✓ | | | | |
| Notify registered competitors of an info change | | | | | ✓ | ✓ | ✓ | ✓ | | | | |
| Edit global materials library (also Content Editor) | | | | | | | ✓ | | | | | |
| Upload results through the results interface | | | | | | | ✓ | | | ✓ | | |
| View results upload status | | | | | | | ✓ | ✓ | ✓ | ✓ | | |
| Manage video links / video page layout | | | | | | | ✓ | | | | ✓ | |
| Manage SFTP users and keys *(legacy, on hold)* | | | | | | | ✓ | | | | | |
| Generate Samurai Cup standings *(on hold)* | ? (Q8) | | | | ? (Q8) | | ✓ | | | | | |
| View club members and club's previous competitors; add members and confirm club memberships | | | | | | | ✓ | | | | | club |
| Approve Club Representatives | | | | | | | ✓ | | | | | club |
| Vouch for a guardian link | | | | | | | ✓ | | | | | club |
| Review possible duplicate persons; merge persons | | | | | | | ✓ | | | | | |
| Manage users, assign federation roles, GDPR deletion, blacklist | | | | | | | ✓ | | | | | |
| Manage clubs | | | | | | | ✓ | | | | | |
| Trigger SuomiSport sync *(on hold)* | | | | | | | ✓ | | | | | |
| View audit log | | | | | | | ✓ | | | | | |
| View system status page: health, logs, integrations, background jobs *(on hold; also Maintainer)* | | | | | | | ✓ | | | | | |

### 2.8 Audit log

The system records an audit entry (who, what, when, before/after values) for:
- Federation role, competition staff and Club Representative assignments and removals
- Delegation requests, approvals (including the verification method), rejections, revocations, blocks and automatic expiry at 18
- Sign-in email changes, sign-in method links and removals, and changes to identity fields (name, date of birth, gender)
- Person merges and identity claims, including guardian invites to claim an account (§4.16)
- Creation, edits and removals of registrations (competitors, kata pairs, teams), including on whose behalf they were made
- Referee invitation status changes, including who made the change (referee via link, or manager/admin on their behalf)
- Registration opened/closed, Analyze runs
- GDPR operations (sync opt-out, data export, data deletion) and blacklist changes
- Competition status changes (published, cancelled, completed)
- Granting and revoking results upload access (JudoShiai Operator assignments and their credentials)
- Viewing system logs on the system status page (§4.20, on hold)

Audit entries are read-only and visible to Administrators. Retention period: see [open questions](open-questions.md) (Q9).

---

## 3. Core Entities

### Competition (Contest)
Represents a judo competition event.

**Attributes:**
- Name, city/venue, full address
- Status: Draft / Published / Cancelled / Completed (see [§4.1](#41-competition-lifecycle-management))
- Start date, end date
- Registration opens at (date and time) and registration deadline (date and time, Finnish time)
- Changes allowed until (date and time; after this only competition staff can change entries)
- Key facts: weigh-in times, entry fee, payment instructions (payments are handled outside the system), invitation PDF (shown on the overview)
- Geographic area (one of the six areas in [§5 Geographic Areas](#geographic-areas))
- Number of tatami mats
- Target number of referees needed, optionally broken down by minimum license level
- Default reply deadline for referee invitations; open call for referees (on/off)
- Match duration (minutes per bout)
- Competition level — one of the codes in [§5 Competition Levels](#competition-levels)
- Manual registration override: closed / reopened by staff regardless of the configured times
- Maximum competitor capacity, and optional maximum per category
- Waiting list promotion: automatic (default) or decided by the manager
- Current competitor count (calculated from registrations)
- Up to 4 video stream URLs (one per tatami)
- Video page layout: grid of all tatami streams, or one large stream with a tatami selector
- Extra competitor data field definitions — a configurable per-competition schema for event-specific fields (e.g. "Weight category note" or "Training camp")
- Staff list — users holding competition roles for this competition (see [§2.3](#23-competition-roles)), with one manager optionally marked as primary contact
- Reference to the previous year's edition of the same competition (for continuity)
- Categories (see below)

For the full field list and data types, see [Specifications §1: Database Schema](specifications.md#1-database-schema).

**Competition Categories:**
Each competition has its own configurable set of categories. The structure of a category and the rules that apply to it are defined in [§5 Category Definition Rules](#category-definition-rules).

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

### Person
The identity of an individual — adult or child, Finnish or foreign, with or without a login. Every competitor, referee, guardian, coach, club representative and staff member is a Person. A Person carries the individual's history (registrations, results, referee invitations, courses) across years.

**Mandatory fields:** first name, last name, gender (man / woman / unspecified; must be chosen, never empty), date of birth (exact date — needed for the age 13 and 18 rules and for duplicate detection). Exception: persons migrated from the current system may lack a date of birth; they are marked "date of birth missing" and asked for it the next time they sign in or are registered.

**Optional fields:** nationality (IOC code, default FIN), club membership(s) (club from the club table, or free text for clubs not in it; each membership is confirmed by a Club Representative of that club), judo grade (6th kyu through 10th dan), referee license level (D / C / B / A / INT B / INT A), referee active/inactive flag, SuomiSport IDs (internal and public), phone, email, postal address, geographic area (one of six Finnish regions), profile picture (photo or avatar — see below), default competition category code and default weight class (pre-fill registration forms), GDPR no-sync flag (blocks SuomiSport sync), blocked club representatives (clubs whose representatives may not act for this person), public competitor page visible (default: yes — see [§4.17](#417-competitor-record--history)).

**Field ownership:** once the SuomiSport sync is in place, every field records whether it is **SuomiSport-owned** (synced, read-only in Judokisa) or **Judokisa-owned** (editable). See [§5 SuomiSport-owned fields](#suomisport-owned-fields); in the first version all fields are Judokisa-owned.

**Profile picture:** every Person can have a profile picture — an uploaded photo or a chosen avatar. Without one, an initials avatar is shown.
- Set by the person themselves (13+), or by a guardian or trusted helper (§2.6); for children under 13, only guardians can set it
- Uploaded photos are cropped to a square, resized, and stripped of embedded metadata (e.g. location)
- Shown on the person's profile, personal record page and — if the public page is visible — the public competitor page
- Anyone can report an inappropriate picture; Administrators can remove it

**Contact details for minors:** for a person under 18, notifications and the contact details used in registrations are those of their guardians (or of the registering club representative), not the child's own.

A Person can be created by: migration from the current system, self sign-up, a guardian adding a child, a Club Representative adding a club member, an Administrator or Coordinator adding a referee, a registrant adding a competitor not yet in the system (e.g. a foreign athlete), or — once in place — the SuomiSport sync. Every new Person is checked against existing ones (name + date of birth + club); possible matches go to a merge review instead of creating a duplicate.

---

### Account
A way to sign in. An Account is linked to exactly one Person; a Person has at most one Account. A Person without an Account (e.g. a young child, or a foreign athlete) can still be registered by others.

**Fields:** linked person, sign-in methods (verified email one-time code / magic link, passkeys, Google, Apple, Microsoft — no passwords), notification email, language preference, federation roles (zero or more of Administrator, Commission, Coordinator, Course Instructor, Content Editor, Maintainer — see [§2.2](#22-federation-roles)), created by (self / guardian / administrator), blacklist flag (blocks sign-in), last sign-in.

Competition roles are stored on the competition's staff list and Club Representative roles on the club, not on the account. Whether a person is a referee follows from their referee license level (see [§2.5](#25-profile-attributes-not-permissions)).

---

### Delegation
Permission for one person (the **delegate**) to act for another (the **subject**). See [§2.6](#26-acting-on-behalf-of-others-delegations) for what each type allows.

**Mandatory fields:** subject person, delegate person, type (Guardian / Coach / Trusted helper), status (Requested / Active / Rejected / Revoked / Expired), requested by, requested at.

**Optional fields:** approved by, approved at, verification method (SuomiSport guardian match / approved by the athlete / vouched by club representative / invited by existing guardian / admin), valid until (for Guardian: the subject's 18th birthday), revoked by, revoked at.

---

### Competitor (Registration)
A registration of one Person into one competition category.

**Mandatory fields:** competition, person, competition category (including weight class), contact email for the event (for minors: a guardian's or the registering club representative's), registered by (account), registered on behalf of via (self / guardian / coach / trusted helper / club representative / staff).

**Status:** Registered / Waitlisted (with waiting list position) / Withdrawn (the competitor pulled out; still visible to organizers and kept in history) / Removed (entered by mistake; only the Competition Manager or an Administrator can remove).

**Optional fields:** contact phone for the event (pre-filled from the registrant's profile; an organizer who needs a phone for every entry adds it as a required extra field), extra field values for competition-specific data, license validity flag (null = not yet checked), license checked by and at, age eligibility flag and gender eligibility flag (null = not yet checked), withdrawn at, removed by and at.

Event contact details (email and phone) are removed automatically 3 months after the competition.

Name, date of birth, gender, club, nationality and grade come from the linked Person; the registration stores a snapshot of club and grade as they were at registration time, so historical results stay correct.

For field-level data types and constraints, see [Specifications §1: Database Schema](specifications.md#1-database-schema).

---

### Referee Invitation
Links a referee to a competition they have been asked to officiate, or have offered themselves for. One invitation per referee per competition.

**Mandatory fields:** competition, referee (Person), status, origin (invited by manager / offered via open call).

**Optional fields:** invited by (account), invited at, reply deadline, responded at, response note, response channel (one-click link / signed in / on referee's behalf by manager or admin), reminders sent at, cancellation reason, attendance recorded at, attendance recorded by.

Status values and allowed transitions are defined in [§5 Referee Invitation States](#referee-invitation-states). Used by [§4.2 Referee Recruitment](#42-referee-recruitment--management).

---

### Referee Availability
A referee's own indication of when they can or cannot officiate.

**Mandatory fields:** referee (Person), start date, end date, type (available / unavailable).

**Optional fields:** note.

---

### Kata Pair
A registration entry for a kata (forms) competition, consisting of two athletes performing together.

**Mandatory fields:** competition, category, person 1 and person 2 (each a [Person](#person)), registered by (account).

**Optional fields:** grade, soft-delete flag.

Used by [§4.5 Kata Registration](#45-kata-registration).

---

### Team
A registration entry for a team event, registered as a group for a specific category.

**Mandatory fields:** competition, category, team name, club.

**Optional fields:** registered by (account), team members (Persons), soft-delete flag.

Used by [§4.6 Team Event Registration](#46-team-event-registration).

---

### Club

**Mandatory field:** display name (as used in Judokisa). **Optional:** country (default Finland), official SuomiSport name (kept for the future sync; null if no mapping established — 21 clubs currently have no mapping), Club Representatives (accounts approved to act for the club). Club members are the Persons with a confirmed membership in the club.

140 Finnish clubs are pre-loaded in the system. See [Appendix: Pre-loaded Finnish Judo Clubs](appendix-clubs.md) for the full list with both display names and SuomiSport mappings.

---

### Training Course

**Mandatory fields:** name, location, start date, end date.

**Optional fields:** level (Update / Main Training / Other / Seminar), SuomiSport course ID (set when synced from the national database). Each course has a list of instructors and a list of participating referees (many-to-many), with a completion status per participant recorded by the instructor.

For field-level data types and constraints, see [Specifications §1: Database Schema](specifications.md#1-database-schema).

---

### Info Pages & Files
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

For storage details, see [Specifications §4: Competition Documents Storage Format](specifications.md#4-competition-documents-storage-format).

---

### Match History
A separate, regeneratable record of match results received from JudoShiai (through the results interface, or migrated from the current system). Each entry records the competition, category, round, the competitors (each linked to a Person where matched), the result, and the result details in JudoShiai's own terms: win code (e.g. ippon, waza-ari, decision, hansoku-make, fusen-gachi), golden score, the scores of both competitors and the technique type (throw, hold-down, choke, armlock) where available. Technique names are not recorded, because JudoShiai does not record them (Q64). Used for:
- Displaying past competition results
- Competitor records: podium counts, wins/losses, match history and head-to-head (§4.17)
- Samurai Cup points calculation *(on hold)*
- StarttiCup eligibility checking *(on hold)*

---

## 4. Feature Requirements

### 4.1 Competition Lifecycle Management

**Why:** The Federation needs to publish upcoming competitions and manage them from creation to post-event archival.

**Requirements:**
- Authorized roles (see [permission matrix](#27-permission-matrix)) can create competitions with all attributes
- Competitions appear in a public listing of upcoming events; past events are separately browsable
- The default view shows a limited number of upcoming competitions; a toggle expands to the full list
- Each competition has public tabs: overview, info, competitor list, registration, results (hidden when there are none), video streams
- **Competition status:** **Draft** (visible to staff only) → **Published** (public) → **Completed** (after the event). A competition can be **Cancelled** at any point; cancelling notifies everyone registered and all invited referees
- Competition managers and responsibles can edit logistics (tatami count, duration, referee count, venue) after creation
- A competition can reference the previous year's edition of the same competition for continuity
- The system tracks registered competitor count vs. maximum capacity

---

### 4.2 Referee Recruitment & Management

**Why:** For each competition, the right number of qualified referees must be recruited, confirmed, and tracked — fairly across the referee pool, and with as little manual chasing as possible.

**Requirements:**

*Staffing overview*
- Each competition shows a **staffing view**: referees needed vs. invited, Maybe, Accepted and Declined, with any shortfall highlighted
- The referee need can optionally be broken down by minimum license level (e.g. "at least 4 referees at A level") — see open question Q17

*Finding and inviting referees*
- When inviting, the manager sees a **ranked list of suggested referees**, based on: marked availability, area / distance to the venue, license level suitable for the competition level, no clash with another accepted competition on the same dates, and number of competitions refereed this season (to share the load fairly)
- Only referees with an active license and active status are suggested; the manager can still search for and invite any referee
- The manager can select several referees and **invite them in one action**
- The manager can set a **reply deadline** for invitations

*Availability and open calls*
- Referees can mark dates or date ranges as **available or unavailable** for the coming season; managers see this when inviting
- A competition can publish an **open call**: referees see it and can offer themselves ("I'm available"); the manager approves or declines each offer. An approved offer becomes an Accepted invitation

*Responding*
- Invitation emails contain one-click **Yes / Maybe / No** buttons that work without signing in (a single-purpose, expiring link — see §4.14), with an optional note
- A referee can change their answer until the competition starts; withdrawing after accepting requires a reason and notifies the manager
- The competition manager or an admin can record a response on a referee's behalf (e.g. after a phone call)
- Referees who have not answered get an automatic reminder (default: 3 days after the invitation); the manager is notified when the reply deadline passes with no answer
- Each invitation follows [§5 Referee Invitation States](#referee-invitation-states)

*After accepting*
- Accepted referees receive a **calendar invitation** (.ics) that is updated automatically if the competition's date or venue changes
- Automatic reminders are sent 7 days and 1 day before the competition
- The manager can send a message to all accepted referees (e.g. meeting time, schedule, accommodation)

*Attendance*
- After the competition, the manager sees the list of Accepted referees pre-marked as Attended and only changes no-shows; attendance feeds each referee's career history

*Notifications*
- Email is the primary channel; web push notifications are available for referees who install the site on their phone. No SMS

*Directory and reports*
- A filterable **referee directory** (area, license level, international status, activity this season) with Excel export
- A **career page** per referee: competitions refereed, courses attended and license history; the referee can view and export their own
- **Season statistics**: number of competitions per referee, to support fair distribution
- The former fixed reports (by area, individual history, international list) are covered by the directory filters and career pages

*Contact details*
- Coordinators, Commission and Administrators see all referees' contact details
- Competition managers and responsibles see contact details only for referees invited to, or offering themselves for, their own competition; other referees are invited through the system without exposing their details

*Not included:* travel expenses, daily allowances and other referee compensation (see [Scope](#scope-of-the-first-implementation)).

---

### 4.3 Competitor Registration

**Why:** Competitors must be registered for specific weight categories with validated licenses and age eligibility.

**Requirements:**
- During the open registration window, a signed-in user can register themselves, persons they act for through a delegation, and — as a Club Representative — members of their club (see [§2.6](#26-acting-on-behalf-of-others-delegations))
- A registrant can also add a competitor who is not yet in the system (e.g. a foreign athlete); this creates a new Person, subject to the duplicate check
- Registration requires: the Person (name, date of birth, gender, club, nationality, grade), category including weight class, and an event contact email (for minors: a guardian's or the club representative's); a contact phone is optional and pre-filled from the registrant's profile
- The system validates:
  - Competitor's judo license — in the first version marked as checked by the competition manager (see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync))
  - Age and gender eligibility for the chosen category
- Validation issues never block registration: the registrant sees a warning when submitting, and the issues are shown as flags to organizers
- Categories the competitor is eligible for (age and gender) are listed first, followed by the others
- **Category proposal:** when a competitor is selected, the form pre-selects a default category based on their birth date (birth year vs. competition year, per [Category Definition Rules](#category-definition-rules)) and gender. The registrant can change it
  - If the person's saved default category is eligible, it is proposed first
  - Otherwise, if several categories are eligible (e.g. U18 and U21), the youngest eligible category is proposed; the registrant can choose any other category the competitor is eligible for
  - Categories the competitor is **not** eligible for (age or gender) can still be chosen, but the registrant sees a clear warning explaining why before submitting, and the registration is flagged as an eligibility issue for organizers
  - The person's saved default weight class, if set, pre-fills the weight class
- A competitor can be entered in several categories of the same competition (e.g. U18 and U21), but only once per category and in one weight class per category
- A guardian can register several children, and a Club Representative several club members, in one session
- Registered competitors can be edited or withdrawn by the registrant, the competitor themselves or anyone acting for them, the competition manager or an admin; only the Competition Manager or an Administrator can remove an entry made by mistake
- Competition staff and admins can view the full competitor list with all validation flags
- **Analyze function:** Scans all registrations for a competition and flags potential problems: reversed first/last names, duplicate entries, unchecked or invalid licenses (birth year mismatches vs. SuomiSport once the sync is in place)
- Registration can be manually closed (and reopened) by the competition manager or an admin at any time, regardless of deadline
- **Automatic open and close:** registration opens and closes automatically at the configured times (Finnish time). After the deadline, only competition staff can add late entries
- **Changes after the deadline:** registrants can change category or weight class and withdraw until the competition's "changes allowed until" time; after that only competition staff can change entries. A withdrawal after the registration deadline notifies the competition manager
- **Capacity and waiting list:** when the competition (or a category with its own limit) is full, new registrations go to a waiting list in order of registration. When a place frees up, the next person on the list moves up automatically and is notified — or, if the competition is set to manual promotion, the manager chooses who moves up
- **Confirmation emails:** registering, changing or withdrawing an entry sends a confirmation with a summary and a link to edit. It goes to the registrant and, for minors, to their guardians. Club Representatives receive one summary covering all their club's entries
- **My registrations:** every signed-in user has one page listing all registrations they made or that concern them or persons they act for, including waiting list positions
- **Public competitor list:** competitors grouped by category, with the number of competitors per category. Waitlisted competitors are not shown publicly, but see their own position
- **StarttiCup (Beginners) restriction** *(on hold — see [Scope](#scope-of-the-first-implementation))*: Competitors can only enter beginner-level competitions if they have not exceeded a win threshold in regular competitions (prevents experienced competitors from entering beginner events). See details in the following sections.

---

### 4.4 Bulk Registration

**Why:** Club coaches need to register many competitors at once efficiently.

**Requirements:**
- Download an Excel template pre-configured for a specific competition's categories
- Upload a completed Excel file to bulk-register competitors; errors are reported row by row
- **In-browser bulk registration:** Club Representatives see their club's members with the proposed category already filled in for each (see category proposal in §4.3), select members and register them all in one action. The Excel route remains available
- Download current competitor list as Excel for record-keeping or re-use
- Download the competitor list as a **JudoShiai import file** (CSV); each row carries the entry's ID in JudoShiai's ID column, so results link back to the right person (Q62, §6 JudoShiai)
- Club Representatives can download a "my club's previous competitors" Excel template pre-filled with the club members who have competed before

---

### 4.5 Kata Registration

> **Open:** registration rules for this entry type are still to be confirmed — see open questions Q24–Q26, Q28.

**Why:** Kata (forms) competitions use pairs of athletes, not individuals.

**Requirements:**
- Kata competitions accept pair registrations (two athletes per entry) — see [Kata Pair](#kata-pair) for the fields
- Pairs can be edited after initial registration

---

### 4.6 Team Event Registration

> **Open:** registration rules for this entry type are still to be confirmed — see open questions Q24, Q27, Q28.

**Why:** Some competitions include team events requiring grouped entries.

**Requirements:**
- Teams are registered as a group for a specific category
- Team registration is separate from individual competitor registration
- Each team has a team name and club affiliation — see [Team](#team) for the fields

---

### 4.7 Results & Video Streaming

**Why:** Spectators and remote followers want to follow competition results and watch matches in real time.

**Requirements — video streaming (in scope):**
- Each competition can have up to 4 video stream URLs (one per tatami), displayed as embedded players
- The Video Operator of the competition manages the stream links
- The video page uses one of the fixed layouts: a grid of all tatami streams, or one large stream with a tatami selector. Organizers can add content blocks (§4.12) next to the streams. Custom HTML pages are not supported
- The video page works well on phones (one responsive page, no separate mobile view)

**Requirements — results interface (in scope; implementation to be specified):**
- During the competition, JudoShiai uploads data to Judokisa **in real time** through a results interface: the competitor list as drawn, the **match order per tatami** (upcoming matches), match results (incl. winning score), and final standings
- Only the competition's JudoShiai Operator (or credentials issued to them for that competition) can upload, and only for that competition; access ends when the competition is completed
- Uploads are idempotent — re-sending the same data does not create duplicates — and every upload is stored so match history can be regenerated
- Competition staff see the **upload status**: connected / last update received / errors
- Uploads use HTTPS only; JudoShiai's own FTP/SFTP upload is not used. The data is sent by a Judokisa uploader at the venue or by an HTTPS upload added to JudoShiai (Q61). The protocol details, authentication method and data format are defined in the specification. The legacy SFTP mechanism (§4.8) is kept for reference only

**Requirements — results view (in scope):**
- Each competition has a results view showing live results during the competition and final results afterwards; the page **updates automatically** without reloading
- Past competitions show results migrated from the current system; the Results tab is hidden for competitions without results
- Received results feed [Match History](#match-history) and competitor records (§4.17)

---

### 4.8 SFTP User Management

> **⚠️ Out of scope for the first implementation — legacy implementation, to be revisited.** The content below describes how the current system works and is kept for reference. It must be redesigned before it is built; see [Scope](#scope-of-the-first-implementation).

**Why:** JudoShiai operators need secure file-upload access to exactly one competition's directory — no more.

**Requirements:**
- Each competition can have one results SFTP user and one video SFTP user
- Users are confined to their competition directory (cannot navigate outside it)
- Authentication uses SSH public key only — no passwords
- SSH keypairs are generated per competition; the private key is downloadable by admins
- SFTP users are provisioned and deprovisioned via the system (backed by server-side scripting)

For SFTP username conventions, SSH key type, and provisioning details, see [Specifications §7: SFTP User Management](specifications.md#7-sftp-user-management).

---

### 4.9 SuomiSport Integration

> **⏸ On hold — not part of the first implementation.** Kept as reference from the current system; to be revisited. See [Scope](#scope-of-the-first-implementation) and open questions Q21–Q22.

**Why:** SuomiSport is the national sports service platform used by Finnish sports federations, including Judoliitto, for licenses, memberships and training records. It is the authoritative source for referee licenses, club names, and competitor certifications.

**Requirements:**
- The system syncs referee personal and license data from SuomiSport: name, club, license dates, grade, contact info, guardian contact for minors
- Competitor license validation uses synced SuomiSport data
- Referee training course completion records (merits) are synced from SuomiSport
- Syncs run as background jobs and can be manually triggered by admins
- The UI shows sync progress for long-running jobs
- Each Person can be linked to their SuomiSport ID
- Synced fields are SuomiSport-owned and read-only in Judokisa (see [§5](#suomisport-owned-fields))
- Club memberships are synced and determine which persons a Club Representative may register
- Guardian contacts for minors are synced and used to verify guardian links automatically (see [§4.16](#416-identity-guardianship--delegation))
- Users can opt out of SuomiSport data sync (GDPR flag)

---

### 4.10 Samurai Cup Rankings

> **⏸ On hold — not part of the first implementation.** Kept as reference from the current system; to be revisited. See [Scope](#scope-of-the-first-implementation).

**Why:** The Federation runs a multi-event points series (Samurai Cup) to rank competitors across the season.

**Requirements:**
- The system calculates Samurai Cup standings for a selected year
- Points are aggregated across all competitions in the year that participate in the series
- **Points per competitor per competition:**
  - 1 point for participating
  - 1 point per match won
  - Placement bonus: 1st = 9 pts, 2nd = 6 pts, 3rd = 3 pts
- Rankings are per weight category
- **Tiebreaker order:** Total points → number of wins → 1st places → 2nd places → 3rd places → 4th–5th places → 6th–7th places → last name (alphabetical)
- Club standings are also produced by summing all competitors' points per club
- Output is a printable/shareable HTML page
- Rankings are generated on demand for a selected year

---

### 4.11 Competition Results for Press

> **⚠️ Out of scope for the first implementation — legacy implementation, to be revisited.** The content below describes how the current system works and is kept for reference. It must be redesigned before it is built; see [Scope](#scope-of-the-first-implementation).

**Why:** Journalists and press contacts need a clean, copy-paste-ready result list in a standardized format that can be dropped directly into a press release or news article without further editing.

**Requirements:**

**Output format:**
- Delivered as plain text (`text/plain`), viewable directly in a browser or saved as a file
- No HTML markup, no download prompt — raw text only
- One category per line, immediately followed by all its results on a single line, semicolon-separated
- Format per line: `[Category label]` on its own line, then `1. Last First, Club; 2. Last First, Club; 3. Last First, Club; …`

**Example output:**
```
Men under 66 kg
1. Tolonen Urho, Koyama; 2. Hätinen Riku, Koyama; 3. Suvanto Aleksi, Koyama; 3. Kolehmainen Tauno, Helsingin JS

Women over 78 kg
1. Marttinen Satu, Tampereen Judo; 2. Savolainen Pirjo, Espoon JK
```

**Category label format:**
- The full human-readable category name is used, derived from the competition's category definitions
- Weight class is expressed as "under X kg" (for `-66`) or "over X kg" (for `+100`)
- Labels are language-aware: Finnish when the UI language is Finnish ("alle 66 kg", "yli 78 kg"), English otherwise

**Data source:**
- Results are read exclusively from the result file uploaded by the JudoShiai operator via SFTP — not from the competitor registration table
- If no results file has been uploaded yet, the view returns nothing

For the exact file format, see [Specifications §2: JudoShiai File Formats](specifications.md#2-judoshiai-file-formats).

**Category ordering:**
- Categories appear in the order they exist in the uploaded results file — no re-sorting is applied

**Placements shown:**
- All placements are shown (1st, 2nd, 3rd, and beyond) — there is no cutoff
- Tied positions (e.g. two 3rd places) are both listed with the same position number

**Access:**
- Publicly accessible — no login required
- Available for any competition that has a results file uploaded

---

### 4.12 Competition Info Pages & Files

**Why:** Each competition has specific information (schedules, rules, accommodation, maps, entry fees) that must be published to participants and the public — in a form that works on phones, can be linked to and found, and doesn't have to be rebuilt every year.

**Requirements:**
- Authorized users (see the [permission matrix](#27-permission-matrix)) create and edit info pages from **blocks** (see [§3 Info Pages & Files](#info-pages--files)); raw HTML is not supported
- Every page is a real page with its own address under the competition (e.g. `/kilpailut/<competition>/info/<page>`) — no inline frames. Pages are mobile-friendly, shareable, bookmarkable and indexable by search engines
- The info section shows a menu of up to two levels; on phones it collapses into a compact menu. The first page opens by default
- Pages have a status: **Draft** (only editors see it), **Published** (in the menu), **Unlisted** (reachable by link, not in the menu). Unlisted replaces the former "hidden" flag
- Menu structure and order are editable via drag-and-drop
- Files (PDFs, images, other assets) can be uploaded and used in blocks or linked from the menu; replacing a file keeps its address; images are resized automatically; uploads have a size limit
- **Structured key facts** on the competition — weigh-in times, entry fee, payment instructions, invitation PDF — are entered as competition fields and shown on the competition overview, not only inside pages
- **Standard page set:** a new competition starts with the standard draft pages listed in §3
- **Copy from previous year:** with one action, editors copy the info pages and files of the previous year's edition of the competition (see the previous-edition reference on Competition), then update them
- **Languages:** each page has a Finnish and an English version. If the English version is missing, English visitors see the Finnish version with a "not available in English" notice. Editors see which pages are missing a translation
- **Notify registered competitors:** when publishing a change, the editor can choose to email everyone registered for the competition (for minors: their guardians or registering club representative), with a short change note and a link to the page
- All published and unlisted content is publicly accessible (no login required)
- Old addresses from the current system redirect to the new pages

---

### 4.13 Global Materials Library

**Why:** The Federation publishes general judo resources (rulebooks, forms, guidelines) not tied to any specific competition.

**Requirements:**
- Uses the same pages, blocks, files, statuses and language rules as competition info pages (§4.12)
- Pages and files can be assigned to **categories** (e.g. Rules, Forms, Referee materials) and the library is **searchable**
- Accessible from the main navigation for all visitors
- Editing access: Administrators and **Content Editors** (see [§2.2](#22-federation-roles))

---

### 4.14 Accounts & Sign-in

**Why:** Referees, staff, guardians, coaches and athletes need a low-friction, secure way to sign in. Passwords are a support and security burden for a volunteer-run system.

**Requirements:**
- Sign-in methods: email one-time code or magic link, passkeys, and social sign-in with Google, Apple or Microsoft
- No passwords — and therefore no password reset flow
- An email address is verified before it can be used for sign-in or notifications
- Sign-ins with the same verified email (e.g. Google and email code) belong to the same Account
- A second sign-in factor is not required in the first version, including for federation roles (open question Q40)
- Referee invitation links allow one-click response without signing in; each link is limited to that single invitation and expires
- Users can edit their own profile; once the SuomiSport sync is in place, SuomiSport-owned fields are shown read-only with a visible indicator (see [§5](#suomisport-owned-fields))
- Admins can create, edit, deactivate and view any account; admins assign federation roles; competition staff are assigned per competition and Club Representatives per club (see [§2](#2-user-roles--permissions))
- A blacklist prevents specific individuals from signing in
- A sign-in lasts while it is used: it ends after 30 days without use (and at the latest after a fixed outer limit); users can sign out on one device or everywhere
- A user who has lost access to their sign-in email is helped by an Administrator, who checks their identity outside Judokisa, records how, and changes the email; both addresses are notified
- No strong electronic identification (Suomi.fi, bank ID) in the first version; it may be added later to verify guardianship

**Privacy & GDPR:**
- Users can download their own data (and the data of persons they are guardians of) in a machine-readable format
- Users can request deletion. Deletion removes contact and profile data; competition results are retained as sporting history — whether with name or anonymized is to be confirmed (Q13)
- Users can opt out of SuomiSport sync (GDPR no-sync flag)
- Competitor contact details (phone, email) on registrations are removed automatically after a retention period following the competition (3 months after the competition ends)
- The system records consents and authorizations: who gave them, when, for whom, and to what
- Public pages show a competitor's full name, club and category — also for minors, as today — but never date of birth or contact details

---

### 4.15 Language Support

**Why:** International competitions require English; Finnish is the daily working language.

**Requirements:**
- Languages: **Finnish (default) and English** only — no Swedish
- Users can switch language at any time; the preference is saved on their account
- Competition info pages and the global materials library have Finnish and English versions (see [§4.12](#412-competition-info-pages--files))
- All user-visible labels and messages are translatable
- Date formats follow Finnish convention (DD.MM.YYYY) in the Finnish UI
- All times are shown in Finnish time (Europe/Helsinki)

---

### 4.16 Identity, Guardianship & Delegation

**Why:** Most competitors are minors. Guardians need to manage their children's participation, coaches need to register their athletes, and every individual needs one consistent identity from their first competition to adulthood.

**Requirements:**

*Children and guardians*
- A signed-in guardian can add a child: creating a new Person, or requesting a link to a Person that already exists (e.g. migrated, or added by a Club Representative)
- A child does not need a login: a child is a Person without an Account, and guardians register them, see their record and receive their notifications through the guardian delegation. Their identity and history are kept from their first registration
- A guardian can create a login for a child of any age; children under 13 cannot sign up on their own
- **Guardian invite:** when the child has their own email address, a guardian can invite the child from "My people". The child signs up from the invitation link with any sign-in method, and the new Account is linked directly to the child's existing Person — no matching or further approval is needed, because the inviting guardian is already verified. The invitation is single-use and expires. A guardian's own email cannot be used, because one verified email belongs to one Account
- A guardian link to an existing Person becomes active when one of the following verifies it:
  - the guardian's verified email matches a guardian contact recorded in SuomiSport (automatic) — *only once the SuomiSport sync is in place*
  - the child, if 13 or older with their own login, approves the request
  - a Club Representative of the child's club vouches for it
  - an existing guardian of the child invites them
  - an Administrator approves it
- A pending request gives no access to the child's data. A request nobody confirms within 30 days expires; everyone who can confirm it is notified when it is made
- Guardians, coaches and trusted helpers must be 18 or older
- A child may have several guardians with equal rights; a guardian cannot remove another guardian — only an Administrator can (e.g. in custody disputes)
- A person aged 13+ who signs up without a guardian invite and matches an existing Person **claims** that identity; the claim must be approved by a guardian, a Club Representative of their club, or an Administrator. While the claim is pending, the person (also aged 13–17) can use their account and register themselves; once approved, their history appears and guardians see those registrations

*Coaches and clubs*
- By default, Club Representatives can register any member of their club (§2.4) — no per-athlete link is needed
- A guardian, or the athlete if 13+, can add a personal **coach** delegation (e.g. a coach from another club) and revoke it at any time
- A guardian, or the athlete if 13+, can block a club's representatives from acting for the athlete

*Turning 18*
- On the 18th birthday, all Guardian delegations for the person end automatically; guardians and the person are notified
- If the person has no login, they receive an invitation to claim their identity — only at their own recorded email, never at an address that belongs to a former guardian's account. Without such an address no invitation is sent; the person can sign up and claim their record
- Coach delegations remain, now managed by the person themselves
- The person can invite a former guardian back as a **trusted helper**

*Transparency*
- Every person with a login sees a "who can act for me" view listing guardians, coaches, trusted helpers and club representatives, with the ability to manage them according to §2.6
- All delegation changes are written to the [audit log](#28-audit-log)

*Duplicates*
- New Persons are matched against existing ones (name + date of birth + club); possible duplicates go to an Administrator review queue where Persons can be merged

---

### 4.17 Competitor Record & History

**Why:** Athletes (and their parents) want to see their judo career in one place — competitions entered, podium places, wins and losses, and how they have fared against specific opponents. The public, coaches and media want to see an athlete's competition record.

**Data source:** [Match History](#match-history) — results received through the results interface (§4.7) and results migrated from the current system. Match details (opponent, score) are shown only where the source data contains them; otherwise the UI shows "details not available".

**Personal record page (signed in)** — visible to the athlete, their guardians and trusted helpers, their coaches (coach delegations), and the Club Representatives of their club (see [§2.4](#24-club-roles) and [§2.6](#26-acting-on-behalf-of-others-delegations)):
- **Summary:** number of competitions, podium places (1st / 2nd / 3rd counts), total wins and losses, win percentage, and wins broken down by **winning score** (Ippon / Waza-ari / Yuko / other — see below)
- **Competition history:** every competition entered — date, competition, category and weight class, club at the time, final placement, wins and losses in that competition
- **Full match history:** every match — competition, date, round, opponent (name, club), result (win / loss), the **winning score** (Ippon, Waza-ari or Yuko), and the technique type (throw, hold-down, choke, armlock) where available
- **Winning score:** each win and loss shows whether it was decided by **Ippon**, **Waza-ari** or **Yuko**. Yuko appears only in older results (it was removed from the IJF rules in 2017). Wins decided otherwise (e.g. penalties, decision, walkover) are shown as "other" with the reason where the data has it (see Q34). If the source data has no score, "not available" is shown
- **Head-to-head:** per opponent — number of matches, wins, losses, and the date of the last match; opening an opponent shows the individual matches
- Filters: season / year, category or age group; the summary updates to match the filter
- Includes individual, kata and team results where the data distinguishes them (kata and team shown separately)

**Public competitor page** — no login required:
- Profile picture (see [§3 Person](#person)), name, club, and the **competition record**: competitions entered with final placement, podium counts (1st / 2nd / 3rd), and wins broken down by winning score (Ippon / Waza-ari / Yuko / other)
- Does **not** show the full match history, head-to-head records, date of birth or contact details
- Reached from competitor lists and results (names link to the page) and from a competitor search
- **Visible by default.** The athlete (or, for a minor, a guardian) can hide the public page in personal settings. When hidden, the athlete does not appear in competitor search and their name in competitor lists and results is not linked; the name itself still appears in competition results

**Linking results to persons:**
- Each match history entry is linked to a [Person](#person). Migrated results are linked by SuomiSport ID where available, otherwise by name + club + birth year, with uncertain matches going to the admin review queue
- Unlinked results are not shown on any record page
- An athlete or guardian can report a wrong or missing result ("this is not me" / "a result is missing"); reports go to Administrators

---

### 4.18 Following Competitors

**Why:** Parents, coaches, friends and fans want to keep track of specific athletes — especially during a competition, when many matches run on several tatami at once.

**Requirements:**
- Anyone can **follow** a competitor whose public page is visible — from the public competitor page, competitor lists and results. Signed-in users' follows are saved on their account; visitors who are not signed in can follow on their current device only
- Following is **private**: nobody else, including the athlete, can see who follows whom
- One-click "follow all" for the persons a user acts for (e.g. a parent's children) and, for Club Representatives, their club members
- A **Following** list in the personal area shows followed competitors and their upcoming competitions (competitions they are registered for)
- During a competition, followed competitors are **highlighted** in the competitor list and results, with a "show only followed" filter
- **Upcoming match list:** the competition shows the order of upcoming matches per tatami, with followed competitors' matches highlighted, a "next match" indicator per followed competitor, and a link to that tatami's video stream. The match order comes from the real-time results interface (§4.7) and updates automatically
- Optional notifications (web push or email) when a followed competitor is registered for a published competition, and when their match is coming up (e.g. a few matches before it starts)
- If an athlete hides their public page, they can no longer be followed and existing follows stop showing them, except for persons who can act for them (§2.6)

---

### 4.19 Open API for Clubs and Personal Apps

**Why:** Clubs and individuals want to use Judokisa data and functions in their own websites and apps (e.g. a club website listing its members' upcoming competitions and results, or a personal training app). A generic, documented API avoids one-off integrations and lets the Federation's data be reused safely.

**Requirements:**
- **API first:** the backend exposes a generic API, and Judokisa's own web and mobile frontends use the same API as any other client. Most endpoints available to Judokisa's frontend are also available to club and personal apps
- **Scope to be determined in detail:** which endpoints are offered to external apps is defined in the specification. Some endpoints may be **read-only** for external apps (e.g. competitions, results, public competitor pages), while others allow writes (e.g. registering a club's members)
- **Same rules for every client:** every request is authorized by the backend with the same permission model (§2.7), delegations (§2.6) and privacy rules, whether it comes from Judokisa's own frontend or an external app. An external app can never do more than the user or club it acts for
- **Public data without sign-in:** public data (competition listings, competitor lists, results, public competitor pages) can be read without authentication, with rate limits
- **Documented and versioned:** a published API description (e.g. OpenAPI), versioned endpoints, developer documentation, and a test environment with sample data (see [sample-data.md](sample-data.md))
- **App register and control:** external apps are registered; users can see and revoke the apps they have authorized; Administrators can suspend an app
- **Auditable:** the audit log (§2.8) records which app made each change on whose behalf
- **The JudoShiai results interface (§4.7)** is one client of the same API, scoped to one competition

**Access model (built incrementally):**

| Access type | Who | How | First implementation |
|---|---|---|---|
| **Public read** | Anyone | No sign-in; rate limited; optional app key for higher limits and identification | **In scope** |
| **On behalf of a user** | Personal apps; club apps used by a coach or parent | OAuth 2.1 / OpenID Connect: the user signs in to Judokisa and approves the app's permissions (scopes); short-lived tokens; no secret needed in mobile or browser apps | Out of scope — architecture must allow adding it |
| **App to app** | Club systems | OAuth client credentials tied to one club; short-lived tokens; managed by the club's representatives | Out of scope — architecture must allow adding it |
| **Personal access keys** | A user's own scripts | Read-only, expiring (e.g. after one year), revocable keys | Later, if needed |

- **Read-only first:** external apps start with read access only. Write access (e.g. registering a club's members from the club's own system) is added later when concrete use cases require it
- **Coarse permission levels, not fine-grained scopes.** An app or key gets one or more of a few levels:
  - *Read my and my people's data* — own and dependants' registrations, records and upcoming competitions
  - *Read my club's data* — for Club Representatives
  - *Write* — added later; approved by an Administrator
- **An app never has more access than its user or club**, and never more than its approved level. The backend checks both on every request, in the same place and with the same permission matrix (§2.7) and delegations (§2.6) as for Judokisa's own frontend — the level check is one extra condition, not a separate system
- **Self-service registration:** anyone can register an app for public read and for reading their own data, without approval; each app gets an app identifier and rate limits
- **No full-access keys:** a key or app with the same rights as the user's own sign-in is not offered, because a leaked key would expose minors' data and allow registrations on their behalf
- **Identity stays as it is:** Person and Account remain the identity; an external app is a registered client with an owner (club or person) and an approved permission list. Club app credentials never exceed what the Club Representative role allows
- **Judokisa sign-in is the main way to give access:** an app that needs personal data uses Judokisa's own sign-in and identity ("Sign in with Judokisa", OAuth 2.1 / OpenID Connect). Judokisa is the identity provider: the user signs in to Judokisa and approves the app, and the app gets access through Judokisa's tokens. Apps do not need to build their own handling of sign-in, guardians or minors
- **Other integration methods are reserved for later** — out of scope for the first implementation, but the architecture must allow adding them:
  - *Account linking (OpenID pairing):* an app with its own existing users links each user to their Judokisa account once, through a Judokisa sign-in, and keeps the link
  - *Club-level matching:* a club matches its own member records to Judokisa people
  - other methods if concrete use cases require them
  - For this, every account has a stable identifier that is never reused or reassigned, and sign-in follows the OpenID Connect standard so that the identity can be passed to other apps later
- **Minors:** under 13, only a guardian can approve an app; from 13, the athlete can approve apps for their own data (§5 Age Rules)
- Users see and revoke approved apps in a "Connected apps" view next to "Who can act for me"
- **Architecture requirements for the first implementation** — so the later access types can be added without rework: a token-based authorization layer in the backend (not tied to the web frontend's session), permission scopes defined per endpoint, an app/client register in the data model, per-client rate limiting, and the app identifier recorded in the audit log
- **Exception:** the JudoShiai results interface (§4.7) uses competition-scoped app-to-app credentials from the start. It is the first app-to-app client and sets the pattern for later club integrations
- Sign-in and tokens can be handled by a managed identity service (e.g. Amazon Cognito, to be confirmed in the specification); authorization rules stay in Judokisa's own backend

---

### 4.20 System Status Page

> **⏸ On hold — not part of the first implementation.** Captured so the architecture allows it. Until then, Maintainers use the cloud provider's own monitoring tools and alerts (§7 Monitoring & Operations).

**Why:** Volunteer maintainers need a quick, real-time view of whether the system is working, especially on competition days, without access to the cloud console or to personal data. A shared view also makes it easier to bring in new maintainers.

**Requirements:**
- A simple, read-only page for **Maintainers and Administrators** (§2.2)
- **Service health:** is the service up, error rates and response times, current version and latest deployment
- **Logs:** recent errors and log entries, searchable by time and type. Logs shown here contain **no personal data** (names, emails, dates of birth and contact details are masked or left out); a log entry refers to a record by its identifier only
- **Integrations:**
  - JudoShiai results interface (§4.7): per active competition, last successful upload, recent failures
  - Outgoing email: sent, delivered, bounced and failed
  - Web push notifications: sent and failed
  - Open API (§4.19): requests and rate-limit hits per registered app
  - SuomiSport sync (§4.9, on hold): last run and errors, once the sync exists
- **Background jobs:** queued, running and failed jobs (emails, reminders, syncs) and their last runs
- **Backups:** last successful backup and last restore test (§7 Availability, Backup & Recovery)
- Alerts (§7 Monitoring & Operations) link to the relevant part of the page
- Viewing logs is recorded in the audit log (§2.8)
- Later, if needed: simple actions such as retrying a failed job, and a public status message for competition days (Q41)

---

## 5. Business Rules

### Competition Levels
| Code | Meaning |
|---|---|
| SM | Suomen mestaruus — Finnish Championships (main national championships) |
| NSM | *To be confirmed* — see [open questions](open-questions.md) |
| SC | Samurai Cup — competition counted in the Samurai Cup points series (§4.10) |
| FJO | *To be confirmed* — see [open questions](open-questions.md) |
| KV | International competition (requires Commission role to create) |
| StarttiCup | Beginner-level competition series |
| Kata | Forms/kata competition |
| Team | Team event competition |
| Muu | Other / unclassified |

### Category Definition Rules
- Categories are defined per competition
- Each category specifies: short code (e.g. `M`, `N`, `P18`, `T15`), English name, Finnish name, minimum age, maximum age (0 = no limit), gender eligibility, and an ordered list of weight classes
- Age eligibility uses year of birth vs. competition year (not exact birthdate)
- Weight class notation: `-66` = under 66 kg (up to and including), `+100` = over 100 kg
- Category gender eligibility: `men` / `women` / `both`. A person with gender *unspecified* is eligible only for `both` categories; men's and women's categories show an eligibility warning (warn, don't block)

### Referee Invitation States
```
Invited  → Maybe | Accepted | Declined     (referee may change between these until the competition starts)
Offered  → Accepted | Declined             (open-call offer, decided by the manager)
Accepted → Cancelled                       (referee withdraws; reason required; manager notified)
After the competition: Accepted → Attended | No-show
```
- *Maybe* replaces the former "Promising"; *Invited* replaces "Asked"; *Attended* replaces "Present"
- Responses can be recorded by the referee (link or signed in) or by the competition manager / an admin on their behalf; the audit log records who

### License Validation
- A competitor's license is valid if SuomiSport has an active (non-expired) license record for them. In the first version, the competition manager marks licenses as checked (see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync))
- License status is a flag — it does not block registration but is prominently visible to organizers
- Once the SuomiSport sync is in place, name or birth year mismatches between registration and SuomiSport data are also flagged separately

### StarttiCup Eligibility

> **⏸ On hold — not part of the first implementation.** Kept as reference from the current system; to be revisited. See [Scope](#scope-of-the-first-implementation).

- A competitor is flagged as ineligible for StarttiCup if they have **more than 5 wins** in regular-level competitions (i.e. 6 or more wins triggers the flag)
- Only wins from Finnish competitors are checked; foreign competitors (non-FIN) bypass the check entirely
- Wins in other beginner-type events (recognized by naming conventions) are excluded from the count to avoid double-penalizing beginners
- Win count is derived from the match history database
- The flag does not hard-block registration; it is surfaced as a warning visible to organizers during the analyze step

For the exact query logic and beginner-event name patterns used, see [Specifications §8: StarttiCup Eligibility Logic](specifications.md#8-startticup-eligibility-logic).

### Age Rules
- A person's date of birth is stored as an exact date. It is not verified against any trusted source in the first version; once the SuomiSport sync exists it comes from SuomiSport and is read-only
- Once set, a date of birth can be corrected by those allowed to edit identity fields (§2.6), except a change that moves the person across 13 or 18 on that day: only an Administrator may make it. Every change is audit-logged
- **Category eligibility** uses year of birth vs. competition year (unchanged; see Category Definition Rules)
- **Age 13 and 18 thresholds** (self sign-up, approving requests, guardian expiry) use the exact date of birth
- A person born on 29 February reaches an age on 28 February in non-leap years
- Under 13: cannot sign up on their own; a guardian can create a login for them
- 13–17: can sign up on their own; guardians keep their rights until 18
- 18: guardian delegations end automatically (see [§4.16](#416-identity-guardianship--delegation))

### Delegation Rules
- A delegation is only effective while its status is Active and, for Guardian type, before the subject's 18th birthday
- Pending or rejected requests give no access to the subject's data
- A guardian cannot revoke another guardian; only an Administrator can
- A block on a club's representatives overrides the club-based default for that athlete
- Club Representative authority applies only to persons who are members of that club (per confirmed club membership — see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync))

### First Version Without SuomiSport Sync
The SuomiSport sync is on hold (see [Scope](#scope-of-the-first-implementation)). Until it is in place, the first version uses these stand-ins. The SuomiSport ID is still stored on each Person, so the sync can later replace manually entered data.

| Normally from SuomiSport | First-version approach |
|---|---|
| Club membership (decides whom a Club Representative can register) | Recorded in Judokisa: a Club Representative adds members, or an athlete / guardian selects the club and a Club Representative of that club confirms it |
| Competitor license check | The competition manager marks each competitor's license as checked (who and when are recorded); unchecked licenses are flagged to organizers |
| Referee license levels and expiry dates | Entered and maintained by Administrators or Coordinators; initial values come from the migrated data |
| Automatic guardian verification from SuomiSport guardian contacts | Not available; the other verification methods apply (athlete approval, Club Representative vouching, existing guardian invite, Administrator) |
| Read-only SuomiSport-owned fields | All fields are Judokisa-owned and editable by those allowed in §2.6; the read-only marking applies once the sync is in place |
| Course completions | Recorded in Judokisa by the course instructor |

### SuomiSport-owned Fields

> Applies once the SuomiSport sync is in place. Until then, see [§5 First Version Without SuomiSport Sync](#first-version-without-suomisport-sync).

- Fields synced from SuomiSport (e.g. name, date of birth, club membership, grade, licenses, referee license level) are read-only in Judokisa
- The UI marks these fields clearly (e.g. an icon and the text "From SuomiSport — change it in SuomiSport") and links to SuomiSport where possible
- **Phone and email are always Judokisa-owned and editable**, even when SuomiSport also holds contact details (SuomiSport values may pre-fill them when a Person is first created, but never overwrite later edits)
- Other Judokisa-only fields (e.g. postal address, default category and weight) are editable by those allowed in §2.6
- For persons with the GDPR no-sync flag, or not present in SuomiSport, all fields are Judokisa-owned

### SFTP Access Security

> **⚠️ Out of scope for the first implementation — legacy implementation, to be revisited.** The content below describes how the current system works and is kept for reference. It must be redesigned before it is built; see [Scope](#scope-of-the-first-implementation).

- SFTP users have no shell access; they are confined to their competition directory only
- Only SSH key authentication is allowed — password authentication is disabled
- Private keys are generated once per competition and downloadable only by admins

### Geographic Areas
Finland is divided into 6 areas, used for competitions, referee recruitment and reporting:
Southwest, West, North, East, Southeast, South.

---

## 6. External Integrations

### SuomiSport (national sports service platform)

> **⏸ On hold — not part of the first implementation.** Kept as reference from the current system; to be revisited. See [Scope](#scope-of-the-first-implementation) and open questions Q21–Q22.

- **What:** OAuth2-authenticated REST API
- **Why:** Authoritative source for referee licenses, competitor certifications, and club master data
- **Data consumed:** Referee personal data, license periods, judo grade, training course completions, club info, guardian contacts for minors
- **Direction:** SuomiSport → Judokisa (read-only sync)
- **Trigger:** Background job, manually triggered by admin or scheduled

### JudoShiai (Competition Management Software)
- **What:** Desktop software used by referees during competitions to manage brackets and record match results
- **Why:** Live and final results come from JudoShiai — they are not entered manually into Judokisa
- **Export to JudoShiai:** Judokisa exports the competitor list as a CSV file that JudoShiai imports, with the entry ID in JudoShiai's ID column (Q20, Q62)
- **Integration:** JudoShiai data reaches Judokisa in real time through the HTTPS results interface (§4.7). JudoShiai itself only uploads by FTP/SFTP, so a Judokisa uploader at the venue or an HTTPS upload added to JudoShiai sends the data (Q36, Q61). *Legacy:* the current system uses SFTP uploads of JSON files (§4.8, kept for reference)
- **Data received:** competitor list as drawn, match order per tatami, match results (incl. winning score), final standings

### Email (Outbound)
- **Why:** Sign-in codes and magic links, email verification, registration confirmations, waiting list notifications, competition cancellations, info page change notifications, referee invitations, reminders and messages, calendar invitations (.ics), delegation requests and approvals, guardian invitations for a child to claim their account, 18th-birthday notifications
- **Delivery:** a transactional email service (deliverability requirements in §7)

### Web Push
- **Why:** Optional notifications for referees (and other users) who install the site on their phone
- **Direction:** Judokisa → user's browser

### Video Platforms
- **Why:** Live streams per tatami are embedded from YouTube or Vimeo (§4.7); Judokisa does not host video

### Maps and Embeds
- **Why:** Venue maps and allow-listed embeds in info pages (§3 Info Pages & Files), e.g. Google Maps

### Social Authentication
- **Why:** Lower barrier to account creation for referees, guardians, coaches and athletes
- **Providers:** Google, Apple, Microsoft (alongside email one-time code and passkeys; see [§4.14](#414-accounts--sign-in))

---

## 7. Non-Functional Requirements

### Access Control
- All sensitive pages enforce role checks; unauthorized access returns a clear message
- Public pages (competition list, competitor list, results, video streams, info pages) require no login
- Registering competitors requires signing in
- Permissions follow the [permission matrix](#27-permission-matrix); security-relevant changes are written to the [audit log](#28-audit-log)

### Data Integrity
- Registration records are never hard-deleted (withdrawn and removed entries keep their status); personal data in them can still be erased under GDPR (§4.14)
- Each individual has exactly one Person; duplicates are detected on creation and merged through admin review
- Migration from the current system must match existing competitors, referees and users into Persons (using SuomiSport IDs where available), with a manual review queue for uncertain matches
- Migration converts existing info pages to blocks where possible; content that cannot be converted becomes a single text block with unsafe code removed. Files are migrated as-is, and old page and file addresses redirect to the new ones
- Competition records are retained indefinitely as historical records
- The match history database can be fully regenerated from stored JudoShiai uploads and result files; result files from the current system must be migrated and kept for this purpose

### Accessibility
- The whole service meets **WCAG 2.2 level AA**: usable with keyboard and screen readers, sufficient contrast, usable when text is enlarged
- An accessibility statement is published
- Accessibility is checked with automated tests on every change
- Whether accessibility legislation formally applies to Judoliitto is to be confirmed (Q19); the AA target applies regardless

### Performance
- User numbers are small; peak load and capacity are not design drivers
- Public pages feel fast on a mobile phone over a 4G connection: main content visible within 2.5 s, response to a tap within 200 ms, no layout jumps while loading
- Background jobs (SuomiSport sync, emails, reminders) must not block the UI

### Availability, Backup & Recovery
- Availability target: **99.5% per month**
- No planned maintenance on competition weekends or on registration deadline days (a working practice for the developers, not an automated block — Q53)
- Recovery point objective (maximum data loss): **1 hour**; recovery time objective (back online): **4 hours**
- Backups are encrypted, stored in a second location, kept for **30 days**, and a restore is tested every quarter
- Match history is regenerable from source files (not critical to back up separately)

### Security
- The system is built and verified against **OWASP ASVS level 2**
- All traffic is encrypted (HTTPS only, HSTS); a strict Content Security Policy is enforced — no user-supplied code or HTML is executed anywhere
- Rate limiting on sign-in, one-time codes and one-click email links
- Dependencies are scanned automatically; secrets are never stored in code
- A penetration test is carried out before launch
- A public contact for reporting security issues is published (e.g. `security.txt`)

### Privacy by Design
- All data and services are hosted within the **EU/EEA**
- Data processing agreements are in place with all service providers
- A **data protection impact assessment (DPIA)** is completed before launch (the system processes children's data)
- Application logs contain as little personal data as possible and have a limited retention period

### Usage Analytics
**Why:** The volunteer team needs basic usage data to decide what to improve — not to profile users.

- Analytics is introduced in levels, each adding to the previous one:
  - **Level 0 — server metrics (from launch):** requests per page and API operation, errors, response times, daily counts of registrations and sign-ins, browser and device share; from the service's own logs and database, with nothing running in the browser
  - **Level 1 — cookie-less page analytics (beta):** page views, daily unique visitors counted without identifying anyone, referrers, device type, country, language and page load speed
  - **Level 2 — product events and funnels (later):** named events in key flows (e.g. registration started → category chosen → submitted; sign-in method chosen); the list of events is part of the specification
  - **Per-user analytics is not used:** no persistent user identifiers, cohorts or session recordings
- No personal data in analytics, including record identifiers: addresses are reported as route patterns (e.g. `/persons/:id`)
- No cookies or browser storage for analytics, so no consent banner is needed
- Analytics data is processed in the EU/EEA and reported only in aggregate
- Sign-in, GDPR and admin pages are counted as page views only, without events
- The analytics tool is chosen in an architecture decision (ADR)

### Monitoring & Operations
- Error tracking, and uptime monitoring with alerts to whoever operates the system (Q18); Maintainers (§2.2) receive technical alerts
- Logs are structured and contain no personal data beyond record identifiers, so that they can later be shown on the system status page (§4.20, on hold)
- Background jobs (SuomiSport sync, emails, reminders) are visible and failures alert the operator
- Outgoing email is configured for deliverability (SPF, DKIM, DMARC) and bounces are handled
- Infrastructure is defined as code; deployments are automated; a staging environment uses sample data only (never copies of production data)

### Cost & Hosting Model
- The system aims to **minimize fixed costs**: prefer managed, **usage-based services** (e.g. serverless compute, managed databases and storage that scale to near zero) over always-on servers
- Operational effort must stay low enough for a volunteer-run organization — no servers to patch or maintain by hand

### Maintainability
- Automated tests and a build-and-test pipeline run on every change
- Operations documentation covers deployment, backups/restore, and common admin tasks

### Browser Support
- Latest two versions of Chrome, Edge, Firefox and Safari, on desktop and mobile (iOS and Android). Internet Explorer is not supported

### Internationalization
- See [§4.15 Language Support](#415-language-support)

---

## 8. Key Screens / Navigation Structure

```
Public
├── Competition list (upcoming)
├── Competition list (past)
├── Competitor search → Public competitor page (competition record)
├── Global materials library (categories, search)
└── Competition detail
    ├── Tab: Overview (name, dates, place, status, key facts, registration status, referee count)
    ├── Tab: Info (menu of info pages + files)
    ├── Tab: Competitor list (by category, with counts; followed highlighted)
    ├── Tab: Match list (upcoming matches per tatami; followed highlighted; live)
    ├── Tab: Registration (individual / kata / team forms)
    ├── Tab: Results (live and final; migrated for past competitions; hidden when there are none)
    └── Tab: Video streams (per tatami, fixed layouts)

Authenticated — Everyone
├── My profile (edit personal data)
├── My record (summary, competition history, match history, head-to-head) — also for my children
├── My people (children / athletes I act for; add child; link existing person; invite a child to their own login)
├── Who can act for me (guardians, coaches, helpers, club reps; approve / revoke / block)
├── My registrations (incl. waiting list positions)
├── Following (followed competitors and their upcoming competitions)
└── My data (download / request deletion)

Authenticated — Referee
├── Invitations (Yes / Maybe / No) and open calls
├── My availability
├── My career page (competitions, courses, license history; export)
└── Course list

Authenticated — Club Representative
├── Club members (add members, confirm memberships, register, previous competitors)
├── Bulk registration (in browser / Excel)
├── Pending guardian-link vouch requests
└── Club representatives (approve new)

Authenticated — Competition staff (Manager / Responsible / Video Operator) and Admin
├── Competition management
│   ├── Create competition; publish / cancel / complete
│   ├── Edit competition details, key facts & categories
│   ├── Staffing view & referees (suggestions, invite, open calls, responses, attendance)
│   ├── Competitor registrations (view, flag, license check, analyze, waiting list, close / reopen)
│   ├── Info pages & files (standard set, copy from previous year, notify registrants)
│   ├── Video streams & layout (Video Operator)
│   ├── Results upload status (JudoShiai connection, last update, errors)
│   └── SFTP users & SSH keys — legacy, on hold
├── Referee management (Coordinator / Commission / Admin)
│   ├── Referee directory (filters, export) & season statistics
│   ├── Career pages
│   ├── Referee license levels & expiry (manual in first version)
│   └── Course management (create, edit, participants, completions) — Course Instructor
├── Global materials library editing — Content Editor / Admin
├── User management (admin only)
│   ├── User list & search
│   ├── Create / edit / deactivate user; assign federation roles
│   ├── Duplicate person review & merge (incl. unmatched results)
├── Result reports (wrong / missing results)
│   └── GDPR management
├── Club management
├── Audit log
├── System status (Maintainer / Admin) — on hold
├── SuomiSport sync — on hold
└── Samurai Cup rankings — on hold
```

---

## 9. Data Volumes & Scale Indicators

- 140 Finnish judo clubs pre-loaded (see [appendix](appendix-clubs.md))
- Dozens to hundreds of competitions per year (national + local + international)
- Up to several hundred competitors per large competition
- Dozens of referees per competition
- Referee database: hundreds of active registered referees
- Full IOC country list (~200 countries) for international competitor nationality selection
