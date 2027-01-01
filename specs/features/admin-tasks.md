# Administration: waiting tasks and family help

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `ADM` (shared with [admin.md](admin.md); IDs continue from there) |
| **Requirements** | [§2.6](../requirements/2-roles-and-permissions.md), [§2.7](../requirements/2-roles-and-permissions.md#27-permission-matrix) user rows, [§2.8](../requirements/2-roles-and-permissions.md#28-audit-log), [§4.16](../requirements/4.16-identity-and-delegation.md), [§8](../requirements/8-screens.md) User management |
| **UX flows** | F10 (family and access help) |
| **Depends on** | [admin.md](admin.md), [delegations.md](delegations.md) BR-ID-033 to BR-ID-041, [identity-accounts.md](identity-accounts.md) BR-ID-018 and BR-ID-019, [authorization.md](../authorization.md) §6.3 and §7, [design-system.md](../design-system.md) §5.3 |
| **Last updated** | 31.12.2026 |

## 1. Goal

Some families can't go on without an Administrator. When a child has no guardian and can't decide for themselves, a guardian request waits until an Administrator decides it, and expires if nobody notices. This spec shows every Administrator what is waiting, as soon as they are signed in, and gives them the pages to decide it. It also puts two things on the person's page that work only through the API today: removing a guardian and inviting a person to their own login.

## 2. Scope

**In scope** (slice 9b)
- The highlight of waiting tasks, for every Administrator, on the web and on the phone. Guardian requests are its first kind; later slices add theirs
- The list of guardian requests that only an Administrator can decide, and deciding them
- The other open guardian requests, which the family can decide: who can, and deciding them for the family (Q224)
- Removing a guardian, on the person's page
- Inviting a person to their own login, and cancelling the invitation, on the person's page

**Out of scope**
- Changing a lost sign-in email (BR-ID-030): slice 9e, because it needs Cognito sign-in and email delivery
- Identity claims, duplicates and missing history: slice 9c. GDPR requests: slice 9d. Each adds its kind to the highlight
- Clubs and memberships that wait for approval, and result and picture reports: with their own features
- Assigning a task to one Administrator, reminders, and a highlight that can be dismissed
- Failed jobs and other technical alerts, which go to the operators (operations.md §7)
- Adding a guardian without a request, and coach and helper links

## 3. Data

| Entity | Field / derived value | Notes |
|---|---|---|
| AuditEntry | `after.check`, `after.checkNote` in `delegation_approved` and `claim_invitation_created` | How an Administrator checked the matter: `club`, `phone`, `in_person` or `other`, and a note of at most 1,000 characters (BR-ADM-023, BR-ADM-027). Kept only here |
| Derived: **waits for an Administrator** | A guardian request in force that nobody but an Administrator could approve now (BR-ADM-021) | Worked out when read, never stored |
| Derived: **waiting tasks** | The number of tasks of each kind that the caller may decide (BR-ADM-019) | Worked out when read, never stored |

`delegations` has no index by status, so both read the open requests by scanning it. That is fine for the expected size. If it isn't, the index is made as in `0023-audit-entries.sql`.

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `getAdminTasks` | `GET /admin/tasks` | `user.manage` | No | `items`: `kind` (`guardian_request`) and `count`, only for kinds with something waiting. No names or IDs |
| `listAdminGuardianRequests` | `GET /admin/guardian-requests` | `user.manage` | No | BR-ADM-021, BR-ADM-022. The one that ends first comes first; cursor pagination, 50 to a page. Each has the request's ID and `version`. For BR-ADM-029, `group=administrator` (the default) lists requests that wait for an Administrator, and `group=family` lists those the family can decide, with the approvers' names. Each group has its own cursor |

Existing operations that change:
- **Approving a request** (`approveDelegationRequest`, delegations.md §4): an Administrator who approves as one sends `check` and, when needed, `checkNote`; otherwise the answer is 422. From anybody else the fields are refused with 422.
- **Inviting to an own login** (`createClaimInvitation`, identity-accounts.md §4): the same fields and answers (BR-ADM-027).
- **Removing a guardian** (`revokeDelegation`), and **approving or rejecting** in the Administrator role (delegations.md §4): 403 for an Administrator who has a part in the child's family (BR-ADM-025).
- **Opening a person** (`getUser`, admin.md §4): each guardian link has its `version`, whether the caller may remove it, and whether removing it would leave the child as in BR-ADM-026. When removal would end a working invitation, the guardian row says so. A pending guardian request shows when it expires and who can decide it. An invitation that still works has its ID and dates, without the address.

Otherwise rejecting a request stays as it is, and so does cancelling an invitation.

No new permission action is needed. `GET` caching: `private`. The operations are added to `api/openapi.yaml` when they are built.

## 5. UI states

The screens follow [design/admin-tasks-mockup.html](../design/admin-tasks-mockup.html). They are designed for a laptop first and work at 390 px.

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Web header, every page | Tasks wait / nothing waits | The number after "Ylläpito" / "Ylläpito" as in 9a | F10 |
| Valikko button (phone), every page | Tasks wait / nothing waits | A number on the button, in the bottom bar or, when the bar is hidden, in the header / the same button as for everyone | F10 |
| Valikko (phone) | Tasks wait / nothing waits | The number on the row "Ylläpito", with "2 odottaa päätöstä" / the row as in 9a | F10 |
| Omat | Tasks wait / nothing waits | A notice at the top, "Pääkäyttäjän päätöstä odottaa", with a link for each kind, such as "2 huoltajapyyntöä" / no notice | F10 |
| Any of these | Loading or failed | Nothing extra, and no error. Nothing moves when the number arrives | F10 |
| Administration, sub navigation | Always | Käyttäjät and Pyynnöt. Pyynnöt has the number while something waits | F10 |
| Pyynnöt | Normal | The child's name, birth year and club; who asks; when it was made and when it ends; why it waits for an Administrator. "Hyväksy" and "Hylkää". The names lead to the persons' pages | F10 |
| Pyynnöt | Requests that wait for the family | A group of its own under the others, "Odottaa perhettä": the same details, and who can approve by name instead of the reason. "Hyväksy" and "Hylkää" with the same dialogs | F10 |
| Pyynnöt | At most 7 days left | The end date is highlighted, in words too | F10 |
| Pyynnöt | Empty / error | "Ei odottavia pyyntöjä" / an error with "try again" | F10 |
| Approve | Dialog | Who becomes whose guardian and what it allows. How the guardianship was checked (required) and a note. The confirming button is available from the start, and a missing choice is pointed out | F10 |
| Reject | Dialog | That the requester is told, without a reason, and can ask again | F10 |
| Either dialog | Someone else decided, or it expired | The dialog says so, and closing it reads the list again | F10 |
| Person, Family | A guardian who can be removed | "Poista huoltaja" beside the guardian. Dialog: what ends, who is told, and the warning of BR-ADM-026 | F10 |
| Person, Family | The caller's own link, or another guardian whom BR-ADM-025 keeps from them | No button, and the reason | F10 |
| Person, Family | A pending request | The request and who can decide it, with a link to Pyynnöt | F10 |
| Person, Login | No login | "Kutsu omiin tunnuksiin". Dialog: the email address, how it was checked, and for a minor that the guardians keep their rights and are told of the invitation. From 13 also that the person can then decide on guardians themselves | F10 |
| Person, Login | Invited | When the invitation was made and until when it works, "Uusi kutsu" and "Peru kutsu". Not the address | F10 |

## 6. Business rules

### The highlight

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-019` | A **waiting task** is one that only an Administrator can take forward and that is stored in Judokisa, so that it can be counted. Every active Administrator sees the number of those that they may decide themselves. In slice 9b the only kind is a guardian request that waits for an Administrator (BR-ADM-021). A later kind joins by adding its count and its view | Markus, 29.12.2026; Q215 |
| `BR-ADM-020` | The number is shown on every page once the session is restored: on the web on "Ylläpito"; on the phone on the Valikko button, wherever it is (in the bottom bar or, when the bar is hidden, in the header), and on its row "Ylläpito". Omat, the signed-in person's own start page, also has a notice with a link to each kind. The content under it waits for the number, at most a second, so nothing moves. If the answer takes longer, that visit has no notice. The highlight can't be dismissed: it goes when nothing waits any more. It is read again when the page is loaded or returned to, and after the Administrator's own decision. A screen reader hears it in words, and colour isn't needed to see it. If it can't be read, nothing is shown and the page works as usual. Nobody else's browser asks for it | Markus, 29.12.2026; BR-UI-009, BR-UI-011, BR-UI-012 |

### Deciding guardian requests

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-021` | A guardian request **waits for an Administrator** while it is pending, has not expired, and nobody in the family could approve it now: the child is under 13 or has no active account, and has no guardian in force with an active account. A missing date of birth counts as under 13. Clubs can't vouch yet (Q134), so a club's representatives don't count; the clubs slice decides whether such a request is still a task. The rule is worked out at each reading, so a request leaves the list when a child of 13 or older gets a login, or the child gets a guardian. The list leaves out requests that the caller may not decide: their own (BR-ID-040), those about themselves (BR-ADM-009) and those of a family that they have a part in (BR-ADM-025). The other Administrators see them. Requests that the family can decide aren't tasks; they are in a group of their own (BR-ADM-029) | Q134, Q210, BR-ID-033 |
| `BR-ADM-022` | The list shows the names of the child and the requester, the child's birth year and club, the dates and the reason for waiting. It has no contact details or full date of birth, so reading it isn't recorded as opening anybody's details. Opening either person's page is (BR-ADM-004) | §7 Privacy by Design, Q192 |
| `BR-ADM-023` | Before approving, an Administrator checks outside Judokisa that the requester is the child's guardian, and records how: through the club, by phone, in person or in another way, which needs a note. It goes to the audit entry. An approval without it is refused. It is asked only when the approval rests on the Administrator role | Hard rule 4, §4.16, Q211, as in BR-ID-030 |
| `BR-ADM-024` | Rejecting needs no reason. The requester is told only the outcome (BR-NTF-015) | §4.16 |
| `BR-ADM-029` | An Administrator also sees the other open guardian requests, those that **wait for the family**, in a group of their own. Each has what BR-ADM-022 lists, but instead of the reason the names of those who can approve it now: the child, if 13 or older with an active account, and each guardian in force with an active account. No contact details are shown. The group leaves out the same requests as BR-ADM-021: those that the caller may not decide as an Administrator. It isn't in the number or the notice (BR-ADM-019), and Administrators get no email about it (BR-NTF-014) | Q224; Q213, Q215, §7 Privacy by Design |
| `BR-ADM-030` | An Administrator may approve or reject a request that waits for the family. The family can still decide it, and the first decision holds. Approving needs the check of BR-ADM-023, which goes to the audit entry; rejecting follows BR-ADM-024 | Q224; hard rule 4, BR-ID-033 |

### Helping a family

| ID | Rule | Source |
|---|---|---|
| `BR-ADM-025` | An Administrator removes a guardian on the child's page (BR-ID-039). One who is or has been a guardian of the child, or has a pending request to be one, can't use the Administrator role to remove the child's other guardians or to decide somebody else's request about the child: another Administrator does it. A guardian in force still decides requests as a guardian (BR-ID-033). Their own link they end in Omat | §5 Delegation Rules, Q212 |
| `BR-ADM-026` | Before a guardian is removed, the page warns if the child would be left without anybody who can manage their matters: the child is under 13 or has no active account, and no other guardian in force has one. It warns and doesn't prevent. The registrations made for the child stay. An invitation to an own login that the guardian made stops working (BR-ID-019), and the page says so | §4.16; stricter than BR-ADM-016 for a child under 13 with a login |
| `BR-ADM-027` | An Administrator can invite a person without an account to their own login, at any age (BR-ID-018, BR-ID-019). First they check outside Judokisa that the address belongs to the person, or for a child under 13 that a guardian has asked for the login, and record how, as in BR-ADM-023. Otherwise somebody else could get the child's login, and from 13 approve themselves as a guardian. The page shows the dates of an invitation that still works, but never its address. A minor's guardians are told of it, and can cancel it (BR-NTF-019). A new invitation replaces the earlier one | §4.16, hard rule 4, Q214 |
| `BR-ADM-028` | A person's change history (BR-ADM-014) also has the making, cancelling, acceptance and expiry of an invitation to their own login, without the address, and how an Administrator checked a guardianship or an address | §2.8 |

## 7. Acceptance criteria

People from sample-data.md. "Today" is 22.11.2026, and Kaisa Nieminen is an Administrator. Unless a criterion says otherwise, two guardian requests wait for an Administrator: Heidi Laine's for Veeti Laine (11, no login, no guardian) made on 26.10.2026, and Petri Honkanen's for Sofia Lindqvist (15, no login, no guardian) made on 18.11.2026.

### `AC-ADM-019` — Every Administrator sees what waits
Verifies: `BR-ADM-019`, `BR-ADM-020`
```gherkin
Given Leena Virtanen is also an Administrator
When Kaisa signs in, and Leena signs in
Then each sees the number 2 on "Ylläpito" in the web header, on any page
And on a 390 px wide screen on the Valikko button and on the row "Ylläpito" in Valikko
And on the video page, which has no bottom bar, on the Valikko button in the header
And Omat has a notice whose link "2 huoltajapyyntöä" opens Pyynnöt
And a screen reader hears that 2 tasks wait for a decision
When Kaisa rejects one and approves the other
Then her highlight is gone, and Leena's is gone when she next loads a page or returns to one
```

### `AC-ADM-020` — Nobody else sees or asks for it
Verifies: `BR-ADM-019`, `BR-ADM-020`
```gherkin
Given Petri Honkanen (Coordinator), Antti Salo (Commission) and Sanna Lehtinen
When each of them signs in
Then they see no highlight, and their browser doesn't call getAdminTasks
And getAdminTasks and listAdminGuardianRequests answer them 403
When getAdminTasks fails for Kaisa
Then she sees no number and no error, and the page works as usual
```

### `AC-ADM-021` — Only the requests that need an Administrator
Verifies: `BR-ADM-021`
```gherkin
Given Tiina Koskinen has asked to be the guardian of Aino Koskinen (15), who has her own login
When Kaisa opens Pyynnöt
Then the requests that wait for an Administrator are Veeti's and Sofia's, Veeti's first, and not the one for Aino
When Sofia gets her own login
Then Sofia's request leaves Kaisa's list and number, and Sofia can decide it
When Aino's account is deactivated
Then the request for Aino is on the list
When 30 days have passed since a request was made
Then it isn't on the list or in the number, also before the nightly job has ended it
```

### `AC-ADM-030` — The requests that the family can decide
Verifies: `BR-ADM-029`, `BR-ADM-030`
```gherkin
Given Tiina Koskinen has asked to be the guardian of Aino Koskinen (15), who has her own login
And Heidi Laine has asked to be the guardian of Topias Räsänen (12), whose guardian Juha Räsänen has an active account
When Kaisa opens Pyynnöt
Then the group that waits for the family has both requests, with who asks and when each ends
And it says that Aino can approve the first and Juha Räsänen the second, without contact details
And Kaisa's number is still 2, and she got no email about them
When Kaisa approves Tiina's request without saying how she checked it
Then the answer is 422 and Tiina has no access to Aino
When she chooses "phone"
Then Tiina is Aino's guardian, and the audit entry has who approved it, when and "phone"
Given Juha has approved Heidi's request while Kaisa has the list open
When Kaisa rejects it
Then the page says that it has already been decided, and reads the list again
```

### `AC-ADM-029` — The list follows the age rules
Verifies: `BR-ADM-021`
```gherkin
Given a guardian request for each of these children
Then these wait for an Administrator:
  | Emma Nieminen (12), who has been given her own login, and has no guardian |
  | Veeti Laine, whose date of birth has been removed |
  | Topias Räsänen (12), whose only guardian Juha has a deactivated account |
And one for Topias doesn't while Juha's account is active
Given Ville Mattila asked on 18.11.2026 to be the guardian of Aatu Mattila, who turns 18 on 12.12.2026
Then the list says that the request ends on 12.12.2026, and it isn't there on that day
Given Emma has also been made an Administrator
Then the request about herself isn't on her own list
```

### `AC-ADM-022` — An Administrator's own request
Verifies: `BR-ADM-021`, `BR-ADM-025`
```gherkin
Given Leena Virtanen is also an Administrator
And Kaisa has asked to be the guardian of Emma Nieminen (12, no login, no guardian)
Then Leena has the request on her list and in her number, and Kaisa doesn't
And Kaisa's attempt to approve it is refused
When Heidi Laine also asks to be Emma's guardian
Then Leena has that request on her list too, and Kaisa doesn't
And Kaisa's attempt to approve or reject it answers 403
```

### `AC-ADM-023` — The list has only what is needed
Verifies: `BR-ADM-022`
```gherkin
When Kaisa opens Pyynnöt
Then the answer has names, birth years, clubs and dates, but no full date of birth, email or phone number
And no "person_viewed" entry is written
When she opens Heidi's page from the list
Then one is written
```

### `AC-ADM-024` — Approving records how it was checked
Verifies: `BR-ADM-023`, `BR-ADM-028`
```gherkin
When Kaisa approves Heidi's request without saying how she checked it
Then the answer is 422 and Heidi has no access to Veeti
When she chooses "other" without a note
Then the answer is 422
When she chooses "phone"
Then Heidi is Veeti's guardian from her next request
And the audit entry has who approved it, when and "phone", and Veeti's change history shows it
When Aino approves Tiina's request for herself
Then she isn't asked how it was checked
```

### `AC-ADM-025` — Rejecting, and being late
Verifies: `BR-ADM-024`
```gherkin
When Kaisa rejects Petri's request
Then Petri is told the outcome, but not who decided it or why
And Sofia has no new guardian
Given Leena, also an Administrator, has the same list open
When Leena approves the request that Kaisa has rejected
Then the page says that it has already been decided, and reads the list again
```

### `AC-ADM-026` — Removing a guardian
Verifies: `BR-ADM-025`, `BR-ADM-026`
```gherkin
When Kaisa starts to remove Sanna Lehtinen from Eetu's guardians
Then the page warns that nobody could then act for Eetu, and she can still go on
When she confirms
Then Sanna's next request for Eetu's profile answers 404, and Eetu's registrations are unchanged
And Sanna is told, and the change is in Eetu's change history
When Kaisa starts to remove Sanna from Iida's guardians
Then there is no warning, because Iida (14) has her own login
Given Eetu (9) has been given his own login
When Kaisa starts to remove Sanna from his guardians
Then the page still warns
```

### `AC-ADM-027` — Not one's own child's other guardian
Verifies: `BR-ADM-025`
```gherkin
Given Sanna Lehtinen has also been made an Administrator, and Katja Salonen is Eetu's second guardian
When Sanna opens Eetu's page in the administration
Then she can't remove Katja or herself there, and the page says why
And her attempt to remove Katja with the API answers 403
When Sanna has ended her own link in Omat, and tries again
Then the answer is still 403
Given Leena Virtanen is an Administrator with a pending request to be Eetu's guardian
Then her attempt to remove Katja answers 403
When Kaisa removes Katja
Then Katja is removed
```

### `AC-ADM-028` — Inviting a person to their own login
Verifies: `BR-ADM-027`, `BR-ADM-028`
```gherkin
When Kaisa invites Lauri Peltonen (26, no login) without saying how she checked the address
Then the answer is 422 and nothing is sent
When she chooses "phone", with an address that no account uses
Then his page shows when the invitation was made and until when it works, but not the address
And the message goes to that address
When she makes a new invitation
Then the earlier link no longer works
When she cancels the invitation
Then the new link doesn't work either
When one invitation expires, and Lauri accepts the next
Then his change history has every invitation made, cancelled, expired and accepted, and how the address was checked, without an address
When she uses an address that belongs to an account for Sofia Lindqvist
Then the page says so, and nothing is sent
```

The [browser tests](../../tools/e2e/admin-invitations.test.mjs) follow the highlight to Pyynnöt, check the approval in the person's change history, and make, replace, revoke, expire and accept an invitation. The Administrator enters an address for each replacement because the previous address is hidden. The invitation link is read only from the local test capture. The [notification tests](../../apps/api/test/integration/family-notifications.test.ts) check the recipient rules using the captured transport.

## 8. Notifications

- **`NTF-ID-009`** (a guardian request was made) goes to Administrators only when the request waits for one (BR-NTF-014, Q213). It is sent when the request is made; one that starts to wait later shows only in the highlight.
- **`NTF-ID-016`** (new) tells a minor's guardians that an Administrator has invited the child to their own login (BR-NTF-019, Q214).
- **As today:** `NTF-ID-010` tells the requester the outcome, `NTF-ID-013` tells of a guardian link that began or ended, and `NTF-ID-007` and `NTF-ID-008` belong to the invitation.

## 9. Audit, privacy and logging

- **Audit entries:** `delegation_approved` and `claim_invitation_created` gain the check and the note. An overdue invitation that a new one replaces gets its `claim_invitation_expired` entry, which is missing today. The other entries are as today.
- **The note** is free text about a family. The dialog asks for facts only, such as "Seuran puheenjohtaja vahvisti". It is shown to Administrators only, and erased with either person (privacy-and-data.md §5.2). A person's data export tells how the matter was checked but leaves out the note, which may tell of other people (Q216).
- **Reading the number or the list** writes no audit entry (BR-ADM-022).
- **Never logged:** notes, invited addresses and names (hard rule 2).
- **Analytics:** page views only (BR-PRV-017).

## 10. Edge cases

- **Two Administrators decide the same request:** the first decision holds, and the second gets 412 or 409.
- **The only Administrator asks for a child without a guardian:** nobody can decide it, so it expires. Another Administrator is needed (BR-ID-040).
- **The child turns 13 while the request waits:** without a login nothing changes. With one, the child decides from that day.
- **The child turns 18:** the request ends that day (delegations.md §10), so its end date is the earlier of the two.
- **The child's only guardian is shut out:** a request for the child then waits for an Administrator, because the guardian can't sign in to decide.
- **The requester is shut out while the request waits:** it stays on the list and can be decided as today. An approved link gives access only once they can sign in again. Their account status is on their own page.
- **More than 99 tasks:** the number is "99+". The words for a screen reader have the real number.
- **The role is removed while the highlight shows:** the next reading answers 403, and the number goes.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q216 — Whether a person's data export has an Administrator's check note | No, only how the matter was checked | Section 9 |
