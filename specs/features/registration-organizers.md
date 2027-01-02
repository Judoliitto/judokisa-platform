# Registration — organizer tools

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `REG` |
| **Requirements** | [§4.3](../requirements/4.03-competitor-registration.md) (staff list, Analyze, closing, late entries, waiting list), [§4.4](../requirements/4.04-bulk-registration.md) (Excel and JudoShiai exports), [§5 License Validation](../requirements/5-business-rules.md#license-validation), [§5 First Version Without SuomiSport Sync](../requirements/5-business-rules.md#first-version-without-suomisport-sync), [§6 JudoShiai](../requirements/6-integrations.md#judoshiai-competition-management-software) |
| **UX flows** | F8 step 5 |
| **Depends on** | [registration.md](registration.md), [competitions.md](competitions.md), [authorization.md](../authorization.md), [tools/judoshiai-mock.md](../tools/judoshiai-mock.md) (CSV columns) |
| **Last updated** | 25.12.2026 |

## 1. Goal

Give the people running a competition one place to see every entry with its problems, fix what needs fixing, and hand a clean competitor list to JudoShiai. Flags tell organizers where to look; nothing here blocks a registrant.

## 2. Scope

**In scope**
- The staff entry list with flags and filters
- Marking licences checked
- Analyze, and dismissing its findings
- Closing and reopening registration by hand
- Late entries, staff changes, manual promotion, registering over capacity, removing entries made by mistake
- Merging weight classes and categories with too few competitors: moving several entries at once
- Adding a competitor who is not yet in Judokisa (e.g. a foreign athlete)
- Exports: Excel competitor list, JudoShiai import file

**Out of scope**
- The rules every entry follows: [registration.md](registration.md)
- Bulk registration by clubs and club exports: [registration-bulk-kata-team.md](registration-bulk-kata-team.md)
- Licence data from SuomiSport (on hold)

## 3. Data

| Entity | Field / derived value | Notes |
|---|---|---|
| AnalyzeRun *(new)* | competition_id, run_by_account_id, run_at, findings (json: kind, entry IDs, details), counts (json) | The latest run is shown; older ones are kept for the audit trail. Findings hold IDs only |
| EntryFlagDismissal *(new)* | entry_id, kind, dismissed_by_account_id, dismissed_at, basis_hash | A finding an organizer checked and dismissed. `basis_hash` covers the data the finding was based on; if it changes, the finding returns |
| Derived: **flags** of an entry | `age`, `gender`, `licence_unchecked`, `licence_invalid`, `dob_missing`, `extra_missing`, `pending_confirmation`, `team_member_not_in_club`, and from the latest Analyze `possible_duplicate`, `possible_reversed_names` | BR-REG-102 |
| Derived: **last licence check** of a person | The newest `license_checked_at` with status on any of their entries in other competitions | A hint only (BR-REG-109) |
| Entry | `over_capacity` *(new)* bool | Set when staff registered or promoted it beyond capacity (BR-REG-107) |
| JudoShiaiExport *(new)* | competition_id, exported_by_account_id, exported_at, content_hash | One row per download of the JudoShiai file (BR-REG-120). A hash of the whole file, never its contents |

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `listCompetitionEntries` | `GET /competitions/{competitionId}/entries` | `registration.view_all` | No | All statuses, every field, always-current flags (findings from Analyze come with AC-REG-110). Query: `category`, `status`, `club`, `flag`, `limit`, `cursor`. The screen reads every page and searches names and sorts in the browser: names are never sent in URLs (BR-API-006) |
| `exportCompetitionEntries` | `GET /competitions/{competitionId}/entries/export` | `registration.view_all` | No | Excel file (BR-REG-113) |
| `exportJudoShiaiFile` | `POST /competitions/{competitionId}/judoshiai-exports` | `registration.view_all` | No | Answers with the CSV (BR-REG-114) and records the download (BR-REG-120), so it isn't a GET; Q70 |
| `getJudoShiaiExportState` | `GET /competitions/{competitionId}/judoshiai-export-state` | `registration.view_all` | No | When and by whom the file was last downloaded, and whether it is out of date (BR-REG-120) |
| `moveEntries` | `POST /competitions/{competitionId}/entry-moves` | `registration.move` | No | BR-REG-115 to BR-REG-118. The resource is the competition in the path; every entry must belong to it. Body: 1–100 entries, each with its ID and version, the target `categoryId` and `weightClass`, `acceptWarnings`, `overCapacity`. `dryRun` runs the same checks without saving; the dialog uses it for its preview. It answers 200 and reports ineligible people, people already entered and a full category instead of refusing them |
| `setLicenseStatuses` | `POST /competitions/{competitionId}/license-checks` | `competitor_license.mark_checked` | No | Batch of participant IDs with `valid`, `invalid` or `unchecked` |
| `runAnalyze` | `POST /competitions/{competitionId}/analyze` | `registration.analyze` | No | Returns the new run |
| `getLatestAnalyze` | `GET /competitions/{competitionId}/analyze` | `registration.view_all` | No | |
| `dismissEntryFlag` | `POST /entries/{entryId}/flag-dismissals` | `registration.analyze` | No | Body: `kind` |
| `setRegistrationOpenState` | `PUT /competitions/{competitionId}/registration-state` | `registration.set_open_state` | No | Body: `none`, `open` or `closed` |
| `promoteEntry` | `POST /entries/{entryId}/promote` | `registration.manage_waitlist` | No | `If-Match`. 409 `no_free_place` when the competition or the category is full, `automatic_promotion` while BR-REG-015 promotes automatically (Q131). Optional `overCapacity` (BR-REG-107) comes with AC-REG-106 |
| `removeEntry` | `POST /entries/{entryId}/remove` | `registration.remove` | No | |
| `createCompetitionPerson` | `POST /competitions/{competitionId}/persons` | `registration.create_person` | No | BR-REG-106 |

Late entries and staff changes use `createEntries` and `updateEntry` from registration.md; the staff rules below are conditions on those operations.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Registrations | Normal | The "Competitors" tab of the competition in My competitions, built on the same table component as the public Competitors tab (Markus, 23.12.2026). Each row opens the entry for editing for those who may change it (BR-REG-103). Every column sorts. Mockup: design/competitor-list-mockup.html. Table (on a phone, the public list's two lines with the organizer's details below them): name, country as on the public list, club, grade, year of birth, category and weight in one column, flags, contact details and who registered and how; the waiting list starts with the place in the queue. No licence column: a licence that is not checked or not valid shows as a flag. The status is chosen above the table, with the count of each. Filters; search | F8 |
| Registrations | Many flags | The flag filter names each flag with its count ("Lisenssi tarkistamatta (12)") and filters the list. There are no flag chips above the table | F8 |
| Registrations | Empty | "No registrations yet. Registration opens 1.1.2027." | F8 |
| Registrations | Waiting list | Tab with queue order; "Promote" per row (manual mode, or after the changes deadline) | F8 |
| Licence check | Normal | Select rows, "Mark valid" / "Mark invalid". Hint per row: "Valid in Savon Judo 2026 (10.10.2026)" | F8 |
| Analyze | Result | Findings grouped by kind, each with the entries and "Dismiss"; time of the run and who ran it | F8 |
| Registration state | Normal | "Open automatically 1.1.–1.3.2027" with "Close now"; when overridden: "Closed by Leena Virtanen on 20.2.2027" with "Return to schedule" | F8 |
| Add late entry | Normal | The registration form without the window; "Register over capacity" when full | F8 |
| Add competitor | Possible match | "Max Holmberg, 2015, Shogun may already be in Judokisa." Choose the existing person or create a new one | F8 |
| Remove | Confirm | "Remove this entry? Use this only for entries made by mistake. The registrant will be told." | F8 |
| Exports | Normal | "Download Excel", "Download for JudoShiai" | F8 |
| Exports | File out of date | Notice on the Competitors tab and beside the download: "The competitors have changed since the JudoShiai file was downloaded on 11.12.2026 at 20:15. Download it again and import it into an empty JudoShiai competition, or make the same changes in JudoShiai." | F8 |
| Registrations | Selecting | Mockup of this and the following merge states: design/merge-classes-mockup.html. For those who may change entries, a checkbox on each individual entry, and one that selects every row shown. With a selection, a bar shows "3 selected", "Move to class…" and "Clear". The selection stays when the filters, search or sort change, and the bar says how many selected rows are hidden. Changing the status clears it. On the phone the bar takes the place of the bottom bar (design-system.md §5.3) | F8 |
| Move to class | Choosing | Dialog: the selected people with their current class; target category and weight class; "New category" leads to the category editor. Below, the target class as it will be: everyone in it with year of birth, grade and club, the moved ones first and marked with their current class. Says how many of the selected are already in the class | F8 |
| Move to class | Warnings | One list of the people outside the category's age limits or gender, with one "Move anyway". People already entered in the target category are listed apart, each with "Leave out of the move" | F8 |
| Move to class | Target category full | "P15 has room for 1 more. Move 3 over capacity?" with a checkbox. A Competition Responsible sees who can move them over capacity instead, and can't move (BR-REG-118) | F8 |
| Move to class | Someone else changed an entry | "The entries have changed. Check the selection and try again." Nobody was moved | F8 |
| Categories | Small classes | Each weight class shows its weight and, in a badge, the number of registered entries: "−60 kg" and 5. 1 or 2 is amber, 0 is grey. With nobody registered but people on the waiting list, the badge has a clock and their number. One legend above the list explains the badges and says how many classes have few competitors; screen readers hear it in words with each class. Choosing a class with registered entries opens the Competitors tab filtered to it | F8 |
| Categories | Draft competition | Each weight class shows only its weight. No numbers of entries, no legend and no "0", also in the category editor | F8 |
| Categories | Whole tab | Mockup: design/categories-mockup.html, with ordering, adding, editing and deleting as in competitions.md §5 | F8 |
| Categories | Unfinished move | "Move not finished: 3 competitors selected. Add a category or weight class, then continue the move", with "Back to the move". When a category has been added or changed: "You can now move them to P13-15", with "Continue the move", which opens the dialog with that category chosen | F8 |
| Category editor | Some classes have entries | A lock on each class with entries, and its number of registered entries; the others can be removed. "A locked weight class can't be removed because it has entries." A class with only withdrawn or removed entries says so | F8 |
| Any | Permission denied | "You don't manage registrations for this competition." | — |

## 6. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-REG-101` | Holders of `registration.view_all` (Administrators, the competition's Competition Managers and Competition Responsibles) see every entry of the competition in every status, with contact details, extra values, flags, registrant and `registered_via` | §4.3, §2.7 |
| `BR-REG-102` | Flags are shown to organizers on each entry and never block anything. Eligibility, licence, missing date of birth, missing required extra values and pending kata confirmation are always current; duplicate and reversed-name findings come from the latest Analyze minus dismissed ones | §4.3, §5 License Validation |
| `BR-REG-103` | The competition's Competition Managers and Competition Responsibles, and Administrators, may change any field of an entry and withdraw it at any time until the competition is completed, regardless of the registrant-side deadlines. When they are also the registrant side of the entry (their own, their child's, their club member's), they act as the registrant side while it may make the change (registration.md BR-REG-017, BR-REG-019, BR-REG-020), and as staff only when nobody but staff may. Everything that depends on the role follows from that: the audit entry's `via`, NTF-REG-004 and required extra fields | §4.3, §2.7, §2.8, Q225 |
| `BR-REG-104` | In manual promotion mode, and in automatic mode after `changes_allowed_until`, a Competition Manager, Competition Responsible or Administrator promotes waitlisted entries by hand, in any order, while a place is free. Promotion sends NTF-REG-003 | §4.3, Q86, Q225 |
| `BR-REG-105` | Competition Managers, Competition Responsibles and Administrators may create entries in a published competition at any time until it is completed, whether registration is open or not (late entries). Extra fields are not required for staff entries | §4.3 |
| `BR-REG-106` | A Competition Manager, Competition Responsible or Administrator may add a person who is not in Judokisa, to register them in their competition: name, date of birth, gender, nationality and club (a typed club creates a pending club, BR-CLB-002). The details are matched like a sign-up (BR-ID-013); on a match the staff member chooses the existing person or confirms a new one, and several matches open a `duplicate_person` review item. The new Person has `created_via = staff`; the staff member gets no rights over them beyond their competition | §4.3, Q89 |
| `BR-REG-107` | When the competition or category is full, a Competition Manager or Administrator may still register or promote an entry by saying so (`overCapacity`). A Competition Responsible may not. The entry is registered, marked `over_capacity`, and counts towards capacity from then on | §4.3, Q87 |
| `BR-REG-108` | Removing is for entries made by mistake: a Competition Manager or Administrator may remove a registered, waitlisted or pending entry. Removed is final, frees its place (BR-REG-015) and sends NTF-REG-101. The entry stays visible to staff and in the audit log | §3 Competitor, Q47 |
| `BR-REG-109` | A Competition Manager or Administrator marks each participant's licence `valid` or `invalid` (or back to `unchecked`), one or many at a time; who and when are recorded. The mark applies to that entry only. The latest mark from another competition is shown as a hint, never copied | §5 First Version Without SuomiSport Sync |
| `BR-REG-110` | The manager or an Administrator may close registration (`closed`) or open it (`open`) regardless of the configured times, and return it to the schedule (`none`). The change takes effect at once and is audit-logged. Registrant-side change deadlines are not affected | §4.3 |
| `BR-REG-111` | Analyze scans the competition's registered, waitlisted and pending entries and records: possible duplicates (two different persons with the same normalized name and birth year, or the same name and club), possible reversed names (one entry's first and last name equal another's last and first name, or the first name is not a known first name while the last name is), and counts of licence, eligibility, date-of-birth and extra-field flags. Each run is audit-logged with its counts | §4.3 |
| `BR-REG-112` | An organizer may dismiss a duplicate or reversed-name finding for an entry. It stays dismissed until the names, birth date or club it was based on change | §4.3 |
| `BR-REG-113` | The Excel export holds every entry with status, category, weight class, name, date of birth, gender, nationality, club, grade, licence status, flags, contacts, extra values, registrant and dates. It is generated on request and never stored | §4.4 |
| `BR-REG-114` | The JudoShiai import file is CSV with the columns of tools/judoshiai-mock.md (last name, first name, birth year, grade, club, country, category, weight class, ID, gender). It holds registered entries of individual categories; the ID column is the entry ID (Q62) in its short form. Names are not hidden in the file; what is shown publicly is decided by Judokisa (Q67). The category column is JudoShiai's class name, the code and weight class without a space (`T18-57`). The ID column holds the entry ID as 26 symbols of Crockford base32, because JudoShiai cuts an ID to 30 characters (results-judoshiai-files.md `BR-RES-036`). Format: UTF-8 without BOM, comma-separated with a header line; typed text can't start a spreadsheet formula (openapi `exportJudoShiaiFile`) | §4.4, §6 JudoShiai, Q62, Q67, Q70 |
| `BR-REG-115` | A Competition Manager, Competition Responsible or Administrator may move several individual entries at once to one category and weight class of the same competition. This is how classes with too few competitors are merged. It is possible whenever they may change entries (BR-REG-103), before and after registration closes. Registered and waitlisted entries can be moved and keep their status. Either every entry is moved or none; one changed version refuses the whole move with 412. Selected entries that are already in the target class stay as they are: they get no message and no audit entry | §4.3; Markus, 25.12.2026 |
| `BR-REG-116` | The target must exist. A new category or weight class is first added in the category editor (BR-CMP-016). Classes left empty are not deleted, and nothing marks them as merged | §3 Competition Categories, §5 Category Definition Rules |
| `BR-REG-117` | A move to another category checks eligibility as for a single entry (BR-REG-007): ineligible people need one `acceptWarnings` for the whole move, and their entries are flagged. A person who already has an entry in the target category (BR-REG-010) can't be moved there: 409 `already_entered` names the entries, and the organizer leaves them out or withdraws one of the two entries first. Of two selected entries of one person that would both come to the target category, the one registered later is named (Q149) | §4.3, §5 Category Definition Rules |
| `BR-REG-118` | When the registered entries moved don't fit the target category's capacity, the move is refused with 409 `category_full` unless it says `overCapacity`; then those beyond it are marked `over_capacity`. As in BR-REG-107, only a Competition Manager or Administrator may say so: from a Competition Responsible `overCapacity` is refused with 403. The free places go to the entries registered first, and an entry that fits in its new category loses an earlier mark (Q149). A move never puts a registered entry on the waiting list. Waitlisted entries moved take no place and keep their place in the queue. After the move, free places are filled as in BR-REG-015, in the old categories and the target alike: under automatic promotion a moved waitlisted entry may be registered at once when its turn comes, otherwise it waits for BR-REG-104 | §4.3, Q87 |
| `BR-REG-119` | A move sends NTF-REG-001 as one batch: one message per recipient, with the old and new class of each entry that concerns them. Each entry gets its own audit entry with the class before and after; entries of one move share a move ID. Only staff may move entries, so its `via` is `staff`, also for the manager's own family (BR-REG-103) | §2.8, §4.3 |
| `BR-REG-120` | Classes are merged in Judokisa before the competitors are imported into JudoShiai. Each download of the JudoShiai file is recorded. The file is out of date when one generated now would differ from the last one downloaded, whatever the reason (a move, withdrawal, late entry, corrected name or renamed category). Organizers then see a warning until they download it again; nothing is blocked. Judokisa knows only about the download, not whether the file was imported | §6 JudoShiai; Markus, 25.12.2026 |
| `BR-REG-121` | The Categories tab shows the registered entries of each weight class and marks classes with 1 or 2 as having few competitors. A class with nobody registered shows how many are on the waiting list, marked apart from registered entries, or 0 when nobody waits. While the competition is a draft, which can have no entries (BR-REG-002), no numbers are shown. It shows no names | §4.3, Q148, Q150; Markus, 25.12.2026 |
| `BR-REG-122` | An organizer who leaves a move to add a missing category or weight class can continue it: the selected entries stay selected, and the Categories tab says how many are waiting and leads back to the move. The unfinished move lives only in the open page. It is never saved or put in the address, and it ends when the organizer clears the selection, reloads the page or leaves the management of that competition. The move itself is checked like any other (BR-REG-115) | Markus, 25.12.2026 |
| `BR-REG-123` | The category editor locks only the weight classes that have entries in any status, as BR-CMP-017 says; the others can be removed, such as those a merge left empty. A class whose only entries are withdrawn or removed shows none registered but stays locked, and the editor says why | BR-CMP-017; Markus, 25.12.2026 |

**Planning note (Q122), not a rule yet:** when "add competitor" is planned, it needs a person search by full name plus birth year or club, which shows only name, birth year and club. It also needs adding several people before saving. A Competition Manager finds one person at a time and never gets a club's whole list.

## 7. Acceptance criteria

People, clubs and competitions from [sample-data.md](../sample-data.md). "Today" is 22.11.2026. Leena Virtanen is Competition Manager of Tampereen Talvijudo 2026 for these criteria.

### `AC-REG-101` — The staff list

Verifies: `BR-REG-101`, `BR-REG-102`

```gherkin
When Leena opens the registrations of Tampereen Talvijudo 2026
Then she sees all 231 registered entries with contact details
And Kasper Ojala's entry with the flag "age"
And Leevi Järvinen's entry with the flag "licence_unchecked"
When Mikko Rantanen calls the same operation
Then the request is denied with 403
```

### `AC-REG-102` — Staff change entries after the deadlines

Verifies: `BR-REG-103`

```gherkin
Given today is 8.12.2026
When Leena moves Eetu Lehtinen from P11 -30 to P11 -34
Then the change is saved and Sanna receives NTF-REG-001
When a Competition Responsible of the competition moves him back to P11 -30
Then the change is saved
```

### `AC-REG-103` — Manual promotion

Verifies: `BR-REG-104`

```gherkin
Given Pohjoisen Judokisat 2027 uses manual promotion and has a free place
When its manager promotes Iida Lehtinen, 3rd on the waiting list
Then Iida's entry is registered and Sanna receives NTF-REG-003
And the other waitlisted entries keep their order
```

### `AC-REG-104` — Late entry

Verifies: `BR-REG-105`

```gherkin
Given registration for Tampereen Talvijudo 2026 closed on 1.12.2026
When Leena registers Lauri Peltonen in M -81 on 10.12.2026
Then the entry is registered
When Mikko tries the same
Then the request is denied with 409 "registration_closed"
```

### `AC-REG-105` — Adding a foreign competitor

Verifies: `BR-REG-106`

```gherkin
When Leena adds "Erik Andersson, 3.5.2012, man, SWE, club Stockholms Judoklubb"
Then a pending club "Stockholms Judoklubb" and a Person with created_via "staff" are created
And Leena can register him in P15
And Leena cannot see or edit Erik's profile outside Tampereen Talvijudo 2026
```

### `AC-REG-106` — Over capacity

Verifies: `BR-REG-107`

```gherkin
Given Pohjoisen Judokisat 2027 is full
When its manager registers a late entry without overCapacity
Then it is waitlisted
When the manager registers it with overCapacity
Then it is registered, marked over_capacity, and the competition has 181 registered entries
```

### `AC-REG-107` — Removing an entry made by mistake

Verifies: `BR-REG-108`

```gherkin
Given Tampereen Talvijudo 2026 is full and Elias Salonen was entered twice by mistake, once in P15 and once in P18
When Leena removes the P18 entry
Then it is removed, its registrant side receives NTF-REG-101
And the first waitlisted entry is promoted
When a Competition Responsible tries to remove an entry
Then the request is denied with 403
```

### `AC-REG-108` — Licence check

Verifies: `BR-REG-109`

```gherkin
Given Aino Koskinen's licence was marked valid in Savon Judo 2026 on 10.10.2026
When Leena opens the licence check for Tampereen Talvijudo 2026
Then Aino's entry is unchecked with the hint "valid in Savon Judo 2026"
When Leena marks Aino and Leevi Järvinen valid
Then both are valid, with Leena and the time recorded
```

### `AC-REG-109` — Closing and reopening

Verifies: `BR-REG-110`

```gherkin
When Leena closes registration of Tampereen Talvijudo 2026 on 22.11.2026
Then Sanna's new entry is denied with 409 "registration_closed"
And Sanna can still change Eetu's weight class
When Leena returns registration to the schedule
Then Sanna can register again
```

### `AC-REG-110` — Analyze and dismiss

Verifies: `BR-REG-111`, `BR-REG-112`

```gherkin
Given Tampereen Talvijudo 2026 has entries for "Ella Koivisto, 2009, Tampereen Judo" and "Ella Koivisto, 2009, Nokian Judo" as different persons
And an entry for first name "Mäkinen", last name "Juho"
When Leena runs Analyze
Then the findings list a possible duplicate for the two Ellas and possible reversed names for "Mäkinen Juho"
When she dismisses the duplicate finding
Then it is not shown after the next run
Unless one of the Ellas' names changes
```

### `AC-REG-111` — JudoShiai file

Verifies: `BR-REG-114`

```gherkin
When Leena downloads the JudoShiai file for Tampereen Talvijudo 2026
Then it has one row per registered individual entry and none for waitlisted or withdrawn ones
And Eetu Lehtinen's row has his entry ID in the ID column and birth year 2017
When Mikko Rantanen, who has no role in the competition, asks for the JudoShiai file
Then the request is denied with 403
```

### `AC-REG-121` — Excel export

Split from `AC-REG-111` on 26.12.2026. Not in slice 7.

Verifies: `BR-REG-113`

```gherkin
When Leena downloads the Excel export of Tampereen Talvijudo 2026
Then it includes the contact email of each entry
```

### `AC-REG-112` — Merging two weight classes

Verifies: `BR-REG-115`, `BR-REG-116`, `BR-REG-119`

```gherkin
Given today is 11.12.2026, and Eetu Lehtinen is registered in P11 -30 and Onni Heikkinen in P11 -34 of Tampereen Talvijudo 2026
When Leena selects both and moves them to P11 -38
Then both entries are registered in P11 -38
And Sanna receives one NTF-REG-001 with Eetu's old and new class
And the audit log has one entry for each of them, with the same move ID
And the weight classes P11 -30 and P11 -34 still exist
Given Veeti Laine is registered in P11 -42
When Leena selects Eetu again together with Veeti and moves them to P11 -38
Then only Veeti's entry changes, and Sanna receives no new message
When a Competition Responsible moves Veeti back to P11 -42
Then his entry changes
When Mikko tries to move several entries
Then the request is denied with 403
```

### `AC-REG-113` — Merging across categories

Verifies: `BR-REG-117`

```gherkin
Given Elias Salonen (born 2012) is registered in P15 -50 and Niilo Hakala (born 2010) in P18 -66
When Leena moves both to P18 -60 without accepting warnings
Then the request is refused with 422 "eligibility_warning" for Elias only, and nobody is moved
When she accepts the warnings
Then both are in P18 -60, and Elias's entry has the flag "age"
```

### `AC-REG-114` — Someone is already in the target category

Verifies: `BR-REG-117`

```gherkin
Given Elias Salonen is registered in both P15 -50 and P18 -50, and Leevi Järvinen in P13 -46
When Leena moves Leevi and Elias's P18 entry to P15 -50
Then the request is refused with 409 "already_entered" for Elias's entry, and nobody is moved
When she leaves Elias out
Then Leevi is moved to P15 -50
```

### `AC-REG-115` — The target category is full

Verifies: `BR-REG-118`

```gherkin
Given P15 has a capacity with 1 free place, and 3 people born in 2013, so eligible for P15, are registered in P13
When Leena moves the 3 entries to P15 without overCapacity
Then the request is refused with 409 "category_full", and nobody is moved
When she moves them with overCapacity
Then all 3 are registered in P15 and 2 of them are marked over_capacity
```

### `AC-REG-116` — The entries changed while the organizer was choosing

Verifies: `BR-REG-115`

```gherkin
Given Leena has selected Eetu Lehtinen and Onni Heikkinen
And another manager changes Onni's entry
When Leena moves them
Then the request is refused with 412, and neither is moved
```

### `AC-REG-117` — The JudoShiai file is out of date

Verifies: `BR-REG-120`

```gherkin
Given Leena downloaded the JudoShiai file on 11.12.2026 at 20:15
Then no warning is shown
When she moves Eetu Lehtinen to P11 -34
Then organizers see that the file downloaded on 11.12.2026 at 20:15 is out of date
When she downloads the file again
Then the warning is gone
When only a contact email changes
Then no warning is shown
```

### `AC-REG-118` — Finding small classes

Verifies: `BR-REG-121`

```gherkin
Given P11 -34 has 1 registered entry and P11 -30 has 5
When Leena opens the Categories tab
Then P11 -34 shows 1 entry and is marked as having few competitors, and P11 -30 is not
When she chooses P11 -34
Then the Competitors tab opens, filtered to P11 -34
```

### `AC-REG-119` — Adding a missing class in the middle of a move

Verifies: `BR-REG-116`, `BR-REG-122`

```gherkin
Given Leena has selected 3 entries, and the category P13-15 doesn't exist
When she chooses "New category" in the move dialog
Then the Categories tab opens and says that a move of 3 competitors is not finished
When she adds P13-15 and continues the move
Then the dialog opens with the same 3 entries and P13-15 chosen
When she reloads the page instead
Then nothing is selected, and no entry has changed
```

### `AC-REG-120` — Removing the weight classes a merge left empty

Verifies: `BR-REG-123`

```gherkin
Given P11 -34 has no entries, P11 -30 has only a withdrawn entry, and P11 -38 has registered entries
When Leena edits P11
Then she can remove -34, but -30 and -38 are locked
And the editor says that -30 has only withdrawn or removed entries
When she removes -34 and saves
Then P11 no longer has the weight class -34, and every entry stays where it was
When instead an entry lands in -34 before she saves
Then the request is denied with 409 "category_has_entries", and -34 stays
```

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-REG-101` | An entry was removed by staff | The registrant side (registration.md NTF-REG-003 recipients) |

Promotions by staff send NTF-REG-003; staff changes send NTF-REG-001. A move of several entries sends it as one batch (BR-REG-119).

## 9. Audit, privacy and logging

**Audit entries** (§2.8): registration closed, opened or returned to schedule; Analyze run (with counts); finding dismissed; licence marked; entry promoted (manual, over capacity); entry removed; staff entry created or changed; entries moved (one per entry, with a shared move ID); JudoShiai file downloaded; competition person created.

**Personal data:** the exports hold every entry's personal and contact data. They are generated on request, sent with `no-store`, and never kept on the server. The UI says the file contains personal data and should be deleted after the competition.

**Never logged:** export contents, Analyze details with names. Findings store entry IDs; names are joined when shown.

## 10. Edge cases

- **Reopened after `changes_allowed_until`:** new entries can be made but registrants can't change them; staff can.
- **The manager is also a registrant (decision of Markus, 23.12.2026):** on their own or their family's entry a manager or Administrator acts as the registrant side while that side may make the change, and the audit entry says so (`self`, `guardian` and so on). When only staff may still make it, they act as staff and the audit entry says `staff`, with the participant as the person it was done for (BR-REG-103).
  - Each kind of change has its own deadline: category, weight class and extra values until `changes_allowed_until`; contact details until the competition ends; withdrawing a registered entry until `changes_allowed_until` and a waitlisted one until the competition starts. So after `changes_allowed_until` a manager still changes their child's contact details as the guardian.
  - One request is one change in one role: if any part of it is open only to staff, all of it is recorded as `staff`.
  - NTF-REG-004 is sent for a late withdrawal as the registrant side, also when that person is a manager, and not for one as staff. Required extra fields bind them only while they act as the registrant side.
  - Guardian rights that have ended give nothing: a manager who was the guardian is staff only, also before the deadline.
- **Licence invalid but competing:** allowed; the flag stays and is in the export.
- **A finding's entry is withdrawn:** the finding is hidden; the next Analyze drops it.
- **Columns in JudoShiai's import:** the operator maps them by hand, ticks "First line is header" and sets the girl text to `F`. Nothing is mapped by default. JudoShiai remembers the mapping and the girl text for the next import, but not the tick. If the girl text is left empty, everyone becomes a girl (from the source). The column "Weight class (not weight)" is left unused: as a weight, "-66" would be read as 66 kg. A competitor with gender `unspecified` has an empty sex, which JudoShiai then reads as male.
- **Kata pairs and teams in the JudoShiai file:** not included in the first version; JudoShiai's team events are set up by the operator (registration-bulk-kata-team.md).
- **Two managers promote the last place at once:** the second gets 409 `no_free_place` unless it says `overCapacity`.
- **Registration is still open when classes are merged:** the emptied class can still be chosen, so new entries may land in it. The dialog says so while registration is open.
- **Undoing a merge:** there is no undo button. The organizer moves the entries back; the audit log shows where each one was.
- **Merging after the import into JudoShiai:** the warning appears (BR-REG-120), and the organizer makes the same change in JudoShiai or imports the new file **into an empty competition** there. A second import into the same one only adds: whoever was moved or renamed is then there twice with the same ID, and whoever withdrew stays (trial run). A change made only in JudoShiai doesn't change the entry in Judokisa.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q47 — Who removes entries (answered) | Competition Manager and Administrator | BR-REG-108 |
| Q225 — What a Competition Responsible does with entries (answered) | Adds, changes, moves, promotes and withdraws; doesn't remove or go over capacity | BR-REG-103 to BR-REG-107, BR-REG-115, BR-REG-118 |
| Q62 — Entry ID in the JudoShiai file (answered) | Yes | BR-REG-114 |
| Q67 — Hidden names in JudoShiai (answered) | Judokisa decides; the file carries names | BR-REG-114 |
| Q70 — Who downloads the JudoShiai file (answered) | Same as `registration.view_all` | BR-REG-114 |
| Q149 — Details of moving several entries (answered) | The entry registered first wins | BR-REG-117, BR-REG-118 |
| Q150 — A class with no registered entry (answered) | The number waiting with a clock, otherwise 0 | BR-REG-121, BR-REG-123 |
| Q86 — Waiting list (answered) | Manual promotion after the changes deadline | BR-REG-104 |
| Q131 — Free places when promotion becomes automatic (answered) | Filled from the waiting list at once; promoting by hand still answers 409 `automatic_promotion` | BR-REG-015, BR-REG-104 |
| Q87 — May staff register over capacity? (answered) | Yes, explicitly, marked on the entry | BR-REG-107 |
| Q89 — Who adds competitors not in Judokisa (answered) | Includes competition staff for their competition | BR-REG-106 |
| Q132 — 403 or 404 on the entry list (answered) | 403 for everyone without `registration.view_all` there | AC-REG-101 |
| Q148 — When a class has few competitors (open) | 1 or 2 registered entries | BR-REG-121 |
