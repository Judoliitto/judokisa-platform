# Registration — bulk, kata pairs and teams

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `REG` |
| **Requirements** | [§4.4](../requirements/4.04-bulk-registration.md), [§4.5](../requirements/4.05-kata-registration.md), [§4.6](../requirements/4.06-team-registration.md), [§3 Kata Pair](../requirements/3-core-entities.md#kata-pair), [§3 Team](../requirements/3-core-entities.md#team), [§2.4](../requirements/2-roles-and-permissions.md#24-club-roles) |
| **UX flows** | F5 |
| **Depends on** | [registration.md](registration.md), [features/clubs.md](clubs.md) (members, previous competitors), [authorization.md](../authorization.md) §5.1 |
| **Last updated** | 19.12.2026 |

## 1. Goal

Let a coach register a whole club in one sitting (F5), in the browser or with Excel, and let kata pairs and teams enter under the same rules as individuals. Kata and team rules are working assumptions until Q24–Q28 are answered.

## 2. Scope

**In scope**
- In-browser bulk registration of a club's members
- The Excel template (blank or pre-filled with previous competitors) and the Excel upload with a row-by-row report
- The club's entries summary and its Excel export
- Kata pairs: who may register them, the partner's confirmation, changes
- Teams: who registers them, members, changes

**Out of scope**
- The rules every entry follows (window, capacity, waiting list, contacts, confirmations): [registration.md](registration.md)
- The organizers' full list and exports: [registration-organizers.md](registration-organizers.md)
- Club members and memberships: [clubs.md](clubs.md)
- Team line-ups and matches in JudoShiai: not in Judokisa

## 3. Data

| Entity | Field / derived value | Notes |
|---|---|---|
| BulkUpload *(new)* | competition_id, club_id, uploaded_by_account_id, storage_key, status enum(uploaded, previewed, expired), report (json), expires_at | PD: the file and report hold names and dates of birth. Deleted 24 hours after upload |
| Entry (kata) | 2 EntryParticipants; `status` may be `pending_confirmation` | registration.md section 3 |
| Entry (team) | `team_name`, `team_club_id`, 0…n EntryParticipants | domain-model.md §5 |
| Derived: **club entries** of a club in a competition | Entries whose `club_id` is the club and that the caller sees through `club` scope | BR-REG-205 |

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `downloadBulkTemplate` | `GET /competitions/{competitionId}/bulk-template` | `registration.create` | No | Query: `clubId`, `prefill` (none, previous). Excel (BR-REG-202) |
| `createBulkUpload` | `POST /competitions/{competitionId}/bulk-uploads` | `registration.create` | No | Body: `clubId`. Returns an upload address (max 1 MB) |
| `previewBulkUpload` | `POST /bulk-uploads/{uploadId}/preview` | `registration.create` | No | Row-by-row report and the entries ready for `createEntries` (BR-REG-203) |
| `listClubEntries` | `GET /clubs/{clubId}/competitions/{competitionId}/entries` | `registration.view` | No | The club entries summary |
| `exportClubEntries` | `GET /clubs/{clubId}/competitions/{competitionId}/entries/export` | `registration.view` | No | Excel (BR-REG-205) |
| `confirmKataEntry` | `POST /entries/{entryId}/confirm` | `registration.edit` | No | The partner's side (BR-REG-212) |
| `declineKataEntry` | `POST /entries/{entryId}/decline` | `registration.edit` | No | |
| `leaveTeam` | `POST /entries/{entryId}/leave` | `registration.edit` | No | Body: `personId` — a member's side takes the member off the team (BR-REG-223) |

In-browser bulk registration uses `getRegistrationOptions` with `clubId` and `createEntries` (registration.md). Kata and team entries are created and changed with `createEntries` and `updateEntry`.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Bulk registration | Normal | Club members with proposed category and weight class per row, checkboxes, inline category and weight editing, per-row warnings. "Register selected (12)" | F5 |
| Bulk registration | Not selectable rows | "Already registered", "Membership waiting — confirm first", "Has blocked the club's representatives" | F5 |
| Bulk registration | Deadline near | Banner: "Registration closes in 2 days (1.12.2026 at 23:59)" | F5 |
| Bulk registration | Phone | One card per member; the selected count and submit button stay visible | F5 |
| Bulk registration | Result | "10 registered, 1 waitlisted, 1 failed", failed row with the reason | F5 |
| Excel upload | Report | Rows with ✓, warnings or errors ("Row 7: Venla Tuominen is not a confirmed member of Tampereen Judo"). "Register the 28 valid rows" | F5 |
| Club entries | Normal | The club's entries in the competition by category, with status; "Download Excel" | F5 |
| Kata registration | Partner not covered | "Pinja's family will be asked to confirm. The pair takes a place when they confirm." | F4 |
| Kata confirmation | Request | "Aino Koskinen wants to enter kata with Pinja in Savon Kata 2027. Confirm / Decline" | F4 |
| Team registration | Normal | Team name, members chosen from the club's members, "add later" allowed | F5 |
| Team | Member's family | "Elias is in Tampereen Judo team 1. Take him off the team" | F4 |

## 6. Business rules

### Bulk registration

| ID | Rule | Source |
|---|---|---|
| `BR-REG-201` | A Club Representative registers members of their club in one batch: the list shows confirmed members who haven't blocked the club, each with the proposal (BR-REG-008); members already entered, members with a requested membership and members who blocked the club are shown but cannot be selected. Each row is checked and saved separately (api/conventions.md §8); eligibility warnings are accepted per row | §4.4, §2.4, F5 |
| `BR-REG-202` | The Excel template for a competition and club has one row per competitor with first name, last name, date of birth, category, weight class and the competition's extra fields; categories and weight classes are drop-down lists. With `prefill=previous` it lists the club's confirmed members who competed in the last three calendar years, with their proposals | §4.4 |
| `BR-REG-203` | An uploaded file is checked row by row and nothing is registered until the representative confirms the preview. Each row must match a confirmed member of the club by normalized name and date of birth; other rows are errors ("add them as members first"). Rows are also checked for a known category and weight class, required extra fields, duplicates within the file and existing entries. Eligibility issues are warnings | §4.4 |
| `BR-REG-204` | An upload is at most 1 MB and 500 rows. The file and its report are deleted 24 hours after upload | §4.4, §7 Privacy by Design |
| `BR-REG-205` | A Club Representative sees and exports the club's entries in a competition: entries for the club that are in their `club` scope, with status, category, weight class, licence status and contacts of entries they may see (authorization.md §8). Other clubs' entries are not included | §4.4, §2.7 |

### Kata pairs

| ID | Rule | Source |
|---|---|---|
| `BR-REG-211` | A kata entry is in a kata category and has two different persons. The athletes may be from different clubs; the entry's club is the registrant's participant's. Grade is taken per athlete from their Person | §4.5, Q25, Q26 (working assumptions) |
| `BR-REG-212` | The registrant must be able to register at least one athlete of the pair. If they can register both, the entry follows BR-REG-013 at once. Otherwise it is `pending_confirmation`, takes no place, and the other athlete's side (anyone with `register` for them) receives NTF-REG-201. Confirming applies BR-REG-013 at that moment; declining withdraws it with `partner_declined`. A pending entry still pending when registration closes is withdrawn with `not_confirmed` | §4.5, Q25 (working assumption) |
| `BR-REG-213` | Either athlete's side may change or withdraw the pair under the registrant-side rules (BR-REG-017, BR-REG-019). The partner can be changed only to a person the editor may register; otherwise the pair is withdrawn and entered again | §4.5 |

### Teams

| ID | Rule | Source |
|---|---|---|
| `BR-REG-221` | A team entry is in a team category, with a team name unique in the category and a club. It is registered by a Club Representative of that club, a Competition Manager or an Administrator. Athletes and guardians don't register teams | §4.6, Q27 (working assumption) |
| `BR-REG-222` | Members are confirmed members of the team's club who haven't blocked it. The club's representatives may add and remove members, and rename or withdraw the team, until `changes_allowed_until`; staff any time. A team may be registered before its members are known | §4.6, Q27 (working assumption) |
| `BR-REG-223` | A member, or someone who may register them, sees the team entry and may take that member off the team (`leaveTeam`) but cannot change or withdraw the team itself | §2.6, §4.6 |

## 7. Acceptance criteria

People, clubs and competitions from [sample-data.md](../sample-data.md). "Today" is 22.11.2026. "Savon Kata 2027" and "Tampereen Joukkuejudo 2027" are made-up kata and team competitions, published and open.

### `AC-REG-201` — In-browser bulk registration

Verifies: `BR-REG-201`

```gherkin
When Mikko Rantanen opens bulk registration for Tampereen Talvijudo 2026
Then he sees Tampereen Judo's members with proposals: Onni Heikkinen P11 -34, Niilo Hakala P18 -66
And Sofia Lindqvist marked "already registered", Topias Räsänen "membership waiting", Saga Berg "blocked"
When he selects 12 members, including Kasper Ojala in M21 without accepting the warning
Then 11 entries are created and Kasper's row fails with "eligibility_warning"
And Mikko receives one summary
```

### `AC-REG-202` — Pre-filled template

Verifies: `BR-REG-202`

```gherkin
Given Lauri Peltonen is a confirmed member of Tampereen Judo and competed in Savon Judo 2026
When Mikko downloads the template with prefill=previous
Then Lauri is a row with category M and weight class -81
And the category column offers the competition's category codes
```

### `AC-REG-203` — Excel upload with errors

Verifies: `BR-REG-203`, `BR-REG-204`

```gherkin
Given Mikko uploads a file with 30 rows, where row 7 is a person who is not a member and row 12 repeats row 3
When the preview is ready
Then rows 7 and 12 are errors and 28 rows are ready
And no entry exists yet
When Mikko confirms the 28 rows
Then 28 entries are created
And 24 hours later the upload and its report are gone
```

### `AC-REG-204` — Club entries summary

Verifies: `BR-REG-205`

```gherkin
When Mikko opens Tampereen Judo's entries in Tampereen Talvijudo 2026
Then he sees the entries of Tampereen Judo's members, including ones their guardians made
And not Eetu Lehtinen (Vantaan Jukara)
And not Saga Berg's entry, because she has blocked the club
```

### `AC-REG-205` — Kata pair with a partner from another family

Verifies: `BR-REG-211`, `BR-REG-212`

```gherkin
Given Aino Koskinen and Pinja Kallio (Lahden JS) are both 15, and Aino can't register Pinja
When Aino registers the pair in Savon Kata 2027
Then the entry is pending_confirmation and takes no place
And Pinja's guardian receives NTF-REG-201
When the guardian confirms
Then the entry is registered with clubs Seinäjoen JS and Lahden JS on the participants
```

### `AC-REG-206` — Unconfirmed pair

Verifies: `BR-REG-212`

```gherkin
Given a kata entry is pending when registration of Savon Kata 2027 closes
When the job runs after registration closes
Then it is withdrawn with reason "not_confirmed" and the registrant side is told
```

### `AC-REG-207` — Changing the partner

Verifies: `BR-REG-213`

```gherkin
Given Sanna registered Eetu and Iida Lehtinen as a kata pair
When Sanna changes the partner to Elias Salonen, whom she can't register
Then the request is denied with 403
```

### `AC-REG-208` — Team registration

Verifies: `BR-REG-221`, `BR-REG-222`

```gherkin
When Mikko registers "Tampereen Judo 1" for Tampereen Joukkuejudo 2027 with no members
Then the team is registered and counts as one entry
When he adds Niilo Hakala and Aatu Mattila
Then they are members
When he tries to add Eetu Lehtinen
Then the request is denied with 422 "not_a_club_member"
When Sanna tries to register a team
Then the request is denied with 403
```

### `AC-REG-209` — A member's family

Verifies: `BR-REG-223`

```gherkin
Given Elias Salonen is a member of "Tampereen Judo 1"
When his guardian takes him off the team
Then the team stays registered without Elias
When the guardian tries to withdraw the team
Then the request is denied with 403
```

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-REG-201` | A kata pair waits for the partner's confirmation | The partner (if they have an account) and, for a minor, their guardians |
| `NTF-REG-202` | A pending kata pair was declined or not confirmed | The registrant side of the pair |

Team and bulk entries send NTF-REG-001 (one summary per batch) and NTF-REG-003 like any entry.

## 9. Audit, privacy and logging

**Audit entries** (§2.8): every entry created from a batch or upload (one entry each, with the batch's idempotency key), kata confirmed or declined, team members added, removed or leaving.

**Personal data:** Excel uploads and reports (deleted after 24 hours), the template pre-filled with members' names and birth dates, the club export. Files are sent with `no-store` and never cached.

**Never logged:** file contents, row values. Upload logs carry the upload ID, row counts and error codes.

## 10. Edge cases

- **Excel with Finnish letters or dates as text:** dates are read as D.M.YYYY text (leading zeros accepted) or as Excel dates; names are compared after normalization.
- **A member blocks the club between preview and confirm:** that row fails at confirm with 404.
- **Representative of several clubs:** the club is chosen first; one batch is for one club.
- **Kata partner turns out to be the same person:** 422.
- **Team member leaves the club:** they stay on the team until removed; the organizers see the flag `not_a_club_member`.
- **Kata confirmation after registration closed:** too late; the entry is withdrawn as not confirmed.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q24 — Kata and team rules as individuals (open) | Yes; one entry each | BR-REG-212, BR-REG-221 |
| Q25 — Who registers a kata pair (open) | Registrant covers both, or the partner's side confirms; clubs may differ | BR-REG-211, BR-REG-212 |
| Q26 — Kata categories (open) | Ordinary categories; grade per athlete | BR-REG-211 |
| Q27 — Team composition (open) | Name, club, members from the club, editable until changes close | BR-REG-221, BR-REG-222 |
