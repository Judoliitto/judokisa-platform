# Administration: users and roles

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `ADM` |
| **Requirements** | [§2.2](../requirements/2-roles-and-permissions.md#22-federation-roles), [§2.7](../requirements/2-roles-and-permissions.md#27-permission-matrix) user rows, [§2.8](../requirements/2-roles-and-permissions.md#28-audit-log), [§4.14](../requirements/4.14-accounts-and-sign-in.md), [§8](../requirements/8-screens.md) User management |
| **UX flows** | F10 (users and roles) |
| **Depends on** | [authorization.md](../authorization.md) §6–§10, [domain-model.md](../domain-model.md) §3 and §8, [features/identity-accounts.md](identity-accounts.md) (profile, blacklist, deactivation), [features/delegations.md](delegations.md), [privacy-and-data.md](../privacy-and-data.md) §7, [design-system.md](../design-system.md) §5.3 |
| **Last updated** | 2.1.2027 |

## 1. Goal

Let the federation's Administrators find a person, correct their details, decide who has a federation role, and shut an account out when needed. Today this needs a developer. Because an Administrator can open anybody's details, also children's, openings and changes leave a record.

## 2. Scope

**In scope** (slice 9a)
- Finding people, with or without a login
- A person's page for Administrators: details, login, roles, family links and change history
- Changing a person's details
- Granting and removing federation roles
- Deactivating, blacklisting and reactivating an account
- The command that makes the first Administrator

**Out of scope**
- The highlight of waiting tasks, deciding guardian requests, removing a guardian and inviting a person to their own login: slice 9b, [admin-tasks.md](admin-tasks.md)
- Changing a lost sign-in email (BR-ID-030): slice 9e
- Merging duplicate persons, identity claims and missing history (#560): slice 9c
- GDPR export and deletion requests, and the audit log of the whole system: slice 9d
- Creating a person from scratch (Markus, 28.12.2026)
- A second sign-in factor (Q40), which is decided before launch
- Clubs and Club Representatives: [clubs.md](clubs.md), parked. Result and picture reports, referee licences and the materials library: with their own features

## 3. Data

| Entity | Field / derived value | Notes |
|---|---|---|
| AccountRole | `granted_by_account_id`, `created_at` | Shown with the role. When the command made the first Administrator, `granted_by_account_id` is empty; for a role from the seed both are |
| Account | `blacklisted_at`, `blacklist_reason`, `deactivated_at` | The reason is personal data and is shown to Administrators only. Cleared on reactivation; it stays in the audit entry |
| Account | `last_sign_in_at` | Shown on the person's page |
| Derived: **active Administrator** | An account with the role `administrator` that is neither blacklisted nor deactivated | BR-ADM-010 |
| AuditEntry | New actions: `person_viewed`, `person_list_viewed`, `federation_role_granted`, `federation_role_removed`, `account_deactivated`, `account_blacklisted`, `account_reactivated` | Section 9 |

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `searchUsers` | `POST /users/search` | `user.manage` | No | Body: `q`, `role`, `accountStatus`, `hasLogin`, `cursor` (BR-ADM-001, BR-ADM-002). 50 to a page, by last name, first name and ID. The search text is never in the URL or in logs, and a cursor is bound to its search |
| `getUser` | `GET /users/{personId}` | `user.manage` | No | The person, the account, all their roles and their family links, and the children of BR-ADM-016. Has the person's `ETag` for `updatePerson`. Writes the audit entry of BR-ADM-004 |
| `listUserHistory` | `GET /users/{personId}/history` | `audit_log.view` | No | BR-ADM-014. Newest first, cursor pagination. Counts as opening the person (BR-ADM-004) |
| `grantFederationRole` | `POST /accounts/{accountId}/federation-roles` | `user.manage` | No | Body: `role`. A role already held changes nothing. 409 `account_not_active` (BR-ADM-009) |
| `removeFederationRole` | `POST /accounts/{accountId}/federation-roles/{role}/remove` | `user.manage` | No | A role that isn't held changes nothing. 409 `own_administrator_role`, 409 `last_administrator` |
| `deactivateAccount` | `POST /accounts/{accountId}/deactivate` | `user.manage` | No | 409 `own_account`, 409 `last_administrator` |
| `blacklistAccount` | `POST /accounts/{accountId}/blacklist` | `user.manage` | No | Body: `reason`, at most 1,000 characters. The same refusals as `deactivateAccount` |
| `reactivateAccount` | `POST /accounts/{accountId}/reactivate` | `user.manage` | No | Also takes an account off the blacklist |

A person's details are changed with the existing `updatePerson` (identity-accounts.md §4). No new permission action is needed. `GET` caching: `private`. The operations are added to `api/openapi.yaml` when they are built.

The five operations that change an account answer its ID, status and federation roles, without personal data. They take no `If-Match`: the later choice wins (section 10), and repeating one changes nothing and writes no audit entry.

## 5. UI states

The screens follow [design/admin-users-mockup.html](../design/admin-users-mockup.html). They are designed for a laptop first and work at 390 px. Addresses start with `/yllapito`.

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Web header | Administrator / anyone else | A tab "Ylläpito" after Omat, active on every admin page / no tab (BR-ADM-017) | F10 |
| Valikko (phone) | Administrator / anyone else | "Ylläpito" as a group of its own at the top / nothing | F10 |
| Any admin page | Not an Administrator | The same "not found" page as for an unknown address | F10 |
| Users | Before a search | The search field, the filters and a short instruction. No people are listed. Under it, the federation roles with a short explanation of each (BR-ADM-031). One filter covers `accountStatus` and `hasLogin`, because a person without a login has no status | F10 |
| Users | Results | Name, birth year, club, login (none, active, deactivated, blacklisted) and federation roles. "Show more" when there are more | F10 |
| Users | No hits / error | "No users found", with a hint to check the spelling or the filters / an error with "try again" | F10 |
| Person | Normal | A notice that opening the page is recorded. Details, login, federation roles, competition and club roles, family and change history | F10 |
| Person | No login | Details, family and history. Login and roles say that a role needs a login | F10 |
| Person | Editing / conflict | The fields of `updatePerson` / "Someone else changed these details", with the choice to load the new ones | F10 |
| Person | Date of birth crosses 13 or 18 | A confirmation that says what changes (BR-ADM-006) | F10 |
| Person | Deactivated or blacklisted | The status and since when, and the reason for a blacklist. Roles can be removed but not granted, and the page says why. Who shut the account out is in the change history. A blacklisted account offers only taking it off the blacklist (Q207) | F10 |
| Person | Own page | Removing one's own Administrator role, deactivating and blacklisting are disabled, and the page says why | F10 |
| Grant or remove a role | Dialog | What the role allows. For Administrator, that it gives access to everything | F10 |
| Any of these dialogs | The API refuses | The dialog stays open and says why, for example that the account has been shut out meanwhile (with the choice to load the new details) or that it is the last Administrator's. A typed reason stays | F10 |
| Deactivate / blacklist / reactivate | Dialog | What happens. Blacklisting asks for a reason. Taking an account off the blacklist has its own text, with the same operation as reactivating | F10 |

## 6. Business rules

### Finding and opening people

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-001` | A search covers every Person, with or without an account, except those merged away or erased. The text matches a name (every word is found in the name, case and accents ignored) or is the exact sign-in or contact email | §4.14, §8 |
| `BR-ADM-002` | A search needs a text of at least two characters, a federation role, or the account status deactivated or blacklisted. "Has a login" only narrows another choice. So the whole register is never listed by default | §7 Privacy by Design |
| `BR-ADM-003` | A search result has only the name, birth year, club, login status and federation roles. Contact details, the full date of birth and the reason for a blacklist are only on the person's page | §7 Privacy by Design |
| `BR-ADM-004` | An audit entry records that an Administrator opened another person's page (`getUser`), or got a person's details in another way only because of the Administrator role, for example with `getPerson`. It says who opened whose details and when. No new entry is written when one by the same Administrator about the same person is less than an hour old. The hour counts from that entry, so repeated openings don't extend it. The API decides this, for every operation that returns the details (section 9). If a needed entry can't be written, the details are not returned. The limit never applies to changes: each one is recorded. Opening one's own details isn't recorded, nor is a guardian opening their child's profile in Omat | §2.8, Q186, Q196, Q206 |
| `BR-ADM-018` | Registrations follow BR-ADM-004, with the same one-hour limit. A single registration (`getEntry`, `updateEntry`, `withdrawEntry`, `promoteEntry`, `createEntries`) is recorded about each participant. A list is recorded once, not for each person: a competition's registrations (`listCompetitionEntries`) about the competition, and a club's members (`getRegistrationOptions` with `clubId`) or their registrations (`listMyEntries`) about the club. When `listMyEntries` answers for several clubs, there is one entry for each club that the caller represents and whose members' contact details came only from the Administrator role. Only details that the caller gets solely through the Administrator role count. So nothing is recorded for the competition's Competition Managers and Competition Responsibles, or for Club Representatives, guardians and people reading their own registrations, when that relationship already gives them everything returned. Public lists and browsing competitions aren't recorded | §2.8, Q195, authorization.md §8 |

### Changing details

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-005` | An Administrator may change every field that `updatePerson` offers, for anybody. An account's sign-in email is not one of them (BR-ID-024) | §2.7, authorization.md §8 |
| `BR-ADM-006` | Before an Administrator saves a date of birth that moves the person across 13 or 18 today, the page says what changes: at 18 guardians lose access at once; back under 18 their links count again if they are otherwise in force; under 13 the person can no longer manage their own helpers. Age rules follow the new date from the next request, with no way to keep the old rights. Upcoming entries stay as they are, and get the age flag if the category no longer fits (BR-REG-102); the page says so | Hard rule 4, BR-ID-025, BR-AUTH-008, Q189 |
| `BR-ADM-007` | An Administrator's change to another person's contact details is audit-logged by field name, without the values. Identity fields are logged with their values, as for everyone | §2.8, §7 Privacy by Design |

### Federation roles

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-008` | Only an Administrator grants and removes federation roles. A change takes effect from the account's next request | §2.2, BR-AUTH-003 |
| `BR-ADM-009` | A federation role is granted only to an active account. There is no age limit, but a role never changes the age and guardian rules for its holder's own record: a minor who is an Administrator still can't change their own identity fields, decide on their own guardians, or, under 13, manage their own helpers | §2.2, Q187, hard rule 4 |
| `BR-ADM-010` | There is always at least one active Administrator. Removing the role, deactivating and blacklisting are refused if they would leave none, also when two Administrators act on each other at the same moment | §2.2, Q184 |
| `BR-ADM-011` | An Administrator can't remove their own Administrator role, or deactivate or blacklist their own account | §2.2, Q184 |
| `BR-ADM-031` | The Users page explains each federation role in one or two sentences: what its holder may do, and for Maintainer also what they can't see. The list stays on the page during and after a search, below the results. It has every role that can be given and no others, with the same texts as on the person's page | §2.2 (Markus, 2.1.2027) |
| `BR-ADM-012` | A command makes the first Administrator of an environment. It is run by hand by somebody with approved access (operations.md §11). It asks for the sign-in email of an existing active account, and never prints or logs it. It refuses while there is an active Administrator. Its audit entry has no actor, and `via` is `command:first-administrator` | §2.2, Q185 |

### Account status and history

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-013` | Blacklisting needs a reason. What deactivating, blacklisting and reactivating do is in BR-ID-028 and BR-ID-029. The account keeps its roles, but they can't be used while it is shut out. The person is never shown the reason on the site | §4.14 |
| `BR-ADM-014` | A person's change history has the audit entries about the Person, their Account and its federation roles, and the delegations in which they are the subject. It doesn't list what the person has done to others | §2.8 |

### Extra care and navigation

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-015` | Before the Administrator role is granted, the Administrator types the person's name in the dialog. The other roles need only a confirmation | §2.2 (Markus, 28.12.2026) |
| `BR-ADM-016` | Before an account is deactivated or blacklisted, the page names each child for whom nobody could then sign in: the child has no active account, and no other guardian of theirs has one. It warns and doesn't prevent | §4.16 (Markus, 28.12.2026) |
| `BR-ADM-017` | The administration is a section of its own, "Ylläpito", apart from Omat. Every admin page belongs to it. The web header shows it as the last tab, and Valikko as its own group, to those who may open at least one page in it; in slice 9a that is Administrators. When it has more than one view, they are in a sub navigation under the header | §8, Q190, design-system.md §5.3 |

## 7. Acceptance criteria

People from sample-data.md. Kaisa Nieminen is the only Administrator, unless a criterion says otherwise. "Today" is 22.11.2026.

### `AC-ADM-001` — Finding people with and without a login
Verifies: `BR-ADM-001`, `BR-ADM-003`
```gherkin
When Kaisa searches for "lehtinen"
Then she finds Sanna, Iida and Eetu Lehtinen
And Eetu is shown without a login
And the answer has birth years, but no full date of birth, email or phone number
When she searches for "sanna.lehtinen@example.com"
Then she finds only Sanna
```

### `AC-ADM-002` — The register is not listed by default
Verifies: `BR-ADM-002`
```gherkin
When Kaisa searches with no text and no filter, or only with "no login"
Then the answer is 422 and lists nobody
When she searches with the role Maintainer and no text
Then she finds Ville Mattila
```

### `AC-ADM-031` — The Users page explains the roles
Verifies: `BR-ADM-031`
```gherkin
When Kaisa opens the Users page
Then she sees Administrator, Commission, Competition Organizer and Maintainer, each with a short explanation
And Coordinator, Course Instructor and Content Editor aren't there, nor in the role filter
When she searches for "lehtinen"
Then the explanations are still on the page, below the results
When she opens Sanna Lehtinen's page
Then the same four roles have the same explanations there
```

### `AC-ADM-003` — Only Administrators
Verifies: `BR-ADM-008`
```gherkin
Given Antti Salo (Commission) and Ville Mattila (Maintainer)
When each of them calls the operations of section 4
Then every answer is 403, the same for an existing and an unknown ID
And none of them sees "Ylläpito" in the header or in Valikko
```

### `AC-ADM-004` — Opening a person's details is recorded
Verifies: `BR-ADM-004`
```gherkin
When Kaisa opens Eetu Lehtinen's page
Then an audit entry says that Kaisa's account opened Eetu's details, and when
When she reads the same person with getPerson
Then no new entry is written
When she corrects Eetu's date of birth 50 minutes after the first opening, and the page reads him again
Then the change is recorded, but no new opening
When she opens the page an hour after the first opening
Then a second opening is recorded
When another Administrator opens Eetu's page, or Kaisa opens Iida's
Then that is recorded too
When a needed audit entry can't be written
Then the answer is an error without the person's details
```

### `AC-ADM-005` — An Administrator who is also a guardian
Verifies: `BR-ADM-004`
```gherkin
Given Sanna Lehtinen has also been made an Administrator
When she opens the profile of Eetu, whose guardian she is, in Omat
Then no "person_viewed" entry is written
When she opens Eetu's page in the administration
Then one is written
When she opens her own page there
Then none is written
```

### `AC-ADM-006` — Correcting contact details
Verifies: `BR-ADM-005`, `BR-ADM-007`
```gherkin
When Kaisa changes Jari Mäkelä's phone number
Then it is saved, and Jari sees it in his profile
And the audit entry says that Kaisa changed the field "phone", without the old or the new number
When she tries to change Jari's sign-in email with updatePerson
Then the answer is 403 "forbidden", with an issue "account_email" for the field "email"
```

### `AC-ADM-007` — A date of birth that ends guardian rights
Verifies: `BR-ADM-006`
```gherkin
Given Sanna is the guardian of Iida Lehtinen (14)
When Kaisa enters a date of birth that makes Iida 18 today
Then the page says that Iida's guardians lose access and that her upcoming entries stay, and asks for confirmation
When she confirms
Then Sanna's next request for Iida's profile answers 404
And Iida's upcoming entries are unchanged, and those whose category no longer fits have the flag "age"
```

### `AC-ADM-008` — A role works from the next request
Verifies: `BR-ADM-008`
```gherkin
Given Jari Mäkelä is signed in, and has no federation role and no role in any competition
When Kaisa gives him the role Commission
Then Jari can create a competition without signing in again
And the audit entry says who gave which role to whom
When Kaisa removes the role
Then Jari's next attempt to create a competition is refused
```

### `AC-ADM-009` — Roles for anyone with a login, within the age rules
Verifies: `BR-ADM-009`
```gherkin
When Kaisa gives Iida Lehtinen (14) the role Administrator
Then Iida can open the administration
But when Iida tries to change her own date of birth, or to remove her guardian Sanna
Then the answer is 403 and nothing changes
And Eetu Lehtinen's page offers no roles, because he has no login
```

### `AC-ADM-010` — Administrators can't shut themselves out
Verifies: `BR-ADM-011`
```gherkin
Given Leena Virtanen is also an Administrator
When Kaisa tries to remove her own Administrator role, or to deactivate or blacklist herself
Then each answer is 409 and nothing changes
When Leena removes Kaisa's Administrator role
Then it is removed
```

### `AC-ADM-011` — The last Administrator stays
Verifies: `BR-ADM-010`
```gherkin
Given Kaisa and Leena are the only active Administrators
When each removes the other's role at the same moment
Then only one succeeds, and one active Administrator is left
```

### `AC-ADM-012` — Deactivating and reactivating
Verifies: `BR-ADM-013`
```gherkin
Given Antti Salo is signed in and has the role Commission
When Kaisa deactivates his account
Then his next request answers 401
When she reactivates it and he signs in again
Then he still has the role Commission
And both changes are in his change history
```

### `AC-ADM-013` — Blacklisting needs a reason
Verifies: `BR-ADM-013`
```gherkin
When Kaisa blacklists an account without a reason
Then the answer is 422 and nothing changes
When she gives a reason
Then the account is blacklisted, and the reason is on the person's page
And the sign-in page tells the person that they can't sign in, without the reason
```

### `AC-ADM-014` — A person's change history
Verifies: `BR-ADM-014`
```gherkin
Given Sanna has changed Iida's name, and Kaisa has opened Iida's page
When Kaisa opens Iida's change history
Then it has both events, the newest first, with who and when, and the old and the new name
And it doesn't have what Iida has done to other people's records
```

### `AC-ADM-015` — The first Administrator
Verifies: `BR-ADM-012`
```gherkin
Given an environment with no active Administrator, in which Kaisa has an account
When the command is run and given Kaisa's sign-in email
Then Kaisa is an Administrator, and an audit entry without an actor records it
And the command's output doesn't have the email
When the command is run again
Then it refuses and changes nothing
```

### `AC-ADM-016` — Extra care with the strongest actions
Verifies: `BR-ADM-015`, `BR-ADM-016`
```gherkin
When Kaisa gives Heidi Laine the role Administrator
Then she can confirm only after typing Heidi's name
When she starts to deactivate Sanna Lehtinen's account
Then the page warns that nobody could sign in for Eetu, and doesn't name Iida, who has her own login
And she can still go on
```

### `AC-ADM-017` — The administration has its own tab
Verifies: `BR-ADM-017`
```gherkin
When Kaisa opens the administration on a 1440 px wide screen
Then "Ylläpito" is the last tab of the header and the current one, and Omat isn't
When she opens a person's page
Then "Ylläpito" is still the current tab, and a link leads back to Käyttäjät
When she opens Valikko on a 390 px wide screen
Then "Ylläpito" is a group of its own above her personal links
And the bottom bar has the same four items as for everyone
```

### `AC-ADM-018` — An Administrator's reading of registrations is recorded
Verifies: `BR-ADM-018`
```gherkin
When Kaisa reads all the pages of the registrations of Lahden Marraskuun Judo 2026, twice within an hour
Then one audit entry says that she read that competition's registrations
When she opens Iida Lehtinen's registration there and changes its weight class
Then one opening of Iida's details is recorded, and the change
When she reads the registration options of the members of Vantaan Jukara
Then one audit entry says that she read that club's people
When Leena Virtanen, the competition's Competition Manager, has also been made an Administrator and reads the same registrations
Then no opening is recorded
When a Club Representative of Vantaan Jukara has also been made an Administrator and lists the club's registrations, with contact details that only the Administrator role shows
Then one audit entry says that they read that club's people
When Sanna Lehtinen, also made an Administrator, opens the registration of her child Iida
Then no opening is recorded
```

## 8. Notifications

None in slice 9a. Whether Administrators are told about a new Administrator is Q188.

## 9. Audit, privacy and logging

- **Audit entries** (§2.8): a person's details opened, a person changed, a role granted or removed, an account deactivated, blacklisted or reactivated. Each names the Administrator's account. A change and its entry are written in the same transaction.
- **`person_viewed`** is written after the details are read and before they are answered. Besides `getUser`, `listUserHistory` and `getPerson` it is written by the other operations that return one person's details only because the caller is an Administrator: `listPersonDelegations`, `getCompetitorRecord`, `getRegistrationOptions` with `personId`, an `updatePerson` that changes nothing, and the operations on a single registration (BR-ADM-018). `createEntries` counts for each person whose entry it makes, or checks in a dry run.
- **`person_list_viewed`** is written in the same way for the lists of BR-ADM-018. It is about the competition or the club, so it isn't in anyone's change history. An empty list isn't recorded. The download for JudoShiai keeps its own entry, `judoshiai_file_downloaded`, each time.
- **The one-hour limit** (BR-ADM-004) is checked in the transaction that writes the entry, separately for each Administrator and each person, competition or club. All the operations share it, so the pages of a list, or a page that reads a person again, make one entry. Two requests at the same moment may both be recorded. An entry exactly an hour old no longer counts.
- **Contact fields** are `phone`, `email`, `defaultCategoryCode` and `defaultWeightClass`, those that need `edit_contact`. The entry `person_changed` keeps their names in `after.contactFields`.
- **Both** have no personal values, only the two IDs, and are kept for 2 years like the rest (Q9). `person_viewed` is part of the person's own data export with the Administrator's name left out (privacy-and-data.md §5.1).
- **The blacklist reason** is free text about a person. The dialog asks for facts only. Erasure clears it from the account and from the audit entries (privacy-and-data.md §5.2).
- **Never logged:** search texts, reasons and changed values (hard rule 2).
- **Analytics:** page views only, without events or IDs (BR-PRV-017).

## 10. Edge cases

- **A merged person's address:** the page of the kept person opens.
- **An erased person:** isn't found by search. The page of an erased person shows the name and the history, and nothing can be changed.
- **Two Administrators edit the same person:** the later save is refused with 412 (`If-Match`), and the page offers the new details.
- **After a role or a status is changed**, the page follows the operation's answer and reads only the history again: the person's details haven't changed. The answer has no times, so the page shows today's date for the change.
- **The role is removed while the Administrator has a page open:** the next request answers 403, and the page changes to "not found".
- **A minor with the Administrator role:** may change other people's records like any Administrator, but the age rules hold for their own (BR-ADM-009). Another Administrator or a guardian makes those changes.
- **A blacklisted account is deactivated, or the other way round:** the later choice replaces the earlier one. Reactivating ends both. Blacklisting again with another reason replaces the reason and the time.
- **An account with competition or club roles is shut out:** the roles stay but can't be used. The page lists the competitions, so that somebody else can be made responsible.
- **Two last Administrators act on each other at the same moment:** every change of a role or an account's status first updates one shared row (`administration_locks`), so the second one runs again and finds what the first one saved. It gets 409 `last_administrator`.
- **Somebody who created a competition loses the role Commission:** they are still its Competition Manager, but can't create more competitions (BR-CMP-006).
- **All Administrators have lost their access:** they are still active, so the command refuses. One of their accounts is recovered through its email or, if that is lost, by somebody with approved access to production (operations.md §11).

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q9 — How long audit entries are kept | 2 years, also for `person_viewed` | Section 9 |
| Q40 — A second sign-in factor for federation roles | Not required | Out of scope of 9a |
| Q188 — Are the other Administrators told about a new Administrator | No, it shows only in the history | Section 8 |
| Q196 — Remaining details of recording openings and contact changes | As in open-questions.md and section 9 | BR-ADM-004, BR-ADM-007 |
| Q206 — Remaining details of a person's page | As in open-questions.md | BR-ADM-006, section 10 |
| Q207 — Changing a blacklist | As in open-questions.md: only taking it off is offered | Section 5 |
