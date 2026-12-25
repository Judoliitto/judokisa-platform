# Registration

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `REG` |
| **Requirements** | [§4.3](../requirements/4.03-competitor-registration.md), [§2.1](../requirements/2-roles-and-permissions.md#21-signed-in-user-baseline), [§2.6](../requirements/2-roles-and-permissions.md#26-acting-on-behalf-of-others-delegations), [§3 Competitor](../requirements/3-core-entities.md#competitor-registration), [§5 Category Definition Rules](../requirements/5-business-rules.md#category-definition-rules) |
| **UX flows** | F4, F5 (shared form rules) |
| **Depends on** | [domain-model.md](../domain-model.md) §5 and §11, [authorization.md](../authorization.md) §5–§8, [features/competitions.md](competitions.md), [features/clubs.md](clubs.md), [features/delegations.md](delegations.md) |
| **Last updated** | 23.12.2026 |

Registration is split into three specs: this one (entries and the rules every entry follows), [registration-organizers.md](registration-organizers.md) (what competition staff do with entries, exports) and [registration-bulk-kata-team.md](registration-bulk-kata-team.md) (bulk registration, kata pairs, teams). Business rule numbers: 001–099 here, 101–199 organizers, 201–299 bulk, kata and team.

## 1. Goal

Let athletes, guardians, coaches and Club Representatives enter competitors into a competition in the right category, quickly and without mistakes they can't see. Problems (age, gender, licence) are warned about and flagged, never blocking, so the organizers decide. Everyone involved sees the same entry and gets the same confirmations.

## 2. Scope

**In scope**
- Who may register whom, and when (the registration window)
- The registration form: choosing persons, the category proposal, eligibility warnings, contact details, extra fields
- Capacity and the waiting list, automatic promotion
- Changing and withdrawing entries; locked entries
- My registrations; the public competitor list
- Confirmations

**Out of scope**
- Staff tools (full list, flags, licence check, Analyze, closing and reopening, manual promotion, removal, late entries, exports): [registration-organizers.md](registration-organizers.md)
- Bulk registration, kata pairs, teams: [registration-bulk-kata-team.md](registration-bulk-kata-team.md)
- Categories, capacities and the window settings themselves: [competitions.md](competitions.md)
- Adding a child or a club member as a Person: [delegations.md](delegations.md), [clubs.md](clubs.md)
- Email texts: `features/notifications.md`. Notifying followers of a registration: `features/competitor-record.md`
- StarttiCup eligibility (on hold)

## 3. Data

Entities are defined in domain-model.md §5. Specific to registration:

| Entity | Field / derived value | Notes |
|---|---|---|
| Entry | `status` gains `pending_confirmation` *(changed)* | Kata pair waiting for the partner's side (BR-REG-212) |
| Entry | `waitlisted_at` *(new)* timestamp | Queue order (BR-REG-015). Set when the entry becomes waitlisted |
| Entry | `withdrawn_by_account_id` *(new)*; `withdraw_reason` *(new)* enum(withdrawn, partner_declined, not_confirmed, erased) | Set with `withdrawn_at` |
| Entry | `club_id` *(new)* | The club the entry competes for (BR-REG-005); copied to each participant's `club_id_snapshot` |
| EntryParticipant | `age_eligible`, `gender_eligible` *(changed: derived)* | Computed when read (domain-model.md §11), not stored, so a corrected date of birth or category is reflected at once |
| Competition, Category | `registered_count` *(new, cached)* int | Updated in the same transaction as the entry, so two submits for the last place conflict and one is retried (BR-REG-014) |
| Derived: **registrant side** of an entry | Accounts with `registration.edit` on it: the participants (if they have accounts), those who act for a participant with `register`, the registrant while BR-AUTH-021 holds, the club's representatives (`club` scope) | Who may change it and who gets confirmations |
| Derived: **queue position** | Rank of a waitlisted entry among the competition's waitlisted entries by `waitlisted_at` | BR-REG-016 |

Retention: entries are kept as competition history. Contact email and phone are cleared 3 months after the competition ends (privacy-and-data.md BR-PRV-001); extra field values are cleared with them, as they may hold personal data (*added by this spec*).

## 4. API

Paths are under `/api/v1`. `POST` creates take an `Idempotency-Key`; state changes take an `If-Match`. Fields and problem codes are in [openapi.yaml](../api/openapi.yaml). In particular:

- `createEntries` takes at most 100 items and answers 200 with one result per item; "the request is denied with …" in an acceptance criterion about one entry is that item's problem. A closed window or a draft competition fails the whole request.
- `getRegistrationOptions` also answers while registration is not open, because changing an entry needs the same choices until `changes_allowed_until`.
- `listPublicCompetitors` is one document, not paginated: the Competitors tab shows every category at once.

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `listPublicCompetitors` | `GET /competitions/{competitionKey}/competitors` | `competition.view_public` | Public read | Registered entries by category and weight class, with counts (BR-REG-024). `x-cache: public-slow` |
| `getRegistrationOptions` | `GET /competitions/{competitionId}/registration-options` | `registration.create` | No | Persons the caller may register here, each with categories in eligibility order, the proposal and warnings. Query: `personId`, or `clubId` for a club's members (bulk) |
| `createEntries` | `POST /competitions/{competitionId}/entries` | `registration.create` | No | A batch: one or more entries, each authorized separately, one result per item (api/conventions.md §8) |
| `getEntry` | `GET /entries/{entryId}` | `registration.view` | No | Fields per authorization.md §8 |
| `listMyEntries` | `GET /me/entries` | `registration.view` | No | My registrations (BR-REG-022). Query: `when` (upcoming, past) |
| `updateEntry` | `PATCH /entries/{entryId}` | `registration.edit` | No | Category, weight class, contact details, extra values; team name and members |
| `withdrawEntry` | `POST /entries/{entryId}/withdraw` | `registration.edit` | No | BR-REG-019 |

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Registration tab | Not open yet / closed / cancelled | "Registration opens 1.1.2027 at 00:00." / "Registration closed. Contact the organizer." / the cancelled banner | F4 |
| Registration tab | Not signed in | Short explanation and "Sign in to register" | F4 |
| Registration form | Choose persons | Checkboxes: myself, my children and others I act for, with "already registered" marks; "Add a child" link | F4 |
| Registration form | Only myself to register | No "Choose persons" step: the form starts from my categories and has two steps, without "Back" on the first | F4 |
| Registration form | Only myself, nothing left to enter | "You are already registered in every category you can register in." Link to My registrations | F4 |
| Registration form | Per person | Category list, eligible first, proposal pre-selected; weight class; extra fields; contact email and phone pre-filled | F4 |
| Registration form | Ineligible category chosen | Warning under the choice: the category's age limits, never "too young" or "too old" (Q126): "U21 men: minimum age 18 in 2026. You can still register; the organizer will see a warning." | F4, F5 |
| Registration form | Missing date of birth | "Add Eetu's date of birth first" with a field, or for a coach: "Date of birth missing; categories can't be checked" | F4 |
| Registration form | Category full | "This category is full. Eetu will be placed on the waiting list." | F4 |
| Review | Normal | One row per entry with category, weight class, contact, warnings; "Confirm" | F4 |
| Confirmation | Normal / waitlisted | "2 registrations confirmed." / "Iida is 3rd on the waiting list." Link to My registrations | F4 |
| Confirmation | Partly failed | Successful rows confirmed; failed rows with the reason and "try again" | F4, F5 |
| My registrations | Normal | Upcoming and past entries: competition, person, category, status, queue position, "changes allowed until 5.12.2026", "change" and "withdraw" | F4 |
| My registrations | After the changes deadline | Read-only: "Changes are closed. Contact the organizer." | F4 |
| My registrations | Empty | "No registrations yet. Find a competition." | F4 |
| Withdraw | Confirm | "Withdraw Eetu from Tampereen Talvijudo 2026? You can register again while registration is open." | F4 |
| Competitors tab | Normal | One table of all competitors. Columns: name, country (international competitions only; otherwise a code other than FIN follows the name), club, grade, year of birth, and category with weight class in one column. Filters, each a drop-down list: category, weight class, club; and a search by name; the number of matches is shown. Every column sorts from its heading; on a phone from a "Sort" choice. Mockup: design/competitor-list-mockup.html. Registered and waitlisted count per category, no waitlisted names. On a phone each competitor has two lines that use the full width: name and category with weight class (`text-athlete`), then club and grade with year of birth (`text-body`). Long names wrap and are never cut off; with enlarged text the parts stack. The search and one button that opens the filters and sorting are on one row (Markus, 23.12.2026; slice 4b) | F2 |
| Competitors tab | No matches | "No competitors match the filters." with "Clear filters" | F2 |
| Competitors tab | Empty | "No competitors yet." | F2 |
| Any | Permission denied / error | "You can't register this person." / "Couldn't save. Try again." | — |

## 6. Business rules

### Who and when

| ID | Rule | Source |
|---|---|---|
| `BR-REG-001` | A signed-in user may register themselves (any age), persons they act for through an effective delegation with `register`, and, as a Club Representative, confirmed members of their club who haven't blocked it. Administrators and the competition's Competition Managers may register anyone | §2.1, §2.6, §2.7, authorization.md §6 |
| `BR-REG-002` | Entries can be created only in a published competition, and by the registrant side only while `registration_open(now)` holds. Staff late entries: registration-organizers.md BR-REG-105 | §4.3 |
| `BR-REG-003` | An entry needs a Person with first name, last name, gender and nationality, a category of the competition, a weight class for individual categories, and a contact email. Club and grade are copied from the time of registration (snapshots) | §3 Competitor, §4.3 |
| `BR-REG-004` | A competitor not yet in Judokisa is added through an existing flow: a guardian adds a child, a Club Representative adds a member, or competition staff add a person for their competition (registration-organizers.md BR-REG-106). Other registrants cannot create Persons | §4.3, Q89 |
| `BR-REG-005` | The entry's club is one of the participant's memberships that is not ended (a requested one is fine, BR-CLB-008), or none. A Club Representative's entry is always for their own club | §3 Competitor, §2.4 |
| `BR-REG-006` | A person without a date of birth (migrated) can be entered. Someone who may edit their identity is asked for it first, and is offered no categories until it is saved (Q127); otherwise the entry is flagged "date of birth missing" and its age eligibility is unknown | §3 Person, §5 Age Rules |

### Categories

| ID | Rule | Source |
|---|---|---|
| `BR-REG-007` | Eligibility is evaluated as in domain-model.md §11 (birth year for age, gender per Q43). It never blocks. An entry with an eligibility issue is saved only when the request says the registrant accepted the warning (`acceptWarnings`); otherwise 422 `eligibility_warning` with the reasons, so no client can skip the warning | §4.3, §5 Category Definition Rules |
| `BR-REG-008` | The category list shows eligible categories first, in category order, then the others. The proposal is the person's saved default category if it is eligible; otherwise the eligible category with the lowest maximum age (no limit counts as highest), then the first in order; otherwise no proposal | §4.3 |
| `BR-REG-009` | The weight class is pre-filled with the person's saved default when the category has that label. Nothing checks weight; the weigh-in does | §4.3 |
| `BR-REG-010` | A person has at most one entry that is not withdrawn or removed per category, with one weight class. They may enter several categories of a competition, and both individually and in a kata pair or team | §4.3, Q28 (working assumption), Q44 |

### Contact details and extra fields

| ID | Rule | Source |
|---|---|---|
| `BR-REG-011` | The contact email is required, the phone optional. For an adult registering themselves both are pre-filled from their own profile. For a minor they are pre-filled in this order: the minor's own (their account's email, or the email on their Person), then an effective guardian's; if neither exists the registrant types a parent's email. With several guardians, the registrant's own when they are one of them, otherwise the one whose link became effective first (Q119). A registrant who may not see the minor's or guardian's details (authorization.md §8: a Club Representative, competition staff) gets their own details pre-filled instead, whether or not the hidden ones exist (Q121). The registrant may change the pre-filled details, e.g. a Club Representative to their own. For an adult registered by someone else, the registrant's details are pre-filled. Notifications to a minor's guardians are not affected (BR-REG-025) | §3 Competitor, Q45, Q88 |
| `BR-REG-012` | Required extra fields must be filled when the entry is created by the registrant side; values are checked against the field type and options. An unticked checkbox is an answer ("no"), so a required one need not be ticked (Q118) | §3 Competition |

### Capacity and waiting list

| ID | Rule | Source |
|---|---|---|
| `BR-REG-013` | A new entry is `registered` when both the competition and its category have a free place (registered entries below `max_entries`; no limit = always), otherwise `waitlisted`. A kata pair or team counts as one entry. Waitlisted, withdrawn, removed and pending entries take no place. A new entry takes a free place also while others wait (Q128) | §4.3, Q24 (working assumption) |
| `BR-REG-014` | Capacity is checked in the same transaction that writes the entry and the cached counts, so the last place goes to exactly one entry and the other is waitlisted | §4.3, ADR-0003 |
| `BR-REG-015` | The competition has one waiting list ordered by `waitlisted_at`. When a place frees up (withdrawal, removal, capacity raised, category change), and the competition uses automatic promotion, the earliest waitlisted entry whose category has a free place is registered and NTF-REG-003 is sent. Automatic promotion runs until `changes_allowed_until`; after that, and in manual mode, the manager promotes (BR-REG-104). When a settings change makes promotion automatic (manual mode switched to automatic, or the deadline moved later after it had passed), places already free are filled from the list at once in the same way | §4.3, Q86, Q131 |
| `BR-REG-016` | A waitlisted entry shows its queue position to the registrant side and to staff; the public list shows only the number waitlisted per category | §4.3 |

### Changing and withdrawing

| ID | Rule | Source |
|---|---|---|
| `BR-REG-017` | The registrant side may change category, weight class and extra values until `changes_allowed_until`, and contact details until the competition ends. After that only staff and Administrators (registration-organizers.md BR-REG-103). Access follows BR-AUTH-021 (Q46) | §4.3, Q46 |
| `BR-REG-018` | Changing to a category without a free place needs `acceptWaitlist`; otherwise 409 `category_full`. The entry then becomes waitlisted at the end of the list, and its old place may promote someone (BR-REG-015). Changing the weight class doesn't affect capacity | §4.3 |
| `BR-REG-019` | The registrant side may withdraw a registered entry until `changes_allowed_until`, and a waitlisted entry until the competition starts. Withdrawn is final; a new entry may be made while registration is open. A withdrawal after `registration_closes_at` sends NTF-REG-004 to the managers | §4.3, Q86 |
| `BR-REG-020` | When the competition is completed or cancelled, entries no longer change status; only staff and Administrators may correct an entry's details | §4.1, competitions.md BR-CMP-021, BR-CMP-023 |

### Seeing entries

| ID | Rule | Source |
|---|---|---|
| `BR-REG-021` | An entry is visible to its registrant side, to the competition's staff and to Administrators; fields follow authorization.md §8 (entry contacts only to the registrant, those with `view_contact` for a participant, and `registration.view_all`) | §2.7, Q48 |
| `BR-REG-022` | My registrations lists every entry the caller may see as registrant side, upcoming first by competition date, with status, queue position, deadlines and what the caller may still do | §4.3 |
| `BR-REG-023` | A person's guardians and the person (with an account) see entries made for them by anyone, including a Club Representative; the registrant name is shown | §2.6, §2.8 |
| `BR-REG-024` | The public competitor list is one table of the registered entries, with the registered and waitlisted count of every category. It can be filtered by category, weight class and club, searched by name and sorted by any column in both directions; the default order is category, weight class, last name. The number of matches is shown. Category and weight class are shown together in one column, which sorts by category and then by weight, but each has its own filter. Each entry has its category, weight class, name, club snapshot, nationality, grade snapshot and year of birth (Q130, working assumption: for everyone, minors included; never the full date); kata pairs both names; teams the team name, club and member names. The nationality is a three-letter country code: shown for everyone in an international competition (level KV), otherwise only when it is not FIN (Q125). A missing grade or year of birth is left empty. A cancelled competition has no public list: the page and the API answer 404 (Q124). A hidden public page doesn't hide the name here (privacy-and-data.md §11) | §4.3, §8, Q14 |

### Confirmations

| ID | Rule | Source |
|---|---|---|
| `BR-REG-025` | Creating, changing or withdrawing entries sends NTF-REG-001 after the batch: one message per recipient summarising every entry of the batch that concerns them. Recipients: the registrant; for each participant, the person if they have an account, and for a minor their guardians; and the entry's contact address as stored, whoever it belongs to (decision Q120). An address that belongs to one of these accounts gives no second message (notifications.md BR-NTF-003). A Club Representative gets one summary of all entries in the batch | §4.3 |

## 7. Acceptance criteria

People, clubs and competitions from [sample-data.md](../sample-data.md). "Today" is 22.11.2026; Tampereen Talvijudo 2026 is open until 1.12.2026 23:59 with changes allowed until 5.12.2026.

### `AC-REG-001` — Who can be registered

Verifies: `BR-REG-001`

```gherkin
When Sanna Lehtinen opens registration for Tampereen Talvijudo 2026
Then she can choose herself, Eetu and Iida
When she tries to register Aino Koskinen
Then the request is denied with 404
When Mikko Rantanen opens registration for his club
Then he can choose Tampereen Judo's confirmed members, not Topias Räsänen (pending) or Saga Berg (blocked)
```

### `AC-REG-002` — The registration window

Verifies: `BR-REG-002`

```gherkin
When Iida tries to register for Judon SM-kilpailut 2027 (opens 1.2.2027)
Then the request is denied with 409 "registration_not_open"
When Sanna tries to register Eetu for Espoon Kevätjudo 2027 (draft)
Then the request is denied with 404
```

### `AC-REG-003` — Sanna registers both children

Verifies: `BR-REG-003`, `BR-REG-008`, `BR-REG-009`, `BR-REG-011`

```gherkin
When Sanna registers Eetu and Iida for Tampereen Talvijudo 2026 with the proposals
Then Eetu is in P11 -30 and Iida in T15 -44
And Eetu's entry has Sanna's email and phone as contact
And Iida's entry has Iida's own email as contact
And the club snapshot is Vantaan Jukara for both
```

### `AC-REG-004` — Only the listed flows create Persons

Verifies: `BR-REG-004`

```gherkin
When Sanna submits an entry with a new person "Max Holmberg" instead of a person ID
Then the request is denied with 422 "person_required"
```

### `AC-REG-005` — Club on the entry

Verifies: `BR-REG-005`

```gherkin
Given Topias Räsänen's membership in Tampereen Judo is requested
When his guardian Juha Räsänen registers him with club Tampereen Judo
Then the entry's club is Tampereen Judo
When Juha names Turun Judoseura, where Topias has no membership
Then the request is denied with 422 "club_not_a_membership"
```

### `AC-REG-006` — Missing date of birth

Verifies: `BR-REG-006`

```gherkin
Given Onni Heikkinen is migrated without a date of birth and is a confirmed member of Tampereen Judo
When Mikko registers him in P11 -34
Then the entry is registered and flagged "date of birth missing"
And its age eligibility is unknown
```

### `AC-REG-007` — Ineligible category needs an accepted warning

Verifies: `BR-REG-007`

```gherkin
When Mikko registers Kasper Ojala (born 2009) in M21 without acceptWarnings
Then the request is denied with 422 "eligibility_warning" saying the minimum age is 18
When he resends it with acceptWarnings
Then the entry is registered and flagged as not age eligible
```

### `AC-REG-008` — Proposal order

Verifies: `BR-REG-008`

```gherkin
Given Veeti Laine (born 2015) has no saved default
When Mikko opens his registration options
Then P11 is proposed and pre-selected
And P13 is listed as eligible too, before P11 in the competition's category order
Given Sofia Lindqvist (born 2011) saved T18 as her default
Then T18 is proposed
```

### `AC-REG-009` — One entry per category

Verifies: `BR-REG-010`

```gherkin
Given Sofia Lindqvist is registered in T15 -48
When Mikko registers her again in T15 -52
Then the item fails with 409 "already_entered"
When he registers her in T18 -48
Then she has two entries
```

### `AC-REG-010` — Contact order for minors

Verifies: `BR-REG-011`

```gherkin
Given Aino Koskinen (15) has her own login and no effective guardian yet
When she registers herself
Then the contact email is pre-filled with her own email
Given Onni Heikkinen has no account, no email and no guardian
When Mikko Rantanen registers him
Then the contact email is pre-filled with Mikko's own email, and he can type a parent's instead
And the same is pre-filled for a member whose email or guardian he may not see
And the request without a contact email is denied with 422
```

### `AC-REG-011` — Required extra fields

Verifies: `BR-REG-012`

```gherkin
Given Tampereen Talvijudo 2026 has a required select field "Training camp" with options yes and no
When Sanna registers Eetu with "maybe"
Then the item fails with 422 naming the field
```

### `AC-REG-012` — The last place

Verifies: `BR-REG-013`, `BR-REG-014`

```gherkin
Given Tampereen Talvijudo 2026 has 249 of 250 places taken
When Sanna and Mikko each submit one entry at the same moment
Then one entry is registered and the other is waitlisted
And the competition has 250 registered entries
```

### `AC-REG-013` — Automatic promotion

Verifies: `BR-REG-015`, `BR-REG-016`

```gherkin
Given Pohjoisen Judokisat 2027 is full with 6 on the waiting list, and Iida is 3rd
When a registered competitor withdraws
Then the first waitlisted entry is registered
And Iida is 2nd
And the public list shows 5 waitlisted, without names
```

### `AC-REG-014` — Changing after the deadlines

Verifies: `BR-REG-017`

```gherkin
Given today is 6.12.2026
When Sanna changes Eetu's weight class in Tampereen Talvijudo 2026
Then the request is denied with 409 "changes_closed"
When she changes the contact phone
Then the change is saved
```

### `AC-REG-015` — Moving into a full category

Verifies: `BR-REG-018`

```gherkin
Given T18 of Tampereen Talvijudo 2026 is full and T15 is not
When Mikko moves Sofia Lindqvist's entry from T15 to T18
Then the request is denied with 409 "category_full"
When he resends it with acceptWaitlist
Then the entry is waitlisted at the end of the list
```

### `AC-REG-016` — Withdrawing

Verifies: `BR-REG-019`

```gherkin
Given today is 3.12.2026
When Sanna withdraws Eetu from Tampereen Talvijudo 2026
Then the entry is withdrawn
And Eetu can't be registered again, because registration is closed
```

### `AC-REG-017` — Completed competitions

Verifies: `BR-REG-020`

```gherkin
Given Savon Judo 2026 is completed and Aino Koskinen registered herself for it
When Aino withdraws her entry
Then the request is denied with 409 "competition_ended"
```

### `AC-REG-018` — Who sees an entry

Verifies: `BR-REG-021`, `BR-REG-023`

```gherkin
Given Mikko registered Elias Salonen for Tampereen Talvijudo 2026
When Elias's guardian Katja Salonen opens My registrations
Then the entry is listed with "registered by Mikko Rantanen" and its contact details
When Jari Mäkelä opens the entry by its ID
Then the answer is 404
```

### `AC-REG-019` — My registrations

Verifies: `BR-REG-022`

```gherkin
When Sanna opens My registrations
Then she sees Eetu and Iida in Tampereen Talvijudo 2026 with "changes allowed until 5.12.2026"
And Iida on the waiting list of Pohjoisen Judokisat 2027 in 3rd place
```

### `AC-REG-020` — Public competitor list

Verifies: `BR-REG-024`

```gherkin
When a visitor opens the Competitors tab of Pohjoisen Judokisat 2027
Then they see the registered count of every category, 180 in total
And the sample competitors by category and weight class, with names and clubs
And the T15 count of waitlisted entries, without names
And their grades and years of birth
And no full date of birth or contact details
```

### `AC-REG-024` — Filtering and sorting the public competitor list

Verifies: `BR-REG-024`

```gherkin
Given a visitor is on the Competitors tab of Tampereen Talvijudo 2026
When they filter by category T15 and club Tampereen Judo
Then the table shows only the competitors of that club in T15, Sofia Lindqvist among them, and how many there are
When they clear the filters and search for "lindqvist"
Then Sofia Lindqvist is shown with her club, year of birth, category and weight class
When they clear the search and sort by club, and then by club again
Then the competitors are in the order of their clubs' names, first ascending and then descending
```

### `AC-REG-021` — Confirmations reach the right people

Verifies: `BR-REG-025`

Split from `AC-REG-003` (Markus, 22.12.2026): delivery needs the email outbox (#212).

```gherkin
When Sanna registers Eetu and Iida for Tampereen Talvijudo 2026 in one batch
Then Sanna gets one NTF-REG-001 covering both entries
And Iida gets NTF-REG-001 of her own entry
```

### `AC-REG-022` — Promotion is notified

Verifies: `BR-REG-015`

Split from `AC-REG-013` (Markus, 22.12.2026): delivery needs the email outbox (#212).

```gherkin
Given Pohjoisen Judokisat 2027 is full with 6 on the waiting list
When a registered competitor withdraws and the first waitlisted entry is promoted
Then the registrant side of the promoted entry receives NTF-REG-003
```

### `AC-REG-023` — Late withdrawal is notified

Verifies: `BR-REG-019`

Split from `AC-REG-016` (Markus, 22.12.2026): delivery needs the email outbox (#212).

```gherkin
Given today is 3.12.2026 and registration for Tampereen Talvijudo 2026 is closed
When Sanna withdraws Eetu
Then the competition's managers receive NTF-REG-004
```

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-REG-001` | Entries created, changed or withdrawn (one summary per batch) | BR-REG-025 |
| `NTF-REG-002` | An entry was waitlisted | Same as NTF-REG-001 (it is part of that summary) |
| `NTF-REG-003` | A waitlisted entry was promoted | The registrant side: registrant, participant with an account, a minor's guardians; and the entry's contact address (decision Q120) |
| `NTF-REG-004` | An entry was withdrawn after `registration_closes_at` | The competition's Competition Managers |

## 9. Audit, privacy and logging

**Audit entries** (§2.8): entry created, changed (before and after), withdrawn, promoted — each with the acting account, on whose behalf and through which relationship (`registered_via`), and whether eligibility warnings were accepted.

**Personal data:** entries, contact email and phone, extra values. Contacts and extra values are cleared 3 months after the competition (section 3).

**Never logged:** contact details, extra values, names of persons registered. Logs carry entry, person, competition and category IDs only.

## 10. Edge cases

- **Turning 18 between registration and the competition:** contacts stay as entered; guardians lose access on the birthday (hard rule 4) and get no more confirmations as guardians. The contact address given at registration still gets them.
- **Delegation revoked or club blocked after registering:** the entry stays; the former registrant loses access (BR-AUTH-021).
- **Category ages changed by the organizer:** eligibility is derived, so flags change at once (competitions.md BR-CMP-017).
- **Double click on submit:** the `Idempotency-Key` returns the first result.
- **Merged person with entries in the same category:** both stay; the duplicate is flagged to the organizers (identity-accounts.md).
- **Erased person:** upcoming entries are withdrawn with reason `erased` and their contacts cleared (privacy-and-data.md §5.2).
- **Deadline at 23:59:** a submit arriving at 23:59:59.5 Finnish time is in time; server time decides (api/conventions.md §13).
- **Waitlisted in a category, registered in another:** independent entries; promotion is per entry.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q24 — Kata and team follow the individual rules (open) | Same statuses and rules; a pair or team is one entry | BR-REG-013 |
| Q28 — Individual and team or kata in one competition (open) | Allowed | BR-REG-010 |
| Q117 — Which relationship is recorded when several apply (answered) | The most personal one; the server decides | BR-REG-001, BR-REG-005 |
| Q118 — Must a required checkbox be ticked (answered) | No: an unticked one is an answer too | BR-REG-012 |
| Q119 — Which guardian's contact when there are several (answered) | The registrant's if a guardian, otherwise the earliest effective link | BR-REG-011 |
| Q121 — Pre-filled contact details the registrant may not see (answered) | The registrant's own are pre-filled, whether or not the hidden ones exist | BR-REG-011 |
| Q122 — Competition Managers listing a club (answered) | One person at a time, not a club's whole list | BR-REG-001 |
| Q123 — Order of the eligible categories, BR-REG-008 against AC-REG-008 (answered) | The competition's category order; the proposal is not moved first | BR-REG-008 |
| Q126 — What an age warning says, when the API gives only the limits (answered) | The category's age limits and the year, not whether the person is over or under them | BR-REG-007 |
| Q127 — Registering without a missing date of birth the caller could add (answered) | The form asks for the date first | BR-REG-006 |
| Q128 — A new entry while others are waiting (answered) | It takes a free place; in manual mode the manager is responsible for promoting | BR-REG-013, BR-REG-015 |
| Q129 — No `changes_allowed_until` (answered) | Until registration closes | BR-REG-015, BR-REG-017 |
| Q130 — Year of birth and grade on the public list (open, privacy check) | Shown for everyone, minors included; never the full date | BR-REG-024 |
| Q45 — Contact phone required? (answered) | Email required, phone optional | BR-REG-011 |
| Q86 — Waiting list order, promotion window, leaving the list (answered) | One list per competition; automatic promotion until changes close; waitlisted may withdraw until the competition starts | BR-REG-015, BR-REG-019 |
| Q88 — Contact email for a minor (answered) | The minor's own email, then a guardian's, then a typed parent's | BR-REG-011 |
| Q89 — Who may add a competitor not yet in Judokisa (answered) | Guardians, Club Representatives and competition staff, through their own flows | BR-REG-004 |
