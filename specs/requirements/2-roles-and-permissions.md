# 2. User Roles & Permissions

Access is based on four things: **federation roles** (apply across the whole system), **competition roles** (apply to one competition only), **club roles** (apply to one club only), and **delegations** (one person acting on behalf of another, e.g. a guardian for a child). Facts about a person — such as holding a referee license — are profile attributes, not permissions. A user may hold several roles at the same time, and different roles in different competitions and clubs.

Every individual in the system — adult or child, with or without a login — has a **Person** identity. A login is a separate **Account** linked to a Person (see [§3 Person](3-core-entities.md#person) and [Account](3-core-entities.md#account)).

## 2.1 Signed-in user (baseline)

Every signed-in user, without any extra role, can:
- View and edit their own profile (once the SuomiSport sync is in place, fields synced from SuomiSport are read-only — see [§5 SuomiSport-owned fields](5-business-rules.md#suomisport-owned-fields))
- Register **themselves** for competitions with open registration — at any age, as long as they can sign in
- Register the **persons they act for** through an active delegation (e.g. guardian → child, coach → athlete)
- View, edit and withdraw the registrations that concern themselves or persons they act for, and the registrations they made for as long as they can still register that athlete (access ends when the delegation is revoked, the club is blocked or the membership ends)
- Manage their own delegations: invite guardians, coaches or trusted helpers, approve or reject requests, revoke links, block club representatives
- Download their own data and request deletion (see [§4.14](4.14-accounts-and-sign-in.md))

Unauthenticated visitors (**Public**) can view all public pages: competition listings, competition overview, info pages, competitor lists, results, video streams and the global materials library.

## 2.2 Federation roles

Assigned by an Administrator. Apply to all competitions and data. Whether federation roles require a second sign-in factor is an open question (Q40).

There is always at least one active Administrator. An Administrator can't remove their own Administrator role, or deactivate or blacklist themselves; another Administrator does it (Q184). The first Administrator of an environment is made with a command, by a person with approved access to it. The command works only while there is no active Administrator (Q185).

A federation role has no age limit. It never changes the age and guardian rules for its holder: a minor with a role has the same rights over their own record, helpers and guardians as any other minor (Q187, [§5 Age Rules](5-business-rules.md#age-rules)).

| Role | Purpose |
|---|---|
| **Administrator** | Full access to everything, including user management, role assignment, GDPR operations, identity merge review, clubs, SuomiSport sync *(on hold)* and system configuration |
| **Commission** | Create competitions at any level and oversee international (KV-level) competitions; add referees to the system; assign competition staff |
| **Competition Organizer** | Create competitions at any level, and become the Competition Manager of each one they create. Gives no access to other competitions (Q226) |
| **Coordinator** | Manage the competition calendar; add referees to the system; maintain referee license levels and expiry dates; use the referee directory, career pages and season statistics |
| **Course Instructor** | Manage referee training courses and their participant lists |
| **Content Editor** | Edit the global materials library (e.g. the Federation's communications staff), without other admin rights |
| **Maintainer** | Keep the system running: view the system status page — health, logs, integrations, background jobs ([§4.20](4.20-status-page.md), *on hold*) — and receive technical alerts. For the volunteer developers who maintain the code base and operations. No access to competition, registration or personal data through this role, and no admin rights |

## 2.3 Competition roles

Assigned per competition (stored as the competition's **staff list**). A competition role gives management rights **only for that competition**. It doesn't give the right to create competitions: that comes only from a federation role (§2.2, Q226).

| Role | Purpose |
|---|---|
| **Competition Manager** | Runs the competition: recruits referees, manages registrations, edits competition details, info pages and video, uploads the results, and decides who else works on the competition: adds Competition Managers and Competition Responsibles, and removes Responsibles (Q225, Q226). Only an Administrator or Commission removes a Competition Manager or sets the primary contact (working assumption, Q229). One manager can be marked as **primary contact**; their email is the reply address of the competition's emails (Q83). (Replaces the former separate Manager and Assistant roles, which had identical capabilities.) |
| **Competition Responsible** | Local organizer with wide rights to run the competition: edits logistics, info pages and video, sees all registrations and adds, changes, moves and withdraws them, and invites referees and sees their contact details. Doesn't change the settings or categories, publish, cancel or complete, upload results or assign staff (Q225) |

The person who runs JudoShiai at the venue needs no role. A Competition Manager gives them an **upload credential** that can only upload the results of that competition and read the upload status ([§4.7](4.07-results-and-video.md)). The former JudoShiai Operator and Video Operator roles are dropped (Q225).

Because the role is tied to a specific competition, the former rule "managers recruit referees for competitions in their region" is no longer needed — a manager acts on the competitions they are assigned to.

## 2.4 Club roles

| Role | Purpose |
|---|---|
| **Club Representative** | Acts for one club — typically a coach. Can register any **member of their club** (club membership as recorded in Judokisa — confirmed by a Club Representative in the first version, see [§5 First Version Without SuomiSport Sync](5-business-rules.md#first-version-without-suomisport-sync)) for competitions without a per-athlete link, see the club's previous competitors, vouch for guardian links of club members (18+), and approve new representatives for the same club (18+). |

A signed-in person aged 13 or over asks to become a Club Representative of an approved club; an existing representative of the same club who is 18 or over, or an Administrator, approves the request, and an undecided request expires after 30 days. A representative can step down, and an Administrator can remove one; representatives cannot remove each other. The role has no end date and does not require membership in the club (Q77, Q78).

A Club Representative **aged 13–17** can register the club's members, see and change those entries, and see the member list, the members' full competitor records and the club's previous competitors. They can't add members or decide on memberships, vouch for guardian links, decide identity claims or approve representatives, because those decide who gets access to children's data. The limits end on their 18th birthday. Somebody without a date of birth can't be a representative until it is entered (Q227).

A guardian (or an athlete aged 13+) can **block** a club's representatives from acting for that athlete.

## 2.5 Profile attributes (not permissions)

- **Referee** — a user is a referee when they hold a referee license level (D / C / B / A / INT B / INT A), set by an Administrator or Coordinator (synced from SuomiSport once the sync is in place). Referees can see and respond to their own invitations and see their own competition and course history. They also see the names and license levels of the referees who have **accepted** an invitation to a published competition, but not contact details or anyone's other answers (Q228). Active/inactive status is kept on the profile.
- **Registrant** — not a role. "Registrant" is simply the account recorded as having made a registration.

## 2.6 Acting on behalf of others (delegations)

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

How delegations are requested, verified and ended is described in [§4.16](4.16-identity-and-delegation.md) and [§5 Delegation Rules](5-business-rules.md#delegation-rules).

## 2.7 Permission matrix

Legend: ✓ = allowed · **own** = records the user created, records about themselves, or records about persons they may act for (§2.6) · **club** = members of the club they represent · **?** = to be confirmed (see [open questions](../open-questions.md)). Competition- and club-role columns apply only to competitions or clubs where the user holds that role. "18+" = a Club Representative under 18 doesn't have it (§2.4).

| Action | Public | Signed-in | Referee | Course Instr. | Coordinator | Commission | Organizer | Admin | Comp. Manager | Comp. Responsible | Club Rep. |
|---|---|---|---|---|---|---|---|---|---|---|---|
| View public competition pages, results, video, documents | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| View public competitor pages (competition record) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| View full competitor record (match history, head-to-head) | | own | own | own | own | own | own | ✓ | | | own + club |
| Follow competitors (not signed in: on this device only) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Report a wrong or missing result | | own | own | own | own | own | own | ✓ | | | |
| Report an inappropriate profile picture | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Remove a profile picture (moderation) | | | | | | | | ✓ | | | |
| Edit own profile; manage own delegations | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Register competitors / kata pairs / teams (registration open) | | own | own | own | own | own | own | ✓ | ✓ | ✓ | own + club |
| Edit / remove registrations | | own | own | own | own | own | own | ✓ | ✓ | ✓ (no removing, Q47) | own + club |
| View all registrations incl. contact details and validation flags | | | | | | | | ✓ | ✓ | ✓ | |
| Run Analyze; close / reopen registration | | | | | | | | ✓ | ✓ | | |
| Create competition (non-KV) | | | | | ? (Q6) | ✓ | ✓ | ✓ | | | |
| Create KV competition | | | | | | ✓ | ✓ | ✓ | | | |
| Edit competition logistics (venue, tatami, duration, referee target) | | | | | | | | ✓ | ✓ | ✓ | |
| Edit level, categories and registration settings | | | | | | | | ✓ | ✓ | | |
| Publish, cancel or complete a competition | | | | | | | | ✓ | ✓ | | |
| Assign competition staff | | | | | ? (Q7) | ✓ | | ✓ | ✓ (removes only Responsibles, Q229) | | |
| Invite referees; record responses on a referee's behalf; record attendance | | | | | | | | ✓ | ✓ | ✓ | |
| View invited / offered referees of the competition and their contact details | | | | | | | | ✓ | ✓ | ✓ | |
| View the names and license levels of a published competition's accepted referees | | | ✓ | | ✓ | ✓ | | ✓ | ✓ | ✓ | |
| Publish an open call; approve or decline offers | | | | | | | | ✓ | ✓ | ✓ | |
| Respond to own referee invitations; mark own availability; offer self for open calls | | | ✓ | | | | | ✓ | | | |
| Browse referee directory and suggestions (without contact details) | | | | | ✓ | ✓ | | ✓ | ✓ | ✓ | |
| View all referees' contact details | | | | | ✓ | ✓ | | ✓ | | | |
| Add referees to the system | | | | | ✓ | ✓ | | ✓ | | | |
| Maintain referee license levels and expiry dates | | | | | ✓ | | | ✓ | | | |
| Mark a competitor's license as checked | | | | | | | | ✓ | ✓ | | |
| Referee directory export, career pages and season statistics | | | own career page | | ✓ | ✓ | | ✓ | | | |
| Manage training courses and participants | | | | ✓ | | | | ✓ | | | |
| Edit competition info pages & files; copy from previous year | | | | | ✓ | ✓ | | ✓ | ✓ | ✓ | |
| Notify registered competitors of an info change | | | | | ✓ | ✓ | | ✓ | ✓ | ✓ | |
| Edit global materials library (also Content Editor) | | | | | | | | ✓ | | | |
| Upload results through the results interface | | | | | | | | ✓ | ✓ (until completed) | | |
| View results upload status | | | | | | | | ✓ | ✓ | ✓ | |
| Manage video links / video page layout | | | | | | | | ✓ | ✓ | ✓ | |
| Manage SFTP users and keys *(legacy, on hold)* | | | | | | | | ✓ | | | |
| Generate Samurai Cup standings *(on hold)* | ? (Q8) | | | | ? (Q8) | | | ✓ | | | |
| View club members and club's previous competitors; add members and confirm club memberships | | | | | | | | ✓ | | | club (adding and confirming 18+) |
| Approve Club Representatives | | | | | | | | ✓ | | | club (18+) |
| Vouch for a guardian link | | | | | | | | ✓ | | | club (18+) |
| Review possible duplicate persons; merge persons | | | | | | | | ✓ | | | |
| Manage users, assign federation roles, GDPR deletion, blacklist | | | | | | | | ✓ | | | |
| Manage clubs | | | | | | | | ✓ | | | |
| Trigger SuomiSport sync *(on hold)* | | | | | | | | ✓ | | | |
| View audit log | | | | | | | | ✓ | | | |
| View system status page: health, logs, integrations, background jobs *(on hold; also Maintainer)* | | | | | | | | ✓ | | | |

## 2.8 Audit log

The system records an audit entry (who, what, when, before/after values) for:
- Federation role, competition staff and Club Representative assignments and removals, including the first Administrator made with the command
- Deactivating, blacklisting and reactivating an account
- An Administrator opening another person's page in the administration, and any other time a person's details are given to them only because they are an Administrator (Q186). Repeated openings of the same person or list by the same Administrator are recorded at most once an hour (Q195, Q196)
- Delegation requests, approvals (including the verification method), rejections, revocations, blocks and automatic expiry at 18
- Sign-in email changes, sign-in method links and removals, and changes to identity fields (name, date of birth, gender)
- Person merges and identity claims, including guardian invites to claim an account (§4.16)
- Creation, edits and removals of registrations (competitors, kata pairs, teams), including on whose behalf they were made
- Referee invitation status changes, including who made the change (referee via link, or manager/admin on their behalf)
- Registration opened/closed, Analyze runs
- GDPR operations (sync opt-out, data export, data deletion)
- Competition status changes (published, cancelled, completed)
- Granting and revoking results upload access (upload credentials)
- Viewing system logs on the system status page (§4.20, on hold)

Audit entries are read-only and visible to Administrators. Retention period: see [open questions](../open-questions.md) (Q9).
