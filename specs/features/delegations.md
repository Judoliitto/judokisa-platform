# Delegations

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `ID` (shared with `features/identity-accounts.md`; IDs continue from there) |
| **Requirements** | [§2.6](../requirements/2-roles-and-permissions.md#26-acting-on-behalf-of-others-delegations), [§4.16](../requirements/4.16-identity-and-delegation.md) (children and guardians, coaches and clubs, turning 18, transparency), [§5 Delegation Rules](../requirements/5-business-rules.md#delegation-rules), [§5 Age Rules](../requirements/5-business-rules.md#age-rules) |
| **UX flows** | F4 steps 1–2; F6 steps 3–4 |
| **Depends on** | [authorization.md](../authorization.md) §6–§7, [domain-model.md](../domain-model.md) §3, §10.3, [features/identity-accounts.md](identity-accounts.md), [privacy-and-data.md](../privacy-and-data.md) |
| **Last updated** | 24.12.2026 |

## 1. Goal

Let guardians, coaches and trusted helpers act for an athlete, with every link verified, visible to the athlete and their family, and ended on time — above all on the 18th birthday. Authorization (what an effective delegation allows) is in authorization.md §6; this spec covers how links are created, verified, shown and ended.

## 2. Scope

**In scope**
- "My people": persons the user acts for; adding a child (new Person, or a request to link to an existing one)
- Verifying guardian requests: athlete 13+, existing guardian, Club Representative vouch, Administrator
- Invitations to act for a person: guardian (by an existing guardian), coach, trusted helper
- Revoking, stepping down, request expiry
- Blocking and unblocking a club's representatives
- "Who can act for me" (and "Who can act for [child]")
- Turning 18: guardian links end, notices, the claim invitation, inviting a former guardian back as trusted helper

**Out of scope**
- What each relationship may do — authorization.md §6.2 (capabilities) and §7 (age rules)
- Club membership and Club Representative approval — [features/clubs.md](clubs.md)
- The guardian's invitation to a child's own login (ClaimInvitation) and identity claims — `features/identity-accounts.md`
- Routing a minor's notifications to guardians — `features/notifications.md`
- Admin screens (the Administrator queue of guardian requests, custody cases) — `features/admin-tasks.md`; this spec defines the rules they follow

## 3. Data

Entities are defined in domain-model.md §3. Specific to this feature:

| Entity | Field / derived value | Notes |
|---|---|---|
| Delegation | `verification_method` gains `created_person` | A guardian who creates a new child Person is its guardian from the start (BR-ID-032) |
| Delegation | `end_reason` *(new)* enum(rejected, revoked, stepped_down, turned_18, request_expired, erased, merged) | Why a delegation is no longer requested or active. `status` stays as in domain-model.md §10.3; an expired request gets `status = rejected`, `end_reason = request_expired` |
| Delegation | `requested_first_name`, `requested_last_name` *(new)* | What the requester typed in "Add child", so that their own request can be shown without the matched Person's data (BR-ID-031). Only for a request; cleared when it is approved or cancelled, and 30 days after it was rejected or expired |
| DelegationInvitation *(new)* | `subject_person_id`, `type` enum(guardian, coach, trusted_helper), `email`, `invited_by_account_id`, `token_id`, `status` enum(pending, accepted, declined, expired, revoked), `delegation_id` | An invitation to act for a person; accepted by the invitee's account. Expires 14 days after sending. `email` (PD) cleared when it ends |
| ActionToken | `purpose` gains `delegation_invitation` | |
| Derived: **acts-for set** | Effective delegations where the caller's Person is the delegate | authorization.md §6.1 |
| Derived: **club representatives for a person** | Active ClubRepresentatives of clubs where the person has a confirmed membership, minus blocked clubs | Shown in "Who can act for me" |

Retention: ended delegations are kept for history and the audit log; the delegate's and subject's names appear in each other's data export (privacy-and-data.md §5.1).

## 4. API

Paths under `/api/v1`. All `first-party`; all `GET`s `private`.

| operationId | Method and path | Permission action | Notes |
|---|---|---|---|
| `listMyPeople` | `GET /me/people` | `delegation.manage` | The caller, the persons they act for (with the child's account email under `view_contact`, and the pending own-login invitation for a guardian), and the caller's own requests: pending, and rejected or expired in the last 30 days. A request shows only what the requester typed |
| `addChild` | `POST /me/people` | `delegation.request` | Body: first and last name, date of birth, gender, club (optional). Creates a new Person with an active guardian link, or a guardian request on a matched Person (BR-ID-031). `Idempotency-Key` |
| `listPersonDelegations` | `GET /persons/{personId}/delegations` | `delegation.manage` | "Who can act for me": guardians, coaches, trusted helpers, club representatives, blocks, pending requests and invitations |
| `inviteDelegate` | `POST /persons/{personId}/delegation-invitations` | `delegation.manage` | Body: type, email. `Idempotency-Key` |
| `revokeDelegationInvitation` | `POST /delegation-invitations/{invitationId}/revoke` | `delegation.manage` | |
| `previewDelegationInvitation` | `POST /delegation-invitations/preview` | `delegation_invitation.accept` | Body: token. No sign-in needed. Returns type, the subject's first name, the inviter's name |
| `acceptDelegationInvitation` | `POST /delegation-invitations/accept` | `delegation_invitation.accept` | Body: token. Signed in |
| `declineDelegationInvitation` | `POST /delegation-invitations/decline` | `delegation_invitation.accept` | Body: token. No sign-in needed |
| `listDelegationRequestsToDecide` | `GET /me/delegation-requests` | `delegation.manage` | Guardian requests the caller may approve: as the athlete (13+) or as an existing guardian |
| `listClubGuardianRequests` | `GET /clubs/{clubId}/guardian-requests` | `guardian_link.vouch` | Pending guardian requests for the club's confirmed members |
| `approveDelegationRequest` | `POST /delegations/{delegationId}/approve` | `delegation.manage` | Athlete 13+, existing guardian, Administrator. `If-Match` |
| `vouchDelegationRequest` | `POST /delegations/{delegationId}/vouch` | `guardian_link.vouch` | Club Representative. `If-Match` |
| `rejectDelegationRequest` | `POST /delegations/{delegationId}/reject` | `delegation.manage` | Same people as approve. `If-Match` |
| `revokeDelegation` | `POST /delegations/{delegationId}/revoke` | `delegation.manage` | Revoke, step down, or cancel one's own request (BR-ID-039, BR-ID-040). `If-Match` |
| `blockClubRepresentatives` | `POST /persons/{personId}/club-blocks` | `delegation.manage` | Body: club ID |
| `unblockClubRepresentatives` | `DELETE /persons/{personId}/club-blocks/{clubId}` | `delegation.manage` | |

Added to `api/openapi.yaml` when this spec is approved.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| My people | Empty | "Add a child" and a short explanation of what guardians can do | F4 |
| My people | Normal | One card per person: name, age, club, link type, "has own login" or "no login"; pending requests with their status | F4 |
| Add child | Form | Name, date of birth, gender, club (optional) | F4 |
| Add child | Created | "Eetu added. You are his guardian." | F4 |
| Add child | Possible existing record | "Eetu may already be in Judokisa. Someone must confirm that you are his guardian first. The request is open for 30 days." Pending card in My people. No details of the record, and not who can confirm it (BR-ID-031) | F4 |
| Add child | Can't be added here | Several possible records: "We can't add Eetu automatically. Contact the federation." An adult: "You can only add a person under 18" | F4 |
| My people → pending request | Pending / rejected / expired | "Waiting for confirmation" and the date it expires, not who can confirm it; "cancel request"; on rejection or expiry, "contact the club or the federation" | F4 |
| Requests to decide | List / empty | For athletes 13+ and guardians: "Tiina Koskinen asks to be your guardian" — approve / reject | F6 |
| Club guardian requests | List / empty | For Club Representatives: requester's name and the member's name — vouch; no other details | F5 |
| Who can act for me | Normal | Sections: guardians, coaches, trusted helpers, club representatives (by club, with "block"), blocked clubs ("unblock"), pending requests and invitations. Only a section with something in it has a heading; one line after them names the empty kinds (never trusted helpers, which only an adult has). Actions only where the viewer may take them; others show why not | F6 |
| Who can act for me | Under 13 with own login | Read-only list; "your guardian manages these" | F6 |
| Invite | Form / sent | Type (only the types the viewer may add), email; pending invitation with resend and revoke | F6 |
| Invitation landing | Valid / expired / used / revoked | "Sanna Lehtinen invites you to be Iida Lehtinen's coach" — sign in to accept, or decline | — |
| 18th-birthday notice | Athlete / former guardian | Athlete: guardian links ended, coaches stay, "invite a former guardian as trusted helper". Guardian: links ended, what that means | F6 |

## 6. Business rules

### Adding a child and guardian requests

| ID | Rule | Source |
|---|---|---|
| `BR-ID-031` | "Add child" matches the entered child against existing Persons as in BR-ID-013. No match: a new Person is created. A match: a guardian **request** on the matched Person is created instead, and neither the answer nor the pending request shows any data of that Person or who can approve it (BR-ID-014) | §4.16 |
| `BR-ID-032` | The creator of a new child Person becomes its guardian at once (`verification_method = created_person`) | §4.16 |
| `BR-ID-033` | A guardian request on an existing Person becomes active only when one of these approves it: the child, if 13 or older with an account; an existing guardian; a Club Representative of a club where the child has a confirmed membership and has not blocked the club (vouch; 18 or over, BR-CLB-020); an Administrator. SuomiSport matching is added once the sync exists | §4.16 |
| `BR-ID-034` | A requested, rejected or expired request gives no access to the child's data (BR-ID-017 applies equally) | §5 Delegation Rules |
| `BR-ID-035` | A request not decided in 30 days expires (Q71). Everyone who may approve it is notified when it is made, but Administrators only when it waits for one (BR-NTF-014); the requester is told the outcome | §4.16 |
| `BR-ID-036` | Delegates (guardian, coach, trusted helper) must have an account and be 18 or older (Q72). A person cannot be their own delegate | §2.6 |
| `BR-ID-049` | When the entered child matches several Persons, a given club may pick one of them, but it never turns a match into "no match". If several remain, nothing is created: 409 `match_unclear`, with no data or number of the matches, and the user is asked to contact the federation (Q133) | §4.16, §7 Privacy by Design |
| `BR-ID-050` | "Add child" is only for a person under 18 on the day (exact date of birth, Finnish time). Otherwise 422 `child_not_minor`, checked before any matching. A caller under 18 gets 422 `delegate_too_young` (BR-ID-036) | §5 Age Rules, hard rule 4 |
| `BR-ID-051` | The club in "Add child" is optional and chosen from the approved clubs. A new child gets a requested membership in it (BR-CLB-008). When a request is made on a matched Person instead, the club is not saved (Q136) | §5 First Version |

### Invitations

| ID | Rule | Source |
|---|---|---|
| `BR-ID-037` | Who may invite: a **guardian** — an existing guardian or an Administrator; a **coach** — a guardian, or the athlete if 13+; a **trusted helper** — the athlete, who must be 18+. An invitation is single-use, expires after 14 days and can be revoked | §2.6, authorization.md §6.3 |
| `BR-ID-038` | Accepting creates an active delegation for the accepting account's Person. A guardian invitation by an existing guardian is verified by that invitation (`existing_guardian_invite`); coach and trusted helper links need no further verification. The invitee may sign in with any address; possession of the link is the proof. Declining, expiry and revocation create nothing | §4.16 |

### Ending links

| ID | Rule | Source |
|---|---|---|
| `BR-ID-039` | Revoking: a guardian is revoked only by an Administrator — never by another guardian, and not by the athlete before 18. A coach is revoked by a guardian or the athlete if 13+. A trusted helper by the athlete. Any delegate may step down from their own link at any time | §5 Delegation Rules, authorization.md §6.3 |
| `BR-ID-040` | The requester may cancel their own pending request (`status = revoked`, `end_reason = stepped_down`). Nobody approves or vouches for a request they made themselves | authorization.md §6.3 |
| `BR-ID-041` | A guardian link stops giving access at 00:00 Finnish time on the subject's 18th birthday, whatever the stored status (authorization.md §6.1). The nightly job then sets `status = expired`, `end_reason = turned_18`, writes the audit entry and sends the notices | §4.16, hard rule 4 |
| `BR-ID-042` | At 18, coach delegations stay and are now managed by the person; trusted helpers do not exist before 18 | §4.16 |
| `BR-ID-043` | A person turning 18 without an account gets a `turned_18` claim invitation only at their own recorded email, and never at an address that belongs to one of their former guardians' accounts (Q73). Otherwise no invitation is sent; the person can still sign up and claim their record (BR-ID-013) | §4.16 |
| `BR-ID-044` | After 18, the person can invite any former guardian as a trusted helper in one step from the 18th-birthday notice; the former guardian must accept (BR-ID-038) | §4.16 |
| `BR-ID-045` | Erasing or merging a person ends their delegations as in privacy-and-data.md §5.2 and authorization.md §6.1 (`end_reason` erased or merged) | §4.14 |

### Club blocks and transparency

| ID | Rule | Source |
|---|---|---|
| `BR-ID-046` | A guardian, or the athlete if 13+, may block the representatives of any club where the athlete has a membership, and unblock them. While blocked, that club's representatives have no `club` scope over the athlete, including registrations they made (Q46) | §2.4, §5 Delegation Rules |
| `BR-ID-047` | "Who can act for me" lists every guardian, coach, trusted helper and club representative who can act for the person now, plus blocks and pending requests and invitations. It is shown to the person (any age, if they have an account) and to everyone with `own` access to them; the actions offered follow BR-ID-037 and BR-ID-039 | §4.16 Transparency |
| `BR-ID-048` | Other parties see only names in delegation lists — never another delegate's contact details (authorization.md §8) | §2.6 |

## 7. Acceptance criteria

Continue from `AC-ID-016` in identity-accounts.md. People from sample-data.md.

### `AC-ID-017` — Guardian adds a new child
Verifies: `BR-ID-031`, `BR-ID-032`
```gherkin
Given no Person matches "Eetu Lehtinen, 14.3.2017"
When Sanna Lehtinen adds Eetu as a child
Then Eetu is created and Sanna is his active guardian with method "created_person"
```

### `AC-ID-018` — Adding an existing child creates a request
Verifies: `BR-ID-031`, `BR-ID-034`
```gherkin
Given Aino Koskinen exists and Tiina Koskinen is not linked to her
When Tiina adds "Aino Koskinen, 21.5.2011" as a child
Then a guardian request is created and Tiina sees it as pending
And the answer contains no data of Aino's Person
And Tiina's requests for Aino's profile and registrations answer 404
```

### `AC-ID-019` — The teen approves her guardian
Verifies: `BR-ID-033`
```gherkin
Given Tiina's guardian request for Aino (15, own account) is pending
When Aino approves it
Then the link is active with method "athlete_approval" and Tiina sees Aino in My people
```

### `AC-ID-020` — Club Representative vouches only for own members
Verifies: `BR-ID-033`
```gherkin
Given Tiina's guardian request for Aino is pending and Aino is a confirmed member of Seinäjoen JS
When Mikko Rantanen (Tampereen Judo) tries to vouch for it
Then the answer is 404
When a Club Representative of Seinäjoen JS vouches for it
Then the link is active with method "club_representative_vouch"
```

### `AC-ID-021` — Request expires
Verifies: `BR-ID-035`
```gherkin
Given a guardian request was made on 20.10.2026 and nobody decided it
When the nightly job runs on 20.11.2026
Then the request has status "rejected" with end reason "request_expired" and the requester is told
```

### `AC-ID-022` — A guardian cannot remove another guardian
Verifies: `BR-ID-039`
```gherkin
Given Eetu has two active guardians, Sanna and another adult
When Sanna tries to revoke the other guardian
Then the answer is 403
When an Administrator revokes it
Then it ends with end reason "revoked" and an audit entry
```

### `AC-ID-023` — Teen adds a coach; coach accepts
Verifies: `BR-ID-037`, `BR-ID-038`
```gherkin
Given Aino (15) is signed in
When she invites Mikko Rantanen as her coach and Mikko accepts while signed in
Then Mikko has an active coach link to Aino
And Mikko sees Aino's name, date of birth and club but not her phone or email
```

### `AC-ID-024` — Under-13 cannot manage helpers
Verifies: `BR-ID-037`
```gherkin
Given a child aged 12 with a login created by a guardian
When the child tries to invite a coach
Then the answer is 403 and "Who can act for me" is read-only for them
```

### `AC-ID-025` — Guardian access ends at 18 before the job runs
Verifies: `BR-ID-041`
```gherkin
Given Kasper Ojala turns 18 today and his guardian's link still has status "active"
When the guardian requests Kasper's profile at 00:01 Finnish time
Then the answer is 404
When the nightly job runs
Then the link has status "expired", end reason "turned_18", and Kasper and the guardian are notified
```

### `AC-ID-026` — Coaches stay at 18
Verifies: `BR-ID-042`
```gherkin
Given Kasper has an active coach link to Mikko Rantanen and turns 18
Then Mikko's link stays active and Kasper can revoke it
```

### `AC-ID-027` — Turned-18 invitation never goes to a former guardian
Verifies: `BR-ID-043`
```gherkin
Given Ella Koivisto turns 18, has no account, and her recorded email is her guardian's sign-in email
When the nightly job runs
Then no claim invitation is sent
And her former guardian's notice says Ella can sign up herself
```

### `AC-ID-028` — Former guardian invited back as trusted helper
Verifies: `BR-ID-044`
```gherkin
Given Kasper turned 18 and his former guardian's link expired
When Kasper invites the former guardian as trusted helper from the notice and they accept
Then they have an active trusted helper link and can edit Kasper's contact details but not his date of birth
```

### `AC-ID-029` — Blocking a club removes its representatives' access
Verifies: `BR-ID-046`
```gherkin
Given Saga Berg (13) is a confirmed member of Tampereen Judo and Mikko registered her earlier
When Saga's guardian blocks Tampereen Judo's representatives
Then Mikko can no longer select Saga, see her profile, or edit the registration he made
And unblocking restores it
```

### `AC-ID-030` — Who can act for me is complete and shows names only
Verifies: `BR-ID-047`, `BR-ID-048`

Until coaches are built, the test inserts the coach link. It is shown but gives no rights (Q135).

```gherkin
Given Iida has guardian Sanna, coach Mikko Rantanen, and is a confirmed member of Vantaan Jukara
When Iida opens "Who can act for me"
Then she sees Sanna, Mikko and Vantaan Jukara's representatives by name
And no phone number or email of any of them
```

### `AC-ID-031` — Several matching children
Verifies: `BR-ID-049`
```gherkin
Given two Persons match "Ella Koivisto, 3.7.2009", one in Tampereen Judo and one in Nokian Judo
When Sanna Lehtinen adds her as a child without a club
Then the answer is 409 "match_unclear" and shows no data or number of the matches
And no Person, delegation or notification is created
When Sanna adds her with Tampereen Judo
Then a guardian request is created only on the Person in Tampereen Judo
```

### `AC-ID-032` — Only an adult adds, and only a minor
Verifies: `BR-ID-050`, `BR-ID-036`
```gherkin
Given today is 22.11.2026
When Sanna Lehtinen adds a child born on 22.11.2008
Then the answer is 422 "child_not_minor" and nothing is created
When Iida Lehtinen (14) adds a child
Then the answer is 422 "delegate_too_young" and nothing is created
```

### `AC-ID-033` — Club when adding a child
Verifies: `BR-ID-051`
```gherkin
Given no Person matches the child
When Sanna Lehtinen adds a child and chooses Vantaan Jukara
Then the child has a requested membership in Vantaan Jukara
When Sanna adds an existing child and chooses a club
Then only a guardian request is created, and the child's memberships don't change
```

## 8. Notifications

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-ID-009` | Guardian request made | Everyone who may approve or vouch for it (BR-ID-033); Administrators only when it waits for one (Q213, slice 9b) |
| `NTF-ID-010` | Guardian request approved, rejected or expired | The requester |
| `NTF-ID-011` | Delegation invitation | The invited address |
| `NTF-ID-012` | Delegation invitation accepted or declined | The inviter |
| `NTF-ID-013` | A delegation to you was created or ended (any reason) | The subject (or, under 18, their guardians and the subject if they have an account) and the delegate |
| `NTF-ID-014` | Club representatives blocked or unblocked | The athlete (if they have an account) and their guardians |
| `NTF-ID-015` | 18th birthday: guardian links ended | The person (if they have an account) and each former guardian |

## 9. Audit, privacy and logging

**Audit entries** (§2.8): delegation requested, approved (with verification method), vouched, rejected, request expired, revoked, stepped down, expired at 18; invitation sent, accepted, declined, revoked, expired; club block and unblock. Each names the account that acted and, for Administrator actions, that it was an Administrator.

**Personal data:** names, dates of birth and gender entered in "Add child" (Person); invited email (DelegationInvitation, cleared when it ends). The typed name stays on a request as section 3 says. Otherwise ended delegations keep only IDs, type, dates and reasons.

**Never logged:** names, dates of birth or emails from "Add child" and invitations; only person, delegation and invitation IDs.

## 10. Edge cases

- **18th birthday on 29 February:** in non-leap years the link ends at 00:00 on 28 February (Q42).
- **Missing date of birth:** treated as a minor (authorization.md §7), so guardian links stay effective; the nightly job does not expire them until a date exists.
- **Date of birth corrected across 18:** an Administrator-only change (BR-ID-025); the next request already uses the new date, and the job ends or keeps links accordingly.
- **Request on a child who turns 18 while pending:** the request expires that day with `end_reason = turned_18`; the now-adult can invite the requester as a trusted helper.
- **Overdue request that no job has ended yet:** the first attempt to approve, reject or cancel it answers 409 and also ends it, as the job would: `status = rejected` with `request_expired` or `turned_18`, no account in `ended_by_account_id`, an audit entry and `NTF-ID-010`. A guardian link past the 18th birthday is left to the job, which sends one notice for all of the person's links.
- **A decision while the approver's own guardian link ends:** whichever is saved first counts. If the link ended first, the request is not decided and the answer is 404.
- **Invitation at 18:** the job makes it when it ends the person's guardian links. A recorded email that is the sign-in email of anybody's account is not used either (BR-ID-018). A pending invitation is revoked if a new one is made, or if it stopped working when the links ended. A person with no guardian link left at 18 gets no invitation and can sign up (Q141). They must get their full history: the identity claim at sign-up, or the missing history request (identity-accounts.md `BR-ID-013`, `BR-ID-053`; not built yet, [#560](https://github.com/Judoliitto/judokisa-platform/issues/560)).
- **Same person requested twice by the same requester:** one non-ended delegation per (subject, delegate, type) — the second request returns the existing one.
- **Invitation accepted by someone who is already a delegate of that type:** the invitation is marked accepted and nothing new is created.
- **Invitee is under 18:** acceptance fails with 422 `delegate_too_young` (BR-ID-036).
- **Club membership ends or the club is merged:** that club's representatives drop out of "Who can act for me"; a block on a merged club moves to the kept club.
- **Two guardians add the same new child at the same moment:** one creates the child, the other gets a guardian request on them. Both transactions first update the row of the child's date of birth in `person_match_locks`, so the second runs again and finds the child.
- **"Add child" again while an overdue request is still open:** the old request is ended as above, and a new one is made. A request that was rejected or cancelled doesn't stop a new one either.
- **"Add child" repeated with the same `Idempotency-Key` after the request was approved:** 409 `already_guardian`. After the link or the request has ended: 409 `delegation_ended`.
- **Guardian is blacklisted or deactivated:** the link stays but cannot be used while they cannot sign in; Administrators can revoke it.
- **Custody dispute:** only an Administrator removes a guardian (BR-ID-039); the removed guardian is notified (NTF-ID-013).

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q46 — Registrant access after the relationship ends (answered) | Access ends with the relationship | BR-ID-046 |
| Q71 — How long a guardian request waits (answered) | Expires after 30 days | BR-ID-035 |
| Q72 — Minimum age of a delegate (answered) | 18 for guardians, coaches and trusted helpers | BR-ID-036 |
| Q73 — Where the turning-18 invitation goes (answered) | Only the person's own email, never a former guardian's address | BR-ID-043 |
| Q133 — Several persons match the added child (answered) | Nothing is created; contact the federation | BR-ID-049 |
| Q134 — Approving when there is no guardian and no club vouching yet (answered) | Only an Administrator, through the API | BR-ID-033 |
| Q135 — Coaches in "Who can act for me" before coach links are built (answered) | Shown by name, no rights | BR-ID-047 |
| Q141 — Who gets the invitation at 18 (answered) | Only a person whose guardian links the job ends | BR-ID-043 |
| Q136 — Club in "Add child" (answered) | Optional, from the approved clubs | BR-ID-051 |
