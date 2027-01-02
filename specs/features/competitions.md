# Competitions

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `CMP` |
| **Requirements** | [§4.1](../requirements/4.01-competition-lifecycle.md), [§3 Competition](../requirements/3-core-entities.md#competition-contest) (incl. categories), [§2.3](../requirements/2-roles-and-permissions.md#23-competition-roles), [§2.7](../requirements/2-roles-and-permissions.md#27-permission-matrix) competition rows, [§5 Competition Levels](../requirements/5-business-rules.md#competition-levels), [§5 Category Definition Rules](../requirements/5-business-rules.md#category-definition-rules), [§4.7](../requirements/4.07-results-and-video.md) video streaming, [§8](../requirements/8-screens.md) |
| **UX flows** | F1, F8 steps 1, 3 and 8 |
| **Depends on** | [domain-model.md](../domain-model.md) §4 and §10.1, [authorization.md](../authorization.md), [api/conventions.md](../api/conventions.md) |
| **Last updated** | 2.1.2027 |

## 1. Goal

Publish the federation's competition calendar and let each competition be set up, staffed and run from Draft to Completed or Cancelled. Visitors find a competition and its essentials (F1) without signing in. Managers set it up once, or copy last year's edition, and change it as plans change (F8). The competition's staff put the tatami streams on the competition's video page.

## 2. Scope

**In scope**
- The public competition list (upcoming and past) and the competition overview, including which tabs a competition shows
- Creating a competition, from scratch or by copying the previous edition
- Competition settings and logistics, categories and weight classes, extra field definitions
- Status: publish, cancel, complete
- The staff list: assigning and removing competition roles, the primary contact
- Video streams, video page layout and the blocks next to the streams

**Out of scope**
- Registration, the registration form, the waiting list, Analyze, closing and reopening registration (`registration.set_open_state`), extra field *values*: `features/registration.md`
- Info pages, the standard page set's content, copying info pages from the previous edition, notifying registrants of a change: `features/info-pages.md`. This spec only says when the standard set is created (BR-CMP-011)
- Referee need is edited here; invitations, open calls, attendance and the staffing view are `features/referees.md`
- Results, match list and the results upload status: `features/results-interface.md`. This spec only says when their tabs show (BR-CMP-005)
- The email texts: `features/notifications.md`
- Migrating competitions from the current system: `features/migration.md`
- Calendar files (.ics) for competitions: not in the requirements for the first version

## 3. Data

Entities are defined in domain-model.md §4. Specific to this feature:

| Entity | Field / derived value | Notes |
|---|---|---|
| Competition | `slug` *(new)* text, unique | The address `/kilpailut/<slug>` (§4.12). BR-CMP-015 |
| Competition | `published_at` *(new)* timestamp | Set once, on publish. Decides whether a cancelled competition is public (BR-CMP-001) |
| Competition | `cancelled_at`, `cancelled_by_account_id`, `cancellation_reason` (ltext) *(new)* | BR-CMP-021 |
| Competition | `completed_at`, `completed_by_account_id` *(new)* | `completed_by_account_id` is null when the job completed it (BR-CMP-022) |
| Competition | Fields marked "publish" in domain-model.md §4 *(changed)* | May be empty in a Draft; required to publish (BR-CMP-020) |
| Derived: **registration state** | `not_open_yet`, `open`, `full`, `closed` | `open` = `registration_open(now)` (domain-model.md §4, now also requiring status `published`); `full` = open and `max_entries` reached; `not_open_yet` = no override and now < `registration_opens_at`; otherwise `closed` |
| Derived: **public** | Status `published` or `completed`, or `cancelled` with `published_at` set | BR-CMP-001 |
| Derived: **setup checklist** | The publish requirements of BR-CMP-020 that are not met | Shown to staff (F8 "incomplete setup checklist") |
| Derived: **referee count** | Accepted referee invitations vs `referee_target` | From the referees module; numbers only |
| CategoryWeightClass | `label` also allows `open` *(changed)* | Open weight (Q85, BR-CMP-016) |

**Which action edits which field.** Each update operation changes the fields of one permission action only:

| Action | Fields |
|---|---|
| `competition.edit_logistics` | venue_name, street_address, city, tatami_count, match_duration_minutes, referee_target, CompetitionRefereeNeed rows |
| `competition.edit_settings` | name, slug, level, area, starts_on, ends_on, registration_opens_at, registration_closes_at, changes_allowed_until, max_entries, waitlist_promotion, weigh_in, entry_fee, payment_instructions, invitation_file_id, referee_reply_days, open_call, previous_edition_id; categories and weight classes; extra field definitions |
| `video.manage` | video_layout, CompetitionVideoStream rows, video page blocks |
| `registration.set_open_state` | registration_override (features/registration.md) |

Retention: competitions, categories and the staff list are kept as competition history. A removed staff row keeps `removed_at`; giving the same account the same role again reopens that row, and the audit log keeps the earlier removal. Nothing here is erased on a schedule.

## 4. API

Paths are under `/api/v1`. Every `POST` that creates something takes an `Idempotency-Key`, and every state change takes an `If-Match`. `{competitionKey}` is the competition ID or its slug.

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `listCompetitions` | `GET /competitions` | `competition.view_public` | Public read | Query: `when` (upcoming, past), `area`, `level`, `month` (YYYY-MM), `q`, `limit`, `cursor`. Public competitions only (BR-CMP-002, BR-CMP-003). `x-cache: public-slow` |
| `getCompetition` | `GET /competitions/{competitionKey}` | `competition.view_public` | Public read | Overview data, registration state, counts, tabs to show (BR-CMP-004, BR-CMP-005). 404 when not public. `x-cache: public-slow` |
| `listCompetitionCategories` | `GET /competitions/{competitionKey}/categories` | `competition.view_public` | Public read | Categories with weight classes, registered count and capacity. `x-cache: public-slow` |
| `getCompetitionVideo` | `GET /competitions/{competitionKey}/video` | `competition.view_public` | Public read | Competition name, layout, streams with embed addresses (YouTube on youtube-nocookie.com, Vimeo with `dnt=1`), blocks. 404 when not public or cancelled (BR-CMP-005). `x-cache: public-slow` |
| `listManagedCompetitions` | `GET /manage/competitions` | `competition.view_manage` | No | Competitions the caller may manage, drafts included. Query as in `listCompetitions`, plus `status` and `staff` (`me`: only those on whose staff the caller holds a role) |
| `getManagedCompetition` | `GET /manage/competitions/{competitionId}` | `competition.view_manage` | No | Every field, categories with their versions, setup checklist, extra field definitions, referee need, video settings, the caller's rights over the entries (`entryRights`: BR-REG-101, BR-REG-103, BR-REG-104, BR-REG-107), and the caller's rights to edit the settings, logistics and video, to change the level to or from KV, and to publish, cancel and complete (`editRights`: BR-CMP-007, BR-CMP-014, BR-CMP-020 to BR-CMP-022) |
| `createCompetition` | `POST /competitions` | `competition.create` | No | Any level but KV (422 `kv_needs_kv_operation`). Optional `copyFromCompetitionId` (BR-CMP-012) |
| `createKvCompetition` | `POST /competitions/kv` | `competition.create_kv` | No | Level is KV. Optional `copyFromCompetitionId` |
| `updateCompetitionSettings` | `PATCH /competitions/{competitionId}/settings` | `competition.edit_settings` | No | Fields per section 3. Level to or from KV: BR-CMP-007 |
| `updateCompetitionLogistics` | `PATCH /competitions/{competitionId}/logistics` | `competition.edit_logistics` | No | Fields per section 3 |
| `publishCompetition` | `POST /competitions/{competitionId}/publish` | `competition.change_status` | No | 422 `publish_incomplete` with the missing items (BR-CMP-020); 409 `invalid_status_change` when not a draft |
| `cancelCompetition` | `POST /competitions/{competitionId}/cancel` | `competition.change_status` | No | Body: reason (fi required, en optional). 409 `invalid_status_change` when completed or cancelled |
| `completeCompetition` | `POST /competitions/{competitionId}/complete` | `competition.change_status` | No | 409 `competition_not_ended` before `ends_on`; 409 `invalid_status_change` when not published |
| `createCategory` | `POST /competitions/{competitionId}/categories` | `competition.edit_settings` | No | With its ordered weight classes. Uses the competition version, and a repeated request with the same idempotency key and body returns the original response |
| `updateCategory` | `PATCH /categories/{categoryId}` | `competition.edit_settings` | No | Weight classes are sent as the whole ordered list (BR-CMP-017) |
| `deleteCategory` | `DELETE /categories/{categoryId}` | `competition.edit_settings` | No | 409 `category_has_entries` (BR-CMP-017) |
| `reorderCategories` | `PUT /competitions/{competitionId}/category-order` | `competition.edit_settings` | No | Body: category IDs in order |
| `replaceExtraFields` | `PUT /competitions/{competitionId}/extra-fields` | `competition.edit_settings` | No | The whole ordered list (BR-CMP-018) |
| `listCompetitionStaff` | `GET /competitions/{competitionId}/staff` | `competition.view_manage` | No | Names and roles (BR-CMP-025) |
| `searchStaffCandidates` | `POST /competitions/{competitionId}/staff-candidates/search` | `competition_staff.assign` | No | Body `q`: an exact notification email, or a name; in the body, not the URL (api/conventions.md §8). Returns up to 20 active accounts: name, club and birth year, no contact details |
| `addCompetitionStaff` | `POST /competitions/{competitionId}/staff` | `competition_staff.assign` | No | Body: `accountId`, `role`. 409 `staff_role_exists` when the account already holds the role |
| `removeCompetitionStaff` | `POST /competition-staff/{staffId}/remove` | `competition_staff.assign` | No | |
| `setPrimaryContact` | `POST /competition-staff/{staffId}/primary-contact` | `competition_staff.assign` | No | Competition Manager rows only (BR-CMP-024) |
| `updateCompetitionVideo` | `PUT /competitions/{competitionId}/video` | `video.manage` | No | Layout, streams, blocks (BR-CMP-026, BR-CMP-027) |

These operations go into `api/openapi.yaml` when this spec is approved. Public reads never include anything that depends on the caller, so they are the same for every visitor (BR-API-007); staff use the `/manage` reads for drafts and staff-only fields.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Competition list | Normal | Running competitions first, then upcoming competitions. Cards show name, dates, city, level and registration state with its date (Q96); an open registration with no closing time ahead (reopened by hand) shows "Registration open" without a date. Search by name and town on every screen size; the area, level and month filters are in the same bar from 1024 px up, and behind a "Filter" button ("Rajaa") below it, where the active filters are named beside the number of results. "Show all" under the first 10. Expand or collapse past competitions below the upcoming list | F1 |
| Competition list | Empty / cancelled | "No upcoming competitions." / "No competitions match. Clear search." A cancelled competition keeps its card, with a "Cancelled" badge | F1 |
| Past competitions | Normal | Newest first; "Results" on competitions that have them | F1 |
| Overview | Registration not open yet | "Registration opens 1.2.2027 at 00:00" | F1 |
| Overview | Registration open | "Registration open until 1.12.2026 at 23:59", countdown in the last 7 days, "231 / 250 registered", button "Register"; no closing time once it has passed (reopened by hand), also when full | F1 |
| Overview | Full | "Full – new registrations go to the waiting list" | F1 |
| Overview | Closed | "Registration closed" | F1 |
| Overview | Cancelled | Prominent banner: "Cancelled: venue unavailable". No register button | F1 |
| Overview | Completed | "Completed". If there are results, Tulokset is the first tab (BR-CMP-005) and the overview links to it and gives the numbers of weight classes and competitors in them. The competition's address still opens the overview | F1 |
| Overview | Normal content | Name, dates, venue with address and map, level, area, categories with ages, weight classes and registered entries (Q99), key facts (weigh-in, entry fee, payment instructions, invitation PDF), referees "7 / 12", link to the previous edition | F1 |
| Any public competition page | Not public | The normal 404 page | F1 |
| Manage: my competitions | Normal | Drafts and published competitions the user may manage, with status badges and the setup checklist count | F8 |
| Create competition | Form | Name, level, dates; "Copy from a previous competition" with a search. Every eligible creator gets the same level choices and opens Asetukset after creating the draft | F8 |
| Setup | Draft | Five tabs, in order: Asetukset (setup: basics, dates and registration, capacity, key facts, logistics, referee need, with summary rows for categories, extra fields and video), Sarjat (categories), Lisäkentät (extra fields), Henkilöstö (staff), Video. Setup checklist with links to the missing items; "Publish" disabled until it is empty | F8 |
| Setup | Copied dates | "Dates were moved forward from Espoon Kevätjudo 2026. Check them." until saved | F8 |
| Setup | Section the user may not edit | Read-only, with "Only the competition manager can change this" | F8 |
| Extra fields | 20 fields (BR-CMP-018) | "Add" is disabled, with "A competition can have at most 20 extra fields" | F8 |
| Category editor | Normal | Ordered list; each with code, names, ages, gender, capacity, weight classes. "Add category"; drag to reorder | F8 |
| Category editor | Has entries | Delete disabled: "12 entries. Move or withdraw them first." Removing a used weight class likewise | F8 |
| Publish | Confirm | "Publish Espoon Kevätjudo 2027? It becomes public at once." | F8 |
| Cancel | Confirm | Reason in Finnish (and English), "58 registered competitors and 9 referees will be notified." Typed confirmation of the competition name | F8 |
| Complete | Before the end date | Not offered. "You can complete the competition from 13.3.2027." | F8 |
| Any manage screen | Permission denied / loading / error | "You don't manage this competition." / skeleton / "Couldn't load the competition. Try again." | — |

Staff and video screens are in [competition-staff-video.md](competition-staff-video.md).

## 6. Business rules

### Calendar and public pages

| ID | Rule | Source |
|---|---|---|
| `BR-CMP-001` | A competition is public when its status is `published` or `completed`, or it is `cancelled` after having been published. Other competitions (drafts, and drafts that were cancelled) are visible only to holders of `competition.view_manage` for it, and public operations answer 404 for them | §4.1, §2.7 |
| `BR-CMP-002` | The upcoming list holds public competitions whose `ends_on` is today or later (Europe/Helsinki), sorted by `starts_on`, then name. The past list holds the others, newest first. A cancelled competition stays in its list, marked cancelled | §4.1 |
| `BR-CMP-003` | The upcoming list shows the first 10 competitions by default; "show all" pages through the rest. Filters: area, level, month (the competition's dates overlap the month) and text search on name and city, ignoring case and accents | §4.1, F1 |
| `BR-CMP-004` | The overview shows the name, dates, venue and address, level, area, status, key facts, registration state with the relevant time, registered entries against `max_entries`, accepted referees against `referee_target`, the cancellation reason when cancelled, and a link to the previous edition when that is public | §4.1, §4.12, §8 |
| `BR-CMP-005` | Tabs: Overview, Info (when at least one info page is published), Competitors, Registration (while the competition is published and not completed), Match list (while the results interface has a match order and the competition is not completed), Results (when results exist), Video (when at least one stream is set). The tabs are in this order, except that when the competition is completed and has results, Results is first (Markus, 26.12.2026). Cancelled competitions show Overview and Info only, and their video page answers 404 like an unknown competition, even when streams are set (Markus, 20.12.2026). So do their competitors page and `listPublicCompetitors` (Q124) | §4.1, §4.7, §8 |
| `BR-CMP-028` | Link previews. The calendar and every public competition page carry a page title, a description and Open Graph tags (`og:title`, `og:description`, `og:type`, `og:site_name`, `og:locale`) in the page's language. A competition's description gives its dates, place, level and registration state, or that it is cancelled. A page that is not public has no preview of the competition. `og:url` and `og:image` follow when the site has its public address and a preview image | §4.1, §4.12 |

### Creating

| ID | Rule | Source |
|---|---|---|
| `BR-CMP-006` | A new competition starts as `draft`. Administrators, Commission members and Competition Organizers can create any level. A Competition Manager assignment gives no right to create (Q226). They use `createCompetition` for non-KV and `createKvCompetition` for KV. The same transaction assigns the creator as Competition Manager of the new draft, with the primary contact unset, and audits the creation and assignment. | §2.7, §5 Competition Levels, Q226, Q231 |
| `BR-CMP-007` | Changing a competition's level to or from KV also needs `competition.create_kv`; without it the change is denied with 403, also for the competition's own Competition Manager | §5 Competition Levels |
| `BR-CMP-008` | Creating needs name, level, `starts_on` and `ends_on`. Everything else may be filled in later (BR-CMP-020) | F8 |
| `BR-CMP-009` | Whenever set, dates and times must be in order: `starts_on` ≤ `ends_on`; `registration_opens_at` < `registration_closes_at` ≤ `changes_allowed_until` ≤ the end of `ends_on` (Finnish time). Otherwise 422 naming the fields | §3 Competition |
| `BR-CMP-010` | A new competition gets the default individual categories and weight classes of §3, except when it is copied or its level is Kata or Team; then it starts with the copied categories or none | §3 Competition Categories, Q4 |
| `BR-CMP-011` | A new competition, copied or not, gets the standard set of draft info pages (features/info-pages.md) | §3 Info Pages, §4.12 |
| `BR-CMP-012` | Copying a previous competition copies its settings, logistics, key facts except the invitation file, categories and weight classes, extra field definitions, referee need and video layout. Dates and times move forward by 364 days (same weekday). Staff, stream URLs, entries, referee invitations and results are not copied. The new draft gets its own creator assignment (BR-CMP-006). `previous_edition_id` is set to the source. Copying a KV competition needs `createKvCompetition` | §4.1, F8, Q84 |
| `BR-CMP-013` | `previous_edition_id` names another competition that starts earlier. It may be set or changed in the settings at any time | §4.1 |

### Settings and categories

| ID | Rule | Source |
|---|---|---|
| `BR-CMP-014` | Each field is edited only through the action that section 3 gives it. Administrators may edit every field; a Competition Manager every field of their competition, except that BR-CMP-007 limits changing the level to or from KV; a Competition Responsible only logistics and video | §2.3, §2.7, Q225 |
| `BR-CMP-015` | The slug is made from the name (lowercase, ä→a, ö→o, å→a, other characters → `-`, a number added on collision; `kv` is reserved because `/competitions/kv` is an operation) and follows the name while the competition is a draft (Q105). After publishing it changes only when edited; the old address then redirects to the current one (308, including the API, language prefix and tab) | §4.12 |
| `BR-CMP-016` | A category has a code (letters, digits, `-`; unique within the competition and entry type), a Finnish name, optional English name, optional minimum and maximum age (minimum ≤ maximum), gender (`men`, `women`, `both`), optional capacity. An individual category has at least one weight class: either `open` alone, or labels `-N` with N rising, optionally followed by one `+N` whose N equals the last `-N` (N may have one decimal). Kata and team categories have none | §5 Category Definition Rules, Q85 |
| `BR-CMP-017` | A category or weight class that has entries in any status cannot be deleted (409 `category_has_entries`). Renaming, changing the code, ages, gender or capacity is allowed; existing entries stay where they are and their eligibility flags are evaluated again (warn, don't block). Lowering a capacity below the registered count moves nobody to the waiting list; new entries are waitlisted until places free up | §5 Category Definition Rules, Q80 |
| `BR-CMP-018` | Extra fields have a key (unique in the competition), a label in Finnish and optionally English, a type (`text`, `number`, `select`, `checkbox`), options for `select`, and a required flag. A competition has at most 20 extra fields, so that a batch of entries fits one transaction (ADR-0003). Select options use their Finnish label as the value (Q106), unique within the field. Once the competition has an entry, a field that has values cannot be removed or change type, and a select option that has values cannot be removed (409 `extra_field_has_values`); a new required field does not make existing entries invalid, they show the value as missing. A key is never typed: the editor derives it from the Finnish question when the field is first saved (lowercased; ä/ö/å as a/o/a; every other character outside `a-z` and `0-9` as `_`, including spaces, punctuation, other non-ASCII letters such as é and ü, and emoji; repeated `_` collapsed to one and none left at either end; a `field_` prefix if the result does not start with a letter, plain `field` if nothing is left; a `_2`, `_3`… suffix if the key is taken in the competition; the base cut so that the key, suffix included, is at most 50 characters and no `_` is doubled or left at the end). Keys are unique within one competition only; a key is not shown and does not change once saved, even if the question is renamed (Q108) | §3 Competition |
| `BR-CMP-019` | Category eligibility uses the year of `starts_on` (domain-model.md §11). Changing `starts_on` to another year re-evaluates the eligibility flags of every entry | §5 Category Definition Rules |

### Status

| ID | Rule | Source |
|---|---|---|
| `BR-CMP-020` | A draft can be published when it has venue name, street address, city, area, the three registration times, tatami count, and at least one category, and passes BR-CMP-009 and BR-CMP-016. Otherwise 422 `publish_incomplete` lists what is missing. Publishing sets `published_at`. A published competition never returns to draft | §4.1, F8 |
| `BR-CMP-021` | A draft or published competition can be cancelled with a reason (Finnish required). Cancelling is final. From then on registration is closed, nobody is promoted from the waiting list, entries and referee invitations keep their statuses, no referee reminders are sent and the competition's JudoShiai credentials end. If the competition had been published, NTF-CMP-001 is sent | §4.1, §4.7, domain-model.md §10.1 |
| `BR-CMP-022` | A published competition can be completed on or after `ends_on` (Finnish time) by its Competition Manager or an Administrator. If nobody has completed it 7 days after `ends_on`, the daily job completes it (`completed_by_account_id` null) and sends NTF-CMP-004. Completing ends the competition's JudoShiai credentials and closes registration. Completing is final | §4.1, §4.7, BR-AUTH-017, Q81 |
| `BR-CMP-023` | After a competition is completed or cancelled, Administrators and its staff keep their edit rights (BR-CMP-014), for corrections; every change is audit-logged. Video links stay editable, so recordings can replace live streams. Status never changes back | Q81 |

Staff (`BR-CMP-024`, `BR-CMP-025`) and video (`BR-CMP-026`, `BR-CMP-027`) rules, and their criteria `AC-CMP-017` and `AC-CMP-018`, are in [competition-staff-video.md](competition-staff-video.md).

## 7. Acceptance criteria

Competitions and people come from [sample-data.md](../sample-data.md). "Today" is 22.11.2026 unless stated.

### `AC-CMP-001` — Drafts are not public

Verifies: `BR-CMP-001`

```gherkin
Given Espoon Kevätjudo 2027 is a draft
When a visitor who is not signed in opens it by ID or slug
Then the answer is 404, the same as for an unknown competition
And the upcoming list does not contain it
When Leena Virtanen, its Competition Manager, lists her managed competitions
Then she sees it with status draft
```

### `AC-CMP-002` — Upcoming and past lists

Verifies: `BR-CMP-002`, `BR-CMP-003`

```gherkin
When a visitor opens the upcoming list
Then it starts with Lahden Marraskuun Judo 2026, Tampereen Talvijudo 2026, Rovaniemen Joulujudo 2026 (marked cancelled)
And Savon Judo 2026 is in the past list
When they filter by month 2027-04
Then only Judon SM-kilpailut 2027 is shown
When they search "pohjoisen"
Then Pohjoisen Judokisat 2027 is found
```

### `AC-CMP-003` — Registration state on the overview

Verifies: `BR-CMP-004`

```gherkin
When a visitor opens Tampereen Talvijudo 2026
Then they see "Registration open until 1.12.2026 at 23:59" and "231 / 250 registered"
When they open Pohjoisen Judokisat 2027
Then they see that it is full and new registrations go to the waiting list
When they open Judon SM-kilpailut 2027
Then they see that registration opens on 1.2.2027
```

### `AC-CMP-004` — Tabs follow the content

Verifies: `BR-CMP-005`

```gherkin
Given Savon Judo 2026 is completed and has results and no video streams
When a visitor opens it
Then they see the Results tab and no Registration, Match list or Video tab
Given Rovaniemen Joulujudo 2026 is cancelled
Then it shows only Overview and Info
And its video page is not found, although a stream is set
```

### `AC-CMP-005` — Who creates and changes which level

Verifies: `BR-CMP-006`, `BR-CMP-007`, `BR-CMP-008`

```gherkin
Given Ville Mattila holds only the Maintainer role
When he tries either competition creation operation
Then the request is denied with 403
Given Leena Virtanen is a Competition Manager of Espoon Kevätjudo 2027 and has no federation role
When she tries either competition creation operation
Then the request is denied with 403
When she changes the level of Espoon Kevätjudo 2027 to or from KV
Then the request is denied with 403
Given Kaisa Nieminen is an Administrator, Antti Salo is a Commission member,
and Kaisa gives Leena the role Competition Organizer
When each opens the creation form
Then they have the same competition levels available
When each creates a Muu competition with createCompetition or a KV competition with createKvCompetition
Then it is a draft and its creator is assigned as a Competition Manager
And the draft has no primary contact
And the creator can open Asetukset and edit the draft immediately
When any of them sends level KV to createCompetition
Then it is denied with 422 "kv_needs_kv_operation"
When Leena changes the level of Espoon Kevätjudo 2027 to or from KV
Then the change is saved
When Kaisa removes Leena's role Competition Organizer
Then she can no longer create a competition
And she is still a Competition Manager of the competitions she created
```

### `AC-CMP-006` — Default categories

Verifies: `BR-CMP-010`, `BR-CMP-011`

```gherkin
When an Administrator creates a competition with level Muu
Then it has the 12 default categories from M to T11 with their weight classes
And the six standard draft info pages
When an Administrator creates a competition with level Kata
Then it has no categories
```

### `AC-CMP-007` — Copy the previous edition

Verifies: `BR-CMP-012`, `BR-CMP-013`

```gherkin
Given Espoon Kevätjudo 2026 was on Saturday 14.3.2026, with 4 tatami, a stream on tatami 1 and Leena as Competition Manager
When an Administrator creates a competition copying it
Then the new draft is on Saturday 13.3.2027 with 4 tatami and the same categories
And it has no staff, no streams and no entries
And its previous edition is Espoon Kevätjudo 2026
```

### `AC-CMP-008` — Each role edits its own fields

Verifies: `BR-CMP-014`

```gherkin
Given an account is Competition Responsible of Espoon Kevätjudo 2027
When it changes the venue, the tatami count and a stream address
Then the changes are saved
When it changes the entry fee or adds a category
Then the request is denied with 403
Given an account is Competition Manager of Espoon Kevätjudo 2027
When it changes the entry fee, the venue and a stream address
Then the changes are saved
```

### `AC-CMP-009` — Slug after publishing

Verifies: `BR-CMP-015`

```gherkin
Given Espoon Kevätjudo 2027 is a draft with slug "espoon-kevatjudo-2027"
When Leena renames it "Espoon Kevät-Judo 2027"
Then its slug is "espoon-kevat-judo-2027"
Given it is published
When Leena renames it again
Then the slug stays
When she changes the slug to "kevatjudo-2027"
Then /kilpailut/espoon-kevat-judo-2027 redirects to /kilpailut/kevatjudo-2027
```

### `AC-CMP-010` — Weight classes are validated

Verifies: `BR-CMP-016`

```gherkin
When Leena saves P15 with weight classes -34, -38, -42, +42
Then it is saved
When she saves weight classes -38, -34, +34
Then it is denied with 422
When she saves an individual category with no weight classes
Then it is denied with 422
When she saves weight class "open" alone
Then it is saved
```

### `AC-CMP-011` — Categories with entries

Verifies: `BR-CMP-017`, `BR-CMP-019`

```gherkin
Given Tampereen Talvijudo 2026's T15 has entries, and its capacity is 40 with 40 registered
When its manager deletes T15 or its weight class -44
Then the request is denied with 409 "category_has_entries"
When the manager changes T15's maximum age from 15 to 14
Then the entries stay in T15
And entries of competitors who are 15 in 2026 are flagged as not age eligible
When the manager lowers T15's capacity to 35
Then all 40 entries stay registered
And the next registration in T15 is waitlisted
```

### `AC-CMP-012` — Extra fields after the first entry

Verifies: `BR-CMP-018`

```gherkin
Given Tampereen Talvijudo 2026 has an extra field "Training camp" (checkbox) with values
When its manager removes the field
Then the request is denied with 409 "extra_field_has_values"
When the manager adds a required text field "Coach on the mat"
Then existing entries show it as missing and stay registered
```

### `AC-CMP-013` — Publishing needs a complete setup

Verifies: `BR-CMP-020`, `BR-CMP-009`

```gherkin
When Leena sets Espoon Kevätjudo 2027's registration to close on 1.3.2027 and changes to be allowed until 28.2.2027
Then the request is denied with 422 naming changes_allowed_until
Given Espoon Kevätjudo 2027 has no street address and no categories
When Leena publishes it
Then the request is denied with 422 "publish_incomplete" listing street_address and categories
When she adds both and publishes
Then it is public and published_at is set
And it cannot be set back to draft
```

### `AC-CMP-014` — Cancelling

Verifies: `BR-CMP-021`, `BR-CMP-001`

```gherkin
Given Rovaniemen Joulujudo 2026 is published with 58 registered competitors and invited referees
When its manager cancels it with the reason "Venue unavailable"
Then the overview shows "Cancelled: venue unavailable"
And registration is closed and no waitlisted entry is promoted
And the entries keep their statuses
When the manager tries to publish it again
Then the request is denied with 409
Given Espoon Kevätjudo 2027 is a draft that was never published
When Leena cancels it
Then no notification is sent and it never appears in the public lists
```

Completion and corrections (`AC-CMP-015`, `AC-CMP-016`, `AC-CMP-021`, `AC-CMP-022`) are in [competition-completion.md](competition-completion.md).

### `AC-CMP-019` — Link previews

Verifies: `BR-CMP-028`

```gherkin
When a link to Tampereen Talvijudo 2026 is shared
Then its preview shows "Tampereen Talvijudo 2026" with "la 12.12.2026", Tampere and "Ilmoittautuminen auki 1.12.2026 asti", in Finnish
When the English address is shared
Then the preview is in English
When a link to Rovaniemen Joulujudo 2026 is shared
Then its preview says it is cancelled
When a link to the draft Espoon Kevätjudo 2027 is shared
Then the answer is 404 and nothing about the competition is shown
```

### `AC-CMP-020` — Cancelling notifies the referees

Verifies: `BR-CMP-021`

Split from `AC-CMP-014` (Markus, 21.12.2026): it needs referee invitations.

```gherkin
Given Rovaniemen Joulujudo 2026 is published with referees whose invitations are invited, offered, maybe, accepted and declined
When its manager cancels it
Then NTF-CMP-001 goes to the referees whose invitation is invited, offered, maybe or accepted
And not to the referee who declined
```

### `AC-CMP-023` — Cancelling notifies entries and staff

Verifies: `BR-CMP-021`

Split from `AC-CMP-014` (Markus, 22.12.2026): it needs the email outbox on AWS (#212) and registered entries (slice 4).

```gherkin
Given Rovaniemen Joulujudo 2026 is published with 58 registered competitors
When its manager cancels it with the reason "Venue unavailable"
Then NTF-CMP-001 goes to the 58 entries' contacts and to the competition's staff
```

## 8. Notifications

`NTF-CMP-001` (a published competition was cancelled) is defined in [notifications.md](notifications.md).

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-CMP-002` | A competition role was given or removed | The account |
| `NTF-CMP-003` | The day after `ends_on`, the competition is not completed | Its Competition Managers |
| `NTF-CMP-004` | The job completed a competition (BR-CMP-022) | Its Competition Managers |

## 9. Audit, privacy and logging

**Audit entries** (§2.8): competition created (and copied from which), creator assigned as Competition Manager, settings, logistics and video changed (before and after), category created, changed, deleted or reordered, extra fields replaced, published, cancelled (with reason), completed (by whom, or by the job), staff role added or removed, primary contact set.

**Personal data:** the staff list (who holds which role) and the account search results for assigning staff. Competition data itself is not personal. The cancellation reason and blocks are public text; the UI reminds editors not to put personal data in them.

**Never logged:** the staff search text (it can be an email address or a name). Logs carry competition, category, staff row and account IDs only.

## 10. Edge cases

- **Time zones:** every date and time is entered and shown in Finnish time; `registration_closes_at` "1.12.2026 23:59" is stored in UTC. A deadline on the night clocks change (last Sunday of March and October) is still the entered local time.
- **Competition across New Year:** category eligibility uses the year of `starts_on` (BR-CMP-019).
- **Removing the last Competition Manager:** allowed, with a warning; Administrators can still act, and the job completes the competition (BR-CMP-022).
- **No age limit for staff:** the requirements set none; a 16-year-old can be a Competition Responsible.
- **Concurrent edits:** two managers editing the settings at once: the second save gets 412 and reloads (api/conventions.md).
- **Previous edition is a draft or cancelled draft:** the link is shown only to staff (BR-CMP-004).
- **Capacity raised after it was lowered:** waitlisted entries are promoted by the registration rules (features/registration.md).
- **A stream URL that is valid but offline:** the embedded player shows its own offline state; Judokisa does not check streams.
- **Merged or erased staff account:** an erased person's staff rows end (privacy-and-data.md); history keeps their name.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q1, Q2 — What NSM and FJO mean (open) | Kept as level codes; only the labels are uncertain | BR-CMP-006 |
| Q4 — N21 minimum age 15 vs M21 18 (open) | The default table is used as is | BR-CMP-010 |
| Q231 — Which federation roles there are (answered) | Administrator, Commission, Competition Organizer and Maintainer. Coordinators became Commission members, who create competitions and assign staff, so Q6 and Q7 no longer apply | BR-CMP-006, BR-CMP-024 |
| Q80 — Editing categories that have entries (answered) | Used categories and weight classes can't be deleted; other changes allowed and flags re-evaluated; lower capacity moves nobody | BR-CMP-017 |
| Q81 — Completing and changes afterwards (answered) | Manager completes from `ends_on`; job completes after 7 days; afterwards staff and Administrators keep their edit rights | BR-CMP-022, BR-CMP-023 |
| Q82 — May Competition Managers assign other staff to their own competition? (answered) | Yes; changed by Q225 and Q226 | BR-CMP-024 |
| Q225 — Which roles a competition has (answered) | Competition Manager and Competition Responsible | BR-CMP-014, BR-CMP-024 |
| Q226 — Who creates competitions and adds managers (answered) | Creating needs a federation role; a manager may add managers to their own competition | BR-CMP-006, BR-CMP-024 |
| Q229 — Who removes a Competition Manager (open) | Administrators and Commission | BR-CMP-024 |
| Q83 — What the primary contact is used for (answered) | Reply-To of the competition's emails; not shown publicly | BR-CMP-025 |
| Q84 — What copying the previous edition copies (answered) | Settings, categories, extra fields, key facts, referee need; dates +364 days; not staff, streams, invitation file, entries | BR-CMP-012 |
| Q85 — Open-weight categories (answered) | An individual category may have the single weight class `open` | BR-CMP-016 |
| Q98 — Tabs and overview parts whose features come in later slices (open) | The API lists every tab BR-CMP-005 allows; the page shows only the tabs whose pages are built (Overview, Competitors, Video). No map embed or invitation link yet | BR-CMP-004, BR-CMP-005 |
| Q105 — Manual draft slug changes (open) | A different explicit slug in a draft gets 422. Former public addresses stay reserved | BR-CMP-015 |
| Q103 — Standard info pages before the info pages feature (open) | A new competition gets the six standard pages as draft Page rows with titles only, no content and no editor | BR-CMP-011, AC-CMP-006 |
| Q95 — Missing registration time (answered) | A missing opening time counts as open, a missing closing time as not open | §3 registration state |
