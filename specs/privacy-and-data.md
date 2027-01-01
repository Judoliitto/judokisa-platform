# Privacy and data

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `PRV` |
| **Requirements** | [§2.8](requirements/2-roles-and-permissions.md#28-audit-log), [§4.14 Privacy & GDPR](requirements/4.14-accounts-and-sign-in.md), [§4.17](requirements/4.17-competitor-record.md), [§7 Privacy by Design, Monitoring, Data Integrity](requirements/7-non-functional.md) |
| **Depends on** | [domain-model.md](domain-model.md), [authorization.md](authorization.md), [architecture.md](architecture.md) |
| **Last updated** | 30.12.2026 |

What personal data Judokisa holds, how long it is kept, how people get it out or erased, what the audit log records, and what may appear in logs. Feature specs refer here for retention, erasure and logging instead of defining their own.

## 1. Goal

Most people in Judokisa are children. The system keeps only the personal data it needs, removes it on schedule, lets people (or their guardians) export and erase it, and never leaks it through logs, test data or third parties. These rules are input to the DPIA (§7, Q30) and are enforced in code, not by convention.

## 2. Scope

**In scope**
- Inventory of personal data and who sees it (summary; fields in domain-model.md)
- Retention schedule and the jobs that enforce it
- Data export and erasure (GDPR rights)
- Records of authorizations
- Audit log content, protection and retention
- Logging, error reporting and metrics rules
- Usage analytics
- Third parties, cookies and environments

**Out of scope**
- Who may read which fields — [authorization.md §8](authorization.md#8-read-visibility-of-personal-data)
- Legal basis and the privacy notice text — federation's DPO (Q11); the system shows the notice and records the version
- Backups and restore procedure — `operations.md` (their retention is listed here)

## 3. Personal data inventory

| Category | Where (domain-model.md) | Public? | Notes |
|---|---|---|---|
| Identity | Person: name, date of birth, gender, nationality, grade | Name, club, nationality (§4.14); on competitor lists also grade and year of birth (Q130); the belt of a chosen avatar shows the current grade (`BR-REC-022`) | The full date of birth is never public |
| Contact | Person: phone, email, postal address; Account notification email | No | Visible per authorization.md §8 (Q48) |
| Profile picture | Person `profile_picture_key`, File storage | Yes (if set) | Resized, metadata stripped (§3) |
| Relationships | Delegation, ClubMembership, ClubRepresentative, PersonClubBlock | No | |
| Competition participation | Entry, EntryParticipant | Competitor lists: name, club, nationality, category, grade, year of birth (Q130) | Entry contact email/phone are erased after 3 months |
| Results | Match, Placement, ResultsUpload files | Yes, as sporting history | Kept indefinitely (§7); see Q13 for erasure |
| Referee data | Licence level and history, availability, RefereeInvitation incl. response note | No (referee lists in a competition: name only) | |
| Sign-in | IdentityLink, identity-service user | No | The identity service holds email and passkeys |
| Devices and messages | PushSubscription, OutboundMessage recipient | No | |
| Requests and reviews | ResultReport, PictureReport, ReviewItem, GdprRequest | No | |
| Audit | AuditEntry before/after values | No (Administrators) | May contain any of the above |

Every PD field is marked in domain-model.md. A new PD field must be added there, to the export (section 5.1), to erasure (section 5.2) and to the retention table (section 4) in the same change.

## 4. Retention schedule

| Data | Kept until | Then | Source |
|---|---|---|---|
| Entry contact email and phone, entry extra field values | 3 months after the competition's `ends_on` | Fields cleared | §4.14, Q12, features/registration.md |
| Bulk registration uploads and their reports | 24 hours after upload | Deleted | features/registration-bulk-kata-team.md BR-REG-204 |
| Competitions, entries (without contacts), results, ResultsUpload files | Indefinitely | — | §7 Data Integrity |
| ClaimInvitation email | The invitation is accepted, expires or is revoked | Field cleared | domain-model.md |
| Name typed in a guardian request | The request is approved or cancelled, or 30 days after it was rejected or expired | Fields cleared | features/delegations.md |
| ActionToken | 90 days after expiry or revocation | Row deleted (only a hash was stored) | Q49 |
| OutboundMessage recipient email | 30 days after it was sent, dropped or given up; at the latest 30 days after it was stored if it was never tried | Field cleared; delivery status kept | domain-model.md, Q49 |
| PushSubscription | Push fails permanently, the user turns push off, or the account is erased | Row deleted | domain-model.md |
| GDPR export file | 7 days after it is ready | File deleted | Q49 |
| Resolved PictureReport, ResultReport, ReviewItem | 1 year after resolution | Reporter and free-text fields cleared | Q49 |
| Audit entries | 2 years | Row deleted | Q9 |
| Application logs, access logs, error reports | 30 days | Deleted by the log service | §7, architecture.md §6 |
| Database backups | 30 days | Expire | §7 Availability |
| Inactive accounts and persons | No automatic removal in the first version | — | Q49 |

**Backups and erasure:** erased data can remain in backups until they expire (30 days). A restore re-runs the erasure of every completed GdprRequest and the retention jobs before the system is reopened (`operations.md`).

### 4.1 Retention jobs

- One job in the nightly run ([ADR-0011](adr/0011-scheduled-jobs.md)) applies every row of the table above whose deadline has passed. The `family` job does it for the ClaimInvitation email and the name typed in a guardian request.
- It works in batches of at most 500 rows per transaction, is idempotent and safe to re-run (ADR-0011).
- It writes one audit entry per batch with counts per data type, in the same transaction as the batch (`BR-PRV-008`) — never the erased values. The entry is about the run (`job_run`), so the entries of one run share its ID.
- A failed run alerts the operator (§7 Monitoring); the next run catches up.
- Clearing a field sets it to null; the row and its status stay (no hard deletes, domain-model.md §1).
- The `retention` job has its own database role, apart from the API's (section 7.1).
- **Built so far:** the job clears message addresses and deletes old request counters (`apps/api/src/jobs/retention.ts`), and the `family` job does its part. The other rows of the table above, also the deletion of audit entries after 2 years, aren't built. Locally every job connects as the owner of the tables, and on AWS no job runs yet (#214).

## 5. GDPR rights

### 5.1 Data export

| | |
|---|---|
| **Who may request** | The person for themselves (if they have a login); a guardian for a person under 18 they are guardian of (§4.14). A guardian's export of a child is a separate export from their own |
| **Contents** | The Person record; memberships; delegations in both directions (the other party's name only); entries with their contact details while not yet erased; results; referee data and invitations; follows; notification settings; GDPR requests; audit entries **about** the person, with other people's personal data and the text of an Administrator's check notes (Q216) removed |
| **Not included** | Other people's contact details; internal review notes about duplicates; identity-service secrets (passkeys) |
| **Format** | A zip with one JSON file per category and a README in Finnish and English describing the fields |
| **Delivery** | Prepared in the background; the requester is notified and downloads it signed in; the file is deleted after 7 days |
| **Limits** | One open export per person at a time |

### 5.2 Erasure

A deletion request creates a GdprRequest. An Administrator checks it (identity, open registrations, legal holds) and executes it within one month of the request (GDPR art. 12). The Administrator cannot change what erasure removes — only run it or reject the request with a reason sent to the requester.

**Who may request:** the person for themselves if 18 or older; a guardian for a person under 18; an athlete aged 13–17 for themselves, with the request shown to their guardians (Q50).

**What erasure does:**

| Data | Effect |
|---|---|
| Person: date of birth, gender, phone, email, postal address, picture, defaults, SuomiSport IDs, area | Cleared; `erased_at` set |
| Person: first and last name, club history, grade at each competition | Kept as sporting history (Q13 working assumption); the public competitor page is hidden |
| Account | Deactivated; notification email cleared; identity-service user and IdentityLinks deleted, so the person cannot sign in with the old account |
| Delegations to and from the person | Ended (status `revoked`, reason `erased`); the name typed in a guardian request cleared |
| Upcoming entries (competition not yet started) | Withdrawn; contact details cleared |
| Past entries | Contact details cleared; entries kept |
| Referee invitations | Response notes cleared; invitations kept for competition history |
| Follows, push subscriptions, notification preferences | Deleted |
| OutboundMessage, ResultReport, PictureReport, ReviewItem rows about or by the person | Personal fields cleared |
| Audit entries | Personal values of the person in `before`/`after` replaced with `"[erased]"`, also an Administrator's check note about a guardian link or an invitation of theirs (features/admin-tasks.md §9); actor and record IDs kept |
| Results and ResultsUpload files | Unchanged (Q13) |

Erasure is final; a person who returns later is a new Person. It is idempotent: running it again changes nothing.

**How it runs** (working assumption, [Q219](open-questions.md)): the API records the Administrator's decision and blocks sign-in at once. A job with the retention role (section 7.1) then erases the data, at the latest in the next nightly run. The API itself can't change audit entries. Erasure isn't built yet (slice 9d).

### 5.3 Other rights

- **Rectification:** through profile editing (authorization.md §6), or by an Administrator.
- **Objection to SuomiSport sync:** the `gdpr_no_sync` flag (§4.14); meaningful once the sync exists.
- **Restriction of processing:** handled manually by an Administrator (blacklist and deactivation); no separate feature in the first version.

## 6. Records of authorizations

§4.14 asks the system to record "who gave them, when, for whom, and to what".

| What | Recorded in |
|---|---|
| Delegation requested, approved (with verification method), rejected, revoked, expired | Delegation row plus AuditEntry |
| Club membership confirmed; Club Representative approved | Row plus AuditEntry |
| Club representatives blocked or unblocked | PersonClubBlock plus AuditEntry |
| Guardian invite and identity claim | ClaimInvitation, ReviewItem plus AuditEntry |
| Privacy notice shown at sign-up | Account `privacy_notice_version` (the version shown; not consent, Q11) |
| App approvals ("Sign in with Judokisa", later) | AppGrant (reserved) plus AuditEntry |

## 7. Audit log

- **What is recorded:** the events listed in §2.8. Each feature spec names its audited events in its section 9.
- **Shape:** AuditEntry (domain-model.md §8): when, acting account, acting app, on whose behalf and via which relationship, action, record type and ID, before and after values of changed fields, verification method.
- **Append-only:** the application never updates or deletes audit rows except the retention job (section 4) and erasure redaction (section 5.2). Section 7.1 says which database role may do it.
- **Same transaction:** an audited change and its audit entry are written in the same transaction; if the audit write fails, the change fails.
- **Who reads it:** Administrators only (`audit_log.view`). Exports of the audit log are themselves audited.
- **Retention:** 2 years (Q9).

### 7.1 Database roles and the audit table

| Database role | Used by | Rights to `audit_entries` |
|---|---|---|
| `judokisa_api` | The API | Insert and select. **Never update or delete** (`packages/db/src/roles.ts`, covered by a test) |
| Retention role | The `retention` job, and erasure (Q219) | Insert, select, update and delete. The only role of the application that may change or delete audit entries |
| `admin`, the owner of the tables | Migrations and the setup of roles. No part of the running application | All, as the owner |

- Retention has roles and jobs of its own, so that it doesn't use the public API's role (Markus, 30.12.2026, #941). A fault in the API then can't change the audit log.
- **Not built yet:** only `judokisa_api` exists. The retention role is made with the AWS part of the jobs (#214). It gets only the rights that the retention schedule and erasure need, and Markus approves them.

## 8. Logs, errors and metrics

AGENTS.md hard rule 2 in practice.

| Rule | How it is enforced |
|---|---|
| Logs contain record IDs, action IDs, reason codes, durations and counts — nothing else about people | A logging helper that accepts only IDs and primitive values; passing a domain object or free text from a request fails a lint rule and a unit test |
| Never logged: names, emails, phone numbers, dates of birth, addresses, tokens, codes, request bodies, query strings, uploaded file contents | Access logs are configured without query strings and request bodies |
| IP addresses are not written to application logs | Rate limiting uses them in memory; access logs keep them at most 30 days |
| Error reports carry the error type, stack location and record IDs; no request data | Errors are reported to CloudWatch in the EU region; no third-party error service in the first version |
| Metrics and traces carry no personal data | Same helper; trace attributes are IDs only |
| Log retention 30 days | Set in infrastructure code; CI checks no log group has a longer or unlimited retention |

## 9. Third parties

| Service | Personal data it receives | Notes |
|---|---|---|
| AWS (all services, eu-north-1, backups in a second EU region; AWS Budgets is global and keeps the cost alert's receiver address) | Everything | Data processing agreement through AWS terms (§7) |
| Amazon Cognito | Email, sign-in methods | ADR-0004 |
| Google, Apple, Microsoft sign-in | Only that the user chose to sign in with them; Judokisa receives their email and name | Separate controllers for their own sign-in |
| Email delivery (Amazon SES, EU) | Recipient address, message content | |
| Browser push services (Google, Apple, Mozilla) | Encrypted payload; the service cannot read it | Payload kept short; no date of birth or contact data |
| YouTube, Vimeo | Viewer's IP and cookies, but only after the viewer starts the video | Embeds load only on click (Q51) |

No advertising services. The analytics tool (section 9.1) is added to this table when its ADR is accepted.

### 9.1 Usage analytics

Levels from §7 Usage Analytics; each adds to the previous one.

| Level | When | Collected | Where |
|---|---|---|---|
| 0 — Server metrics | Launch | Request counts per route pattern and operation, errors, latency, daily counts of business events (registrations, sign-ins), browser and device family | CloudWatch metrics and log queries; database counts |
| 1 — Cookie-less page analytics | Beta | Page views per route pattern, daily unique visitors (counted with a daily-rotating, non-reversible hash, not stored on the device), referrer domain, device type, country, language, Core Web Vitals | Tool chosen in ADR-0009 |
| 2 — Product events and funnels | Later | Named events from an approved list, each with a fixed set of allowed values | Same tool |
| Per-user analytics | Never | — | — |

Rules for every level:
- **No personal data, no record IDs:** paths are reported as route patterns (`/competitions/:id/results`), query strings are dropped, and event values come from fixed lists (e.g. `sign_in_method: google`), never free text, names or IDs.
- **No cookies or browser storage** for analytics; no cross-day or cross-site recognition of a visitor.
- **No events** on sign-in, GDPR or admin pages — page views only.
- **EU/EEA only;** reports are aggregate; raw analytics data is kept at most 24 months (or the tool's shorter default).
- **The event list is specified** (`features/analytics.md`, created at level 2); adding an event is a reviewed spec change.
- A test checks that analytics payloads contain no UUIDs, email addresses or digits-only strings longer than 4 characters.

## 10. Cookies and browser storage

- Only what the service needs to work: the sign-in session and saved preferences (language, the last chosen view of a bracket, followed competitors for visitors).
- `judokisa-changed` is a strictly functional first-party marker: it holds only the time of the person's latest change, no identifier, and lives for 6 minutes ([api/conventions.md §10](api/conventions.md#10-caching)).
- `judokisa.fonts` in the browser's local storage is strictly functional too: it says only that this browser has loaded the site's fonts ([design-system.md §4.2](design-system.md#42-typefaces-and-scale)). It is never sent.
- No tracking cookies and no analytics storage (section 9.1), so no consent banner is needed — provided video embeds load only on click (Q51).
- Followed competitors of visitors who are not signed in stay in the browser's storage only (§4.18).

## 11. Public data and search engines

- Public pages show a competitor's full name, club and category — also for minors (Q14) — never the full date of birth or contact details.
- A competition's competitor list also shows grade and year of birth, for minors too. This is a **working assumption** that needs a privacy check before launch (Q130).
- A hidden competitor page (§4.17) is not shown; the person's name still appears in competition results.
- Competition and result pages may be indexed by search engines. Individual competitor pages carry `noindex` (Q52), and so do the class pages of results, which show matches (Q159).

## 12. Environments and test data

- Production data exists only in production and its backups.
- Staging, preview and local environments use data generated from [sample-data.md](sample-data.md) only (AGENTS.md hard rule 3). Copies of production, even anonymized, are not used: anonymising children's data reliably is hard and a copy of production is the most likely leak (§7 Monitoring & Operations).
- A backup is restored only into production or into an isolated restore-test environment that is deleted after the quarterly test (§7).

## 13. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-PRV-001` | Entry contact email and phone are cleared 3 months after the competition ends | §4.14, Q12 |
| `BR-PRV-002` | Every retention deadline in section 4 is applied by the nightly job; a missed run catches up on the next | §7 |
| `BR-PRV-003` | A person can export their data, and a guardian a child's data, in machine-readable form | §4.14 |
| `BR-PRV-004` | An export contains no other person's contact details | §4.14, Q48 |
| `BR-PRV-005` | Erasure clears the fields in section 5.2, keeps name and results as sporting history, and is idempotent | §4.14, Q13 |
| `BR-PRV-006` | An erased account cannot sign in, and its identity-service user is deleted | §4.14, ADR-0004 |
| `BR-PRV-007` | Erasure replaces the person's values in audit entries with `[erased]` | §2.8, §4.14 |
| `BR-PRV-008` | An audited change and its audit entry are written in one transaction | §2.8 |
| `BR-PRV-009` | Audit entries are never changed except by retention and erasure redaction | §2.8 |
| `BR-PRV-010` | Logs, metrics, traces and error reports contain no personal data | Hard rule 2, §7 |
| `BR-PRV-011` | Log retention is at most 30 days | §7 |
| `BR-PRV-012` | Non-production environments contain only sample data | Hard rule 3 |
| `BR-PRV-013` | Video embeds load only after the viewer starts them | Q51 |
| `BR-PRV-014` | Competitor pages are not indexed by search engines | Q52 |
| `BR-PRV-015` | Erasure requests are executed by an Administrator within one month | GDPR art. 12 |
| `BR-PRV-016` | Analytics never contains personal data or record identifiers, and uses no cookies or browser storage | §7 Usage Analytics |
| `BR-PRV-017` | Only events on the approved list are sent; sign-in, GDPR and admin pages send page views only | §7 Usage Analytics |

## 14. Acceptance criteria

People and competitions from [sample-data.md](sample-data.md).

### `AC-PRV-001` — Entry contacts are erased after 3 months
Verifies: `BR-PRV-001`, `BR-PRV-002`
```gherkin
Given Sanna Lehtinen registered Eetu Lehtinen for Tampereen Talvijudo 2026 (ends 12.12.2026)
When the nightly job runs on 13.3.2027
Then the entry's contact email and phone are empty
And the entry, its status and Eetu's result remain
And one audit entry records the number of cleared entries, without the values
```

### `AC-PRV-002` — Guardian exports a child's data
Verifies: `BR-PRV-003`, `BR-PRV-004`
```gherkin
Given Sanna Lehtinen is guardian of Iida Lehtinen
And Iida has an active coach delegation to Mikko Rantanen
When Sanna requests an export of Iida's data
Then Sanna can download a zip with Iida's profile, entries, results and delegations
And Mikko Rantanen's coach delegation appears with his name but not his phone or email
```

### `AC-PRV-003` — Erasure keeps sporting history
Verifies: `BR-PRV-005`, `BR-PRV-006`, `BR-PRV-007`
```gherkin
Given Aino Koskinen is 18 or older and asks for deletion
When an Administrator executes the request
Then her date of birth, phone, email, address and picture are empty
And she can no longer sign in
And her name still appears in the results of Savon Judo 2026
And her public competitor page is hidden
And audit entries about her show "[erased]" in place of her personal values
When the erasure is run again
Then nothing changes
```

### `AC-PRV-004` — Upcoming entries are withdrawn on erasure
Verifies: `BR-PRV-005`
```gherkin
Given Iida Lehtinen is registered for Pohjoisen Judokisat 2027
When Sanna Lehtinen's deletion request for Iida is executed
Then the entry is withdrawn and its contact details are empty
```

### `AC-PRV-005` — Logs carry no personal data
Verifies: `BR-PRV-010`
```gherkin
Given the logging helper
When code passes it a Person object, an email address or a request body
Then the build fails the lint rule, or the unit test fails
When a registration request for Eetu Lehtinen is processed
Then the request's log lines contain only IDs, the action ID and the outcome
```

### `AC-PRV-006` — Audit entry shares the transaction
Verifies: `BR-PRV-008`
```gherkin
Given writing the audit entry fails
When Leena Virtanen changes the venue of Espoon Kevätjudo 2027
Then the request fails and the venue is unchanged
```

### `AC-PRV-007` — Log retention is checked
Verifies: `BR-PRV-011`
```gherkin
Given the infrastructure code
When CI runs
Then it fails if any log group has no retention or more than 30 days
```

### `AC-PRV-008` — Video loads on click
Verifies: `BR-PRV-013`
```gherkin
Given a visitor opens the video page of Lahden Marraskuun Judo 2026
Then no request is made to YouTube or Vimeo
When the visitor starts tatami 1's stream
Then the embed loads
```

### `AC-PRV-009` — Analytics carries no identifiers
Verifies: `BR-PRV-016`, `BR-PRV-017`
```gherkin
Given level 1 analytics is enabled
When a visitor opens Aino Koskinen's public competitor page
Then the analytics page view is reported as "/persons/:id"
And no cookie or browser storage entry is created for analytics
When Sanna Lehtinen opens the data export page
Then only a page view is sent, with no events
```

## 15. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-PRV-001` | Data export is ready | The requester |
| `NTF-PRV-002` | Deletion request received; for a 13–17-year-old's own request, also their guardians | The requester; guardians |
| `NTF-PRV-003` | Deletion request executed or rejected (with reason) | The requester (to the last known email, before it is cleared) |

Defined in full in `features/notifications.md`.

## 16. Edge cases

- **Erasure of a guardian:** their children lose that guardian; if it was the only guardian of a child under 13 with no login, the child keeps the Person and history but nobody can register them until a new guardian is verified.
- **Erasure of competition staff or a referee mid-season:** staff assignments end; past invitations stay with the name as competition history.
- **Erasure while results are pending:** results uploaded later still match by person ID; the name is kept (Q13).
- **Merged persons:** erasure of the kept person also covers the merged-away record.
- **Missing date of birth:** nothing to clear; the rest of erasure applies.
- **Restore from backup:** completed erasures and retention are re-applied before reopening (section 4).

## 17. Open questions

Q49–Q52 were answered as proposed; sections 4, 5.2, 9, 10 and 11 build those answers.


| Question | Working assumption built | Affects |
|---|---|---|
| Q9 — Audit retention | 2 years | Section 4, 7 |
| Q11 — Legal basis | Guardian links are authorization, not consent; privacy notice version recorded | Section 6 |
| Q13 — Names in results after deletion | Kept; public competitor page hidden | Section 5.2 |
| Q30 — Number of persons and share of minors | Several thousand, mostly minors (DPIA input) | Section 1 |
| Q39 — Outside apps' data protection role | Terms of use and approval before personal data is available | Section 9 |
