# Clubs

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `CLB` |
| **Requirements** | [§2.4](../requirements/2-roles-and-permissions.md#24-club-roles), [§2.7](../requirements/2-roles-and-permissions.md#27-permission-matrix) club rows, [§3 Club](../requirements/3-core-entities.md#club), [§3 Person](../requirements/3-core-entities.md#person) (club memberships), [§5 First Version Without SuomiSport Sync](../requirements/5-business-rules.md#first-version-without-suomisport-sync), [§5 Delegation Rules](../requirements/5-business-rules.md#delegation-rules), [§4.4](../requirements/4.04-bulk-registration.md) (previous competitors) |
| **UX flows** | F5 step 1 |
| **Depends on** | [authorization.md](../authorization.md) §5–§8, [domain-model.md](../domain-model.md) §3, [features/identity-accounts.md](identity-accounts.md) (person matching), [features/delegations.md](delegations.md) (club blocks, vouching) |
| **Last updated** | 25.12.2026 |

## 1. Goal

Let a club's coaches act for the club's athletes without a link per athlete. Clubs need a trustworthy record of who belongs to which club, and of who represents each club. Until the SuomiSport sync exists, both records are kept in Judokisa ([§5 First Version](../requirements/5-business-rules.md#first-version-without-suomisport-sync)). Every membership is confirmed by both sides: the club and the athlete's family. Every representative is approved by the club or the federation.

What a Club Representative may then do is set out in authorization.md (`club` scope, §5.1; capabilities, §6.2). This spec covers how memberships and representatives start, how they are confirmed, how they end, and how they are shown.

## 2. Scope

**In scope**
- The club list: public reading, club names typed in by users (pending clubs), approving and merging pending clubs
- Club membership: requests from the person side, members added by a club, confirming, rejecting, ending
- The Club Representative's member list and the "previous competitors" list
- Club Representatives: requesting the role, approving, rejecting, stepping down, removal
- "My clubs" for the person, for a guardian, or for a child the guardian acts for

**Out of scope**
- Bulk registration and the "previous competitors" Excel template: `features/registration.md`. That spec uses the member list defined here
- Vouching for guardian requests and blocking a club's representatives: `features/delegations.md` (BR-ID-033, BR-ID-046)
- Approving identity claims as a Club Representative: `features/identity-accounts.md` (BR-ID-015)
- Admin screens (the club management page and the review queue): `features/admin.md`. This spec defines the rules those screens follow
- Club apps on the open API (§4.19): `features/open-api.md`, later
- Club membership from SuomiSport (Q15): on hold with the sync

## 3. Data

The entities are defined in domain-model.md §3. Specific to this feature:

| Entity | Field / derived value | Notes |
|---|---|---|
| ClubMembership | `started_by_side` *(new)* enum(person, club) | Which side made the request. The other side confirms it (BR-CLB-006) |
| ClubMembership | `end_reason` *(new)* enum(rejected, left, removed_by_club, merged, erased); `ended_by_account_id` *(new)* | Set when `status` becomes `ended` |
| ClubRepresentative | `status` *(new)* enum(requested, active, rejected, expired, removed); `requested_at` *(new)* | A representative starts as a request (BR-CLB-015). `approved_by_account_id` and `approved_at` are set on approval. `removed_by_account_id` also records the person who stepped down |
| ReviewItem | `kind` gains `pending_membership` | A membership request in a club with no active representative (BR-CLB-009) |
| Derived: **members** of a club | ClubMemberships with `status = confirmed` | Only these are in `club` scope (BR-AUTH-006) |
| Derived: **person side** of a person | The person, if they have an account and are 13 or older; everyone with `manage_helpers` for them (guardians); Administrators | authorization.md §6.2 |
| Derived: **club side** of a club | Active ClubRepresentatives of the club; Administrators | |
| Derived: **previous competitors** of a club | Persons with an EntryParticipant whose `club_id_snapshot` is the club, in a competition that ended this calendar year or in the two before | BR-CLB-014 |

Retention: an ended membership is kept as club history, together with its dates and end reason. An ended representative row is kept for the audit trail. Both appear in the person's data export (privacy-and-data.md §5.1).

## 4. API

Paths are under `/api/v1`. Every `GET` is `private` unless the row says otherwise. Every `POST` that creates something takes an `Idempotency-Key`, and every state change takes an `If-Match`.

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `listClubs` | `GET /clubs` | `club.view` | Public read | Query: `q` (name search), `country`, `includePending`. Approved clubs by default, in Finnish alphabetical order; cursor pagination. `x-cache: public-slow` |
| `getClub` | `GET /clubs/{clubId}` | `club.view` | Public read | Display name, country, status. A merged club returns the club it was merged into. `x-cache: public-slow` |
| `createClub` | `POST /clubs` | `club.manage` | No | Administrator. Creates an approved club |
| `updateClub` | `PATCH /clubs/{clubId}` | `club.manage` | No | Rename, change the SuomiSport name, approve a pending club |
| `mergeClub` | `POST /clubs/{clubId}/merge` | `club.manage` | No | Body: the club to keep (BR-CLB-003) |
| `listPersonClubMemberships` | `GET /persons/{personId}/club-memberships` | `club_membership.manage` | No | "My clubs": the person's memberships in every state but ended, plus ended ones on request |
| `requestClubMembership` | `POST /persons/{personId}/club-memberships` | `club_membership.manage` | No | Person side. Body: `clubId`, or `newClubName` (BR-CLB-002) |
| `listClubMembers` | `GET /clubs/{clubId}/members` | `club_members.manage` | No | Query: `status` (confirmed, requested), `q`. Cursor pagination. Fields per BR-CLB-013 |
| `addClubMember` | `POST /clubs/{clubId}/members` | `club_members.manage` | No | Club side. Body: `personId` (from previous competitors), or first name, last name, date of birth, gender and grade (BR-CLB-010) |
| `listClubPreviousCompetitors` | `GET /clubs/{clubId}/previous-competitors` | `club_members.manage` | No | BR-CLB-014 |
| `confirmClubMembership` | `POST /club-memberships/{membershipId}/confirm` | `club_membership.manage` | No | Only the side that did not start the membership (BR-CLB-006) |
| `rejectClubMembership` | `POST /club-memberships/{membershipId}/reject` | `club_membership.manage` | No | Same people as confirm |
| `endClubMembership` | `POST /club-memberships/{membershipId}/end` | `club_membership.manage` | No | Either side. Also cancels a request the caller's own side started (BR-CLB-011) |
| `listMyClubRoles` | `GET /me/club-representatives` | `club_representative.request` | No | Clubs the caller represents, and the caller's own requests |
| `requestClubRepresentative` | `POST /clubs/{clubId}/representatives` | `club_representative.request` | No | BR-CLB-015 |
| `listClubRepresentatives` | `GET /clubs/{clubId}/representatives` | `club_representative.approve` | No | Active representatives and pending requests, by name only |
| `approveClubRepresentative` | `POST /club-representatives/{representativeId}/approve` | `club_representative.approve` | No | BR-CLB-016 |
| `rejectClubRepresentative` | `POST /club-representatives/{representativeId}/reject` | `club_representative.approve` | No | |
| `removeClubRepresentative` | `POST /club-representatives/{representativeId}/remove` | `club_representative.remove` | No | Step down, or cancel one's own request (`self`), or remove someone (Administrator) (BR-CLB-017) |

These operations go into `api/openapi.yaml` when this spec is approved. The `club_members.manage` scope covers the club itself (authorization.md §5.1). A `club` grant on `club_membership.manage` covers memberships of the caller's club, and an `own` grant covers memberships of persons the caller can act for.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Club members | Normal | Confirmed members: name, age, grade, licence status. Search box. "Add member", "Previous competitors". On a phone, one card per member | F5 |
| Club members | Requests | Tab "To confirm": requests from athletes and families, with "confirm" and "reject". Tab "Waiting for the family": members the club added, with "cancel" | F5 |
| Club members | Blocked member | Name only, with "Has blocked the club's representatives". No details, and no actions except "end membership" | F5 |
| Club members | Empty | "No confirmed members yet. Add members, or add them from previous competitors." | F5 |
| Club members | Several clubs | The user represents more than one club: a club picker at the top | F5 |
| Add member | Form | First name, last name, date of birth, gender, grade | F5 |
| Add member | Added | "Onni Heikkinen is now a member of Tampereen Judo." | F5 |
| Add member | Possible existing record | "Onni may already be in Judokisa. We've asked [his family / the federation] to confirm the membership." The row appears under "Waiting for the family" and shows no details of the record | F5 |
| Previous competitors | Normal | Name, last competition and date, last category. "Add as member" per row, and for many rows at once | F5 |
| Previous competitors | Empty | "Nobody has competed for the club in the last three years." | F5 |
| Club representatives | Normal | Active representatives (name, since when). Pending requests with "approve" and "reject". "Step down" on one's own row | F5 |
| Profile | Club field | The clubs, a requested one marked "waiting for the club", and a link to "My clubs". Someone who may not act on the person side sees the clubs without the link | F4, F6 |
| My clubs | Normal | For the person or a child: each membership with its status (member, waiting for the club, the club wants to add you), "end membership" or, for a request, "cancel the request", and "join a club". Opened from the profile, and Back leads there | F4, F6 |
| My clubs | Empty | "No clubs yet." and "join a club" | F4, F6 |
| My clubs | End membership | Asks first: the club's representatives can no longer act for the person, and entries already made keep the club | F4, F6 |
| My clubs | Club wants to add you | "Tampereen Judo wants to add Onni as a member. Its representatives could then register him and see his date of birth, grade and results, but not your contact details." Buttons "confirm" and "reject" | F6 |
| Join a club | Form | Club picker with search. "My club isn't listed" lets the user type a name (BR-CLB-002); it comes with the club representatives' tools, not with "My clubs" (delivery-plan.md, Parked slices) | F4, F6 |
| Join a club | Pending club | "We've added [name] to the club list. The federation will check it." | F4, F6 |
| Become a club representative | Form and sent | Club picker (approved clubs only) and an optional message. Sent: "The club's representatives or the federation will confirm your request." | F5 |
| Become a club representative | Under 13 | The form is not offered. "Club representatives must be at least 13." | F5 |
| Any club screen | Representative aged 13–17 | The member list, previous competitors and registering work. Adding members, deciding requests and approving representatives are not offered: "You can do this when you're 18." | F5 |
| Any club screen | Permission denied | "You're not a representative of this club." Link to "Become a club representative" | — |
| Any club screen | Loading / error | Skeleton rows / "Couldn't load the club. Try again." | — |

## 6. Business rules

### Clubs

| ID | Rule | Source |
|---|---|---|
| `BR-CLB-001` | Anyone, including visitors who are not signed in, can read the list of approved clubs (display name, country). Pending clubs appear in pickers marked "not confirmed". Merged clubs never appear; their ID resolves to the club they were merged into | §3 Club, Q29 |
| `BR-CLB-002` | Wherever a club is chosen (first-time profile, adding a child, joining a club, registration), the user may type a name that is not in the list. A name that matches an existing approved or pending club (ignoring case, accents and extra spaces) reuses that club. Any other name creates a `pending` club that can be used at once, plus a `pending_club` review item | §3 Club, Q29 (working assumption) |
| `BR-CLB-003` | An Administrator approves a pending club (and may rename it), or merges it into another club. A merge moves memberships (two memberships of the same person become one, and `confirmed` wins over `requested`), representatives and club blocks to the kept club. Entries and results that point to the merged club show the kept club | §3 Club, Q29 |
| `BR-CLB-004` | Renaming a club keeps its ID, so its whole history (memberships, entries, results) shows the new name | §3 Club |

### Memberships

| ID | Rule | Source |
|---|---|---|
| `BR-CLB-005` | A person may be a member of several clubs. A person has at most one membership per club that is not ended | §3 Person |
| `BR-CLB-006` | A membership has a person side (the person if 13 or older with an account; guardians; Administrators) and a club side (the club's active representatives aged 18 or over; Administrators). Whichever side starts it, only the other side confirms or rejects it. Only a `confirmed` membership puts the person in the club's `club` scope | §5 First Version, Q75 |
| `BR-CLB-007` | When nobody on the person side can act in Judokisa (the person has no account or is under 13, and has no effective guardian), a membership that the club side starts is confirmed at once | §5 First Version, Q75 |
| `BR-CLB-008` | A `requested` membership gives the club's representatives nothing. It still counts as the person's club where a club is shown or chosen (profile, registration), so an athlete can compete for the club before it is confirmed | §5 First Version, Q76 |
| `BR-CLB-009` | Membership requests do not expire. A person-side request in a club that has had no active representative aged 18 or over for 14 days goes to the Administrator review queue (`pending_membership`). A request in a pending club is decided together with that club's review item | Q76 |
| `BR-CLB-010` | A Club Representative aged 18 or over adds a member either by person ID from the previous competitors list, or by details (name, date of birth, gender, grade). Details are matched like a new Person (features/identity-accounts.md BR-ID-013). No match: a new Person is created (`created_via = club_representative`) with a confirmed membership. One match: a club-side request on that Person, which BR-CLB-007 may confirm at once. Several matches: a `duplicate_person` review item, and no Person is created. Until the membership is confirmed, the representative sees no details of a matched Person | §3 Person, §4.16, Q75 |
| `BR-CLB-011` | Either side may end a membership at any time. The person side's reason is `left`; the club side's is `removed_by_club`. Either side may also cancel a request it started itself. When a membership ends, the club's `club` scope over the person ends at once, including over entries the club's representatives made (BR-AUTH-021). The entries themselves and their club snapshot stay unchanged | §5 Delegation Rules, Q46 |
| `BR-CLB-012` | On the person side, the person needs `manage_helpers` for the person (a guardian, or the athlete if 13 or older). Nobody confirms a membership they requested themselves, so a representative who joins their own club as an athlete needs another representative or an Administrator | §2.6, BR-AUTH-012 |
| `BR-CLB-013` | The club member list shows each confirmed member's Basic fields (authorization.md §8: name, date of birth, gender, grade, licence status, memberships), never contact details. A member who has blocked the club's representatives appears by name only, marked as blocked | §2.6, §2.7, Q48 |
| `BR-CLB-014` | The previous competitors list shows persons who competed for the club (club snapshot on an entry) in a competition that ended this calendar year or in the two before. It leaves out anyone with a membership in the club that is not ended, and anyone who has blocked the club. It shows only public data: name, last competition and its date, last category | §2.7, §4.4, Q79 (working assumption) |

### Club Representatives

| ID | Rule | Source |
|---|---|---|
| `BR-CLB-015` | Any signed-in user aged 13 or over may request to represent an approved club. Without a date of birth nobody can: the request is refused until it is entered (BR-ID-023). Pending and merged clubs have no representatives. An account has at most one request or role per club that is not ended | §2.4, Q77, Q227 |
| `BR-CLB-016` | A request is approved or rejected by an active representative of the same club who is 18 or over, or by an Administrator, never by the person who made it. A request nobody decides expires after 30 days. When the club has no active representative aged 18 or over, Administrators are notified | §2.4, BR-AUTH-012, Q77 |
| `BR-CLB-017` | A representative may step down at any time, and an Administrator may remove one. Other representatives of the club cannot remove each other. The role has no end date and does not need a membership in the club. Approval and removal take effect on the next request | §2.4, Q78 |
| `BR-CLB-018` | The club's active representatives are not shown publicly. Their names are shown to the club's other representatives, to Administrators, and to the club's members and their families in "Who can act for me" (BR-ID-047). Nobody is shown a representative's contact details | §2.6, Q48 |
| `BR-CLB-020` | A Club Representative under 18 registers the club's members, sees and changes those entries, and sees the member list, the members' full records and the previous competitors. They don't add members, confirm, reject or end memberships on the club side, vouch for guardian requests (BR-ID-033), decide identity claims (BR-ID-015), or see or decide requests to represent the club. Age comes from the exact date of birth and is checked on every API request, in Finnish time, so the limits end on the 18th birthday. A missing date of birth counts as under 13, so the role gives nothing until it is entered (BR-AUTH-011, BR-ID-023). Their own rights on the person side, and as the athlete, don't change. Their guardians are told of the request and its approval (Q230, working assumption) | §2.4, Q227, hard rule 4 |

### Migration

| ID | Rule | Source |
|---|---|---|
| `BR-CLB-019` | Migrated data creates no memberships. The club history of migrated results stays in the entry snapshots, which feed the previous competitors list (BR-CLB-014), so each club confirms its members again | §5 First Version, Q79 (working assumption) |

## 7. Acceptance criteria

People and clubs come from [sample-data.md](../sample-data.md). "Today" is 22.11.2026.

### `AC-CLB-001` — Club list is public

Verifies: `BR-CLB-001`

```gherkin
Given a visitor who is not signed in
When they search the club list for "Tampere"
Then they see Tampereen Judo with its country
And no representative or member of the club
```

### `AC-CLB-002` — A typed club name creates a pending club

Verifies: `BR-CLB-002`

```gherkin
Given Sanna Lehtinen is adding a child
When she types "vantaan jukara " as the club
Then the existing club Vantaan Jukara is used
When she instead types "Jukara Vantaa"
Then a pending club "Jukara Vantaa" is created and used
And a pending_club review item is open for Administrators
```

### `AC-CLB-003` — Merging a pending club moves its memberships

Verifies: `BR-CLB-003`, `BR-CLB-004`, `BR-CLB-005`

```gherkin
Given Eetu Lehtinen has a requested membership in the pending club "Jukara Vantaa"
And a confirmed membership in Vantaan Jukara
When an Administrator merges "Jukara Vantaa" into Vantaan Jukara
Then Eetu has one membership in Vantaan Jukara, and it is confirmed
And GET /clubs/{id of "Jukara Vantaa"} returns Vantaan Jukara
```

### `AC-CLB-004` — The family confirms a club-started membership

Verifies: `BR-CLB-006`, `BR-CLB-010`

```gherkin
Given Eetu Lehtinen exists, with Sanna Lehtinen as his guardian
When Mikko Rantanen adds "Eetu Lehtinen, 14.3.2017" as a member of Tampereen Judo
Then the membership is requested, started by the club
And Mikko sees "We've asked his family to confirm", with no details of Eetu's record
And Mikko cannot confirm it himself
When Sanna confirms it
Then Eetu is in Tampereen Judo's club scope
```

### `AC-CLB-005` — Club confirms at once when nobody can answer for the athlete

Verifies: `BR-CLB-007`, `BR-CLB-010`

```gherkin
Given Onni Heikkinen exists as a migrated Person with no account and no guardian
When Mikko Rantanen adds him from Tampereen Judo's previous competitors
Then the membership is confirmed at once
And Onni appears in Tampereen Judo's member list
```

### `AC-CLB-006` — New member with no match

Verifies: `BR-CLB-010`

```gherkin
Given no Person matches "Venla Tuominen" born in 2016
When Mikko Rantanen adds her with her details as a member of Tampereen Judo
Then a new Person is created with created_via "club_representative"
And her membership in Tampereen Judo is confirmed
```

### `AC-CLB-007` — A requested membership gives the club no authority

Verifies: `BR-CLB-008`, `BR-CLB-006`

```gherkin
Given Topias Räsänen has a membership in Tampereen Judo that his guardian requested and that is not yet confirmed
When Mikko Rantanen tries to register him for Tampereen Talvijudo 2026
Then the request is denied
But Topias's profile shows Tampereen Judo as his club, marked "waiting for the club"
And a registration for Topias by his guardian can name Tampereen Judo as his club
When Mikko confirms the membership
Then Mikko can register Topias
```

### `AC-CLB-008` — Request in a club with no representative reaches Administrators

Verifies: `BR-CLB-009`

```gherkin
Given Turun Judoseura has had no active Club Representative since 1.11.2026
And Jari Mäkelä requested membership in Turun Judoseura on 8.11.2026
When the daily job runs on 22.11.2026
Then a pending_membership review item exists for that request
And the request is still requested
```

### `AC-CLB-009` — Ending a membership ends the club's access

Verifies: `BR-CLB-011`

```gherkin
Given Elias Salonen is a confirmed member of Tampereen Judo
And Mikko Rantanen registered him for Tampereen Talvijudo 2026
When Elias's guardian ends the membership
Then Mikko can no longer view or edit that entry
And the entry stays, with Tampereen Judo as its club
```

### `AC-CLB-010` — Who may act on the person side

Verifies: `BR-CLB-012`

```gherkin
Given Sanna Lehtinen has created a login for Eetu Lehtinen (age 9)
When Eetu tries to request a membership in Tampereen Judo
Then the request is denied
When Iida Lehtinen (age 14) requests a membership in Tampereen Judo for herself
Then the membership is requested, started by the person
```

### `AC-CLB-011` — A representative cannot confirm their own membership

Verifies: `BR-CLB-012`

```gherkin
Given Mikko Rantanen is the only Club Representative of Tampereen Judo
When he requests membership in Tampereen Judo for himself and tries to confirm it
Then the confirmation is denied with 403
And the request waits for an Administrator
```

### `AC-CLB-012` — Member list shows Basic fields only

Verifies: `BR-CLB-013`

```gherkin
Given Saga Berg is a confirmed member of Tampereen Judo whose guardian has blocked the club
When Mikko Rantanen opens Tampereen Judo's member list
Then he sees Niilo Hakala's name, date of birth, gender, grade and licence status
And no phone number, email or address for anyone
And Saga Berg's name only, marked as blocked
```

### `AC-CLB-013` — Previous competitors

Verifies: `BR-CLB-014`

```gherkin
Given Lauri Peltonen competed for Tampereen Judo in Savon Judo 2026 and has no membership in it
And Sofia Lindqvist is a confirmed member of Tampereen Judo
When Mikko Rantanen opens the previous competitors list
Then he sees Lauri Peltonen with Savon Judo 2026, 17.10.2026 and his category
And not Sofia Lindqvist
And no date of birth for anyone
```

### `AC-CLB-014` — Requesting the representative role

Verifies: `BR-CLB-015`, `BR-CLB-016`

```gherkin
Given Leena Virtanen is 45 and Espoon JK has no active Club Representative
When she requests to represent Espoon JK
Then the request is requested and Administrators are notified
And Leena cannot approve it herself
When an Administrator approves it
Then Leena can open Espoon JK's member list
```

### `AC-CLB-015` — Children under 13 and pending clubs

Verifies: `BR-CLB-015`

```gherkin
Given Eetu Lehtinen is 9 and has accepted his guardian's invitation to his own login
When he requests to represent Seinäjoen JS
Then the request is denied with 422 "representative_too_young"
When Sami Vuorinen, who has no date of birth, requests to represent Seinäjoen JS
Then the request is denied with 409 "date_of_birth_required"
When Leena Virtanen requests to represent the pending club "Jukara Vantaa"
Then the request is denied with 422 "club_not_approved"
```

### `AC-CLB-016` — Representatives cannot remove each other

Verifies: `BR-CLB-017`

```gherkin
Given Leena Virtanen and Petri Honkanen are both active representatives of Espoon JK
And Petri is not a member of Espoon JK
When Leena tries to remove Petri
Then the request is denied with 403
When Petri steps down
Then he has no club scope over Espoon JK at his next request
```

### `AC-CLB-017` — Representatives are not public

Verifies: `BR-CLB-018`

```gherkin
Given Mikko Rantanen is an active representative of Tampereen Judo
When a visitor who is not signed in reads Tampereen Judo
Then Mikko is not mentioned
When Onni Heikkinen's guardian opens "Who can act for Onni"
Then they see Mikko Rantanen by name, with no phone number or email
```

### `AC-CLB-018` — Migration creates no memberships

Verifies: `BR-CLB-019`

```gherkin
Given migrated results show Lauri Peltonen competing for Tampereen Judo in 2025
When migration finishes
Then Lauri has no membership in Tampereen Judo
And he appears in Tampereen Judo's previous competitors list
```

### `AC-CLB-019` — Changing clubs

Verifies: `BR-CLB-005`, `BR-CLB-008`, `BR-CLB-011`

```gherkin
Given Iida Lehtinen (age 14) is a confirmed member of Vantaan Jukara
And she has an entry in Lahden Marraskuun Judo 2026 with Vantaan Jukara as its club
When she asks to join Tampereen Judo
Then "My clubs" shows Vantaan Jukara as a member and Tampereen Judo as waiting for the club
And a new registration for her can name either club
When she ends her membership in Vantaan Jukara
Then a new registration for her can name Tampereen Judo but not Vantaan Jukara
And her entry in Lahden Marraskuun Judo 2026 still has Vantaan Jukara as its club
```

### `AC-CLB-020` — Cancelling a request and asking again

Verifies: `BR-CLB-005`, `BR-CLB-011`, `BR-CLB-012`

```gherkin
Given Sanna Lehtinen has asked for Eetu Lehtinen to join Tampereen Judo
When she asks for the same club again
Then Eetu still has one membership in Tampereen Judo that is not ended
When she cancels the request
Then Tampereen Judo is no longer among Eetu's clubs
When she asks to join Tampereen Judo for him again
Then the membership is requested, started by the person
```

### `AC-CLB-021` — A representative aged 13–17

Verifies: `BR-CLB-015`, `BR-CLB-016`, `BR-CLB-020`

```gherkin
Given Aino Koskinen is 15 and asks to represent Seinäjoen JS
When an Administrator approves her request
Then she sees the club's member list and can register its members
When she tries to add a member, confirm a membership, vouch for a guardian request, decide an identity claim or approve a representative
Then each request is denied with 403
When she turns 18
Then she can do all of these from 00:00 Finnish time, without a new approval
```

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-CLB-001` | A membership was requested | The other side: the club's active representatives, or the person (if 13+ with an account) and their guardians |
| `NTF-CLB-002` | A membership was confirmed or rejected | The side that started it |
| `NTF-CLB-003` | A membership was ended by the other side | The person (if they have an account) and their guardians, or the club's active representatives |
| `NTF-CLB-004` | Someone requested to be a representative | The club's active representatives, or Administrators when there are none |
| `NTF-CLB-005` | A representative request was approved, rejected or expired | The requester |
| `NTF-CLB-006` | A representative stepped down or was removed | The representative and the club's other active representatives |

## 9. Audit, privacy and logging

**Audit entries** (§2.8): membership requested, confirmed, rejected, ended (with side and reason); representative requested, approved, rejected, expired, stepped down, removed; club created, renamed, approved, merged. Each entry names the account that acted and, for an Administrator action, that it was an Administrator.

**Personal data:** the details a representative types into "Add member" (a Person record), memberships, and representative rows. No contact details are collected here.

**Never logged:** names or dates of birth typed into "Add member", or typed club names alongside a person. Logs carry only person, club, membership and representative IDs.

## 10. Edge cases

- **Turning 13:** from that day the athlete with an account is on the person side, so a club-started request now waits for them or a guardian. Requests made before then stay valid.
- **The guardian link becomes active after a club-started membership was confirmed at once:** the membership stays confirmed. The guardian sees it in "My clubs" and can end it.
- **The same person is added by two representatives of the same club at once:** there is one non-ended membership per (person, club), so the second request returns the first. The same holds when the person side asks twice.
- **The athlete blocks the club while a request is pending:** the request stays, but confirming it gives no scope while the block lasts (BR-ID-046).
- **The person is merged:** memberships move to the kept person. Two memberships in the same club combine as in BR-CLB-003.
- **The person is erased (GDPR):** memberships end with `end_reason = erased`.
- **A representative's account is deactivated or blacklisted:** the role stays but cannot be used. An Administrator removes it.
- **The last representative steps down:** pending requests in the club start their 14-day wait towards the Administrator queue (BR-CLB-009).
- **A pending club is rejected as nonsense:** an Administrator merges it into the club the person meant. Approval and merge are the only outcomes, so no membership is left pointing nowhere.
- **A foreign club:** typed in like any other (BR-CLB-002) with its country. It can be approved, but representatives of foreign clubs are unlikely in the first version.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q29 — How new clubs are added (open) | Typed names are usable at once as pending clubs; an Administrator approves or merges them | BR-CLB-002, BR-CLB-003 |
| Q75 — Who confirms a membership (answered) | Both sides: the side that did not start it confirms; the club alone when nobody can answer for the athlete | BR-CLB-006, BR-CLB-007, BR-CLB-010 |
| Q76 — What a requested membership does, and who decides when the club has no representative (answered) | Shown as the club and usable in registration, no authority; Administrator queue after 14 days | BR-CLB-008, BR-CLB-009 |
| Q77 — Who may become a Club Representative (answered) | Approved by a representative of the club or by an Administrator; 30-day expiry. The age limit is changed by Q227 | BR-CLB-015, BR-CLB-016 |
| Q227 — Representatives aged 13–17 (answered) | Allowed, without the decisions that give access to people's data | BR-CLB-015, BR-CLB-016, BR-CLB-020 |
| Q230 — Are their guardians told? (open) | Told of the request and the approval; they don't approve it | BR-CLB-020 |
| Q78 — Ending the representative role (answered) | Step down or Administrator removal; no end date; no membership needed | BR-CLB-017 |
| Q79 — Club memberships from migrated data (open, Later) | None are created; previous competitors from the last three calendar years | BR-CLB-014, BR-CLB-019 |
| Q146 — Whether clubs come from SuomiSport (open) | None is built; the clubs slices are parked | BR-CLB-005 to BR-CLB-014 |
| Q147 — What Judokisa still decides if they do (open) | Read-only when from SuomiSport; these rules for everyone else | BR-CLB-006, BR-CLB-008, BR-CLB-011 |
