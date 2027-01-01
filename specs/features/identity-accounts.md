# Identity and accounts

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `ID` (shared with `features/delegations.md`) |
| **Requirements** | [§4.14](../requirements/4.14-accounts-and-sign-in.md), [§4.16](../requirements/4.16-identity-and-delegation.md) (sign-up, claims, child logins), [§3 Person, Account](../requirements/3-core-entities.md), [§5 Age Rules](../requirements/5-business-rules.md#age-rules) |
| **UX flows** | F3; F6 step 1; F4 (guardian invite to a child) |
| **Depends on** | [ADR-0004](../adr/0004-identity-service.md), [domain-model.md](../domain-model.md) §3, [authorization.md](../authorization.md) §3, §6–§8, [privacy-and-data.md](../privacy-and-data.md), [api/conventions.md](../api/conventions.md) |
| **Last updated** | 25.12.2026 |

## 1. Goal

Let everyone who needs a login get one without a password, and tie it to exactly one Person, so a child's history from their first competition follows them into their own account. Covers signing in, signing up, claiming an existing identity, guardian-made logins for children, sessions and the person's own profile.

## 2. Scope

**In scope**
- Sign-in with email one-time code, passkeys, Google, Apple and Microsoft, on Judokisa's own screens (ADR-0004)
- Sessions: lifetime, sign out, sign out everywhere
- Sign-up: first-time profile, under-13 block, matching against existing Persons, identity claims, their approval and expiry
- The missing history request on the own profile
- Claim invitations: a guardian (or Administrator) invites a person without a login to create one for their existing Person
- Account settings: sign-in email change, sign-in methods, language
- Profile editing (field rules from authorization.md §6), missing date of birth, profile picture
- What blacklisting and deactivation do (the admin screens are in `features/admin.md`)

**Out of scope**
- Guardian, coach and trusted helper links, "Who can act for me", club blocks, turning 18 — `features/delegations.md`
- Club membership and Club Representatives — [features/clubs.md](clubs.md)
- Admin user search, role assignment, blacklist and deactivation screens, duplicate merge — `features/admin.md`
- Data export and erasure — privacy-and-data.md §5
- Public page visibility and picture reports — `features/competitor-record.md`, `features/admin.md`
- Second sign-in factor (Q40: not in the first version); strong electronic identification (§4.14: later); "Sign in with Judokisa" for outside apps (later ADR)
- Magic links (ADR-0004: email code only in the first version)

## 3. Data

Entities are defined in domain-model.md §3. Specific to this feature:

| Entity | Field / derived value | Notes |
|---|---|---|
| Account | `notification_email` | The account's one verified email: used for email-code sign-in, notifications, and as the person's contact email (BR-ID-024) |
| Account | `created_by` | `self` (first-time profile), `guardian` (guardian invite), `administrator` (admin invite), `claim_invitation` (turned-18 invite) |
| Person | `email` | Contact email only for persons **without** an account (e.g. a child's own address recorded by a guardian) |
| IdentityLink | one row per identity-service user | All sign-in methods of one account share one identity-service user (linked by verified email), so normally one row |
| IdentityClaim *(new)* | `claimant_account_id`, `claimed_person_id`, `provisional_person_id`, `status` enum(pending, approved, rejected, cancelled, expired), `decided_by_account_id`, `decided_at`, `approver_kind` enum(guardian, club_representative, administrator), `admin_only` bool | A sign-up that matched an existing Person (BR-ID-013). The Administrator queue shows it through a ReviewItem of kind `identity_claim` |
| ReviewItem | `kind` gains `missing_history` | A missing history request in the Administrator queue (BR-ID-053). Holds the requester's account and Person IDs |
| ClaimInvitation | `kind` gains `admin_invite` | Expires 14 days after sending (BR-ID-019) |
| Session *(new)* | `id`, `account_id`, `created_at`, `last_used_at`, `revoked_at` | Judokisa's record of a signed-in device, so a session can end after 30 idle days (BR-ID-007). The refresh token itself is held only in the HttpOnly cookie, never stored |

Retention: provisional Persons merged by an approved claim keep only `merged_into_person_id` (domain-model.md). Expired and used claim invitations: privacy-and-data.md §4 (Q49).

## 4. API

Paths are under `/api/v1`. Visitor operations (`session.manage`, `account.create`, `claim_invitation.accept`) take no credential, except as noted. All are `first-party` (`x-public-api`). The four operations with *Local* in the name are mock sign-in, which staging has too until slice 0c (BR-DEV-005).

| operationId | Method and path | Permission action | Notes |
|---|---|---|---|
| `getLocalKeys` | `GET /auth/local/jwks` | `session.manage` | Local issuer public keys only (developer-experience.md §5.4) |
| `listLocalPersonas` | `GET /auth/local/personas` | `session.manage` | Local shortcuts from sample-data.md §1.1 |
| `signInLocalPersona` | `POST /auth/local` | `session.manage` | Local shortcut account ID. Sets session cookie and returns access token |
| `signInLocalEmail` | `POST /auth/local/email` | `session.manage` | Local "Sign in with another email" without a code. An address with an account sets the session cookie; a new address returns an access token for `createAccount` only and `accountState` `needs_profile` |
| `startEmailSignIn` | `POST /auth/email-code` | `session.manage` | Body: email. Always 202 (BR-ID-004) |
| `verifyEmailSignIn` | `POST /auth/email-code/verify` | `session.manage` | Body: challenge ID, code. Sets the session cookie; returns access token and `accountState` (`active`, `needs_profile`, `needs_date_of_birth`) |
| `startPasskeySignIn` | `POST /auth/passkey` | `session.manage` | Returns WebAuthn request options |
| `verifyPasskeySignIn` | `POST /auth/passkey/verify` | `session.manage` | As `verifyEmailSignIn` |
| `startSocialSignIn` | `GET /auth/social/{provider}` | `session.manage` | `provider`: google, apple, microsoft. 302 to the provider through the identity service |
| `completeSocialSignIn` | `GET /auth/social/callback` | `session.manage` | Exchanges the code in the backend, sets the cookie, 302 back to the site |
| `refreshSession` | `POST /auth/refresh` | `session.manage` | Credential: session cookie only. Returns a new access token |
| `signOut` | `POST /auth/sign-out` | `session.manage` | Revokes this session; clears the cookie |
| `createAccount` | `POST /accounts` | `account.create` | Credential: access token of an identity with no account. Body: first-time profile **or** claim invitation token (BR-ID-010) |
| `previewClaimInvitation` | `POST /claim-invitations/preview` | `claim_invitation.accept` | Body: token. Returns the invited person's first name and the inviter's first name, for the landing page |
| `getMyAccount` | `GET /me` | `account.manage` | Account, own Person summary, roles, pending claim |
| `updateMyAccount` | `PATCH /me` | `account.manage` | Language |
| `startEmailChange` | `POST /me/email-change` | `account.manage` | Sends a code to the new address; always 202 |
| `verifyEmailChange` | `POST /me/email-change/verify` | `account.manage` | 409 `email_in_use` if another account has it |
| `listMySignInMethods` | `GET /me/sign-in-methods` | `account.manage` | Email code, linked social providers, passkeys |
| `linkSocialSignIn` | `POST /me/sign-in-methods/social/{provider}` | `account.manage` | Returns the provider address; completes in `completeSocialSignIn` |
| `startPasskeyRegistration` | `POST /me/passkeys` | `account.manage` | |
| `finishPasskeyRegistration` | `POST /me/passkeys/verify` | `account.manage` | |
| `removeSignInMethod` | `DELETE /me/sign-in-methods/{methodId}` | `account.manage` | Not the email method (BR-ID-006) |
| `signOutEverywhere` | `POST /me/sign-out-everywhere` | `account.manage` | |
| `getPerson` | `GET /persons/{personId}` | `person.view` | Fields shaped by authorization.md §8 |
| `updatePerson` | `PATCH /persons/{personId}` | `profile.edit` | `If-Match`. Per-field rules (BR-ID-022) |
| `createPictureUpload` | `POST /persons/{personId}/picture-upload` | `profile.edit` | Returns a pre-signed upload address; processing is asynchronous |
| `removePicture` | `DELETE /persons/{personId}/picture` | `profile.edit` | Back to the initials avatar |
| `listIdentityClaims` | `GET /identity-claims` | `identity_claim.approve` | Pending claims the caller may decide |
| `approveIdentityClaim` | `POST /identity-claims/{claimId}/approve` | `identity_claim.approve` | |
| `rejectIdentityClaim` | `POST /identity-claims/{claimId}/reject` | `identity_claim.approve` | |
| `cancelMyIdentityClaim` | `POST /me/identity-claim/cancel` | `account.manage` | The claimant withdraws |
| `requestMissingHistory` | `POST /me/missing-history` | `account.manage` | Always 202 with the same answer (BR-ID-053). An Administrator resolves it with `person.merge` on the admin screens (`features/admin.md`). Not built (#560) |
| `createClaimInvitation` | `POST /persons/{personId}/claim-invitations` | `claim_invitation.create` | Body: email. `Idempotency-Key` |
| `revokeClaimInvitation` | `POST /claim-invitations/{invitationId}/revoke` | `claim_invitation.create` | |

`GET` caching: all `private`. The operations are added to `api/openapi.yaml` when this spec is approved.

**Session cookie.** The refresh token is kept in a `__Secure-` cookie with `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. Scripts never see it, and it is sent only to `refreshSession` and `signOut`, so it cannot be used as a credential anywhere else. The access token lives in page memory only (not in browser storage). This adds a row to api/conventions.md §9.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Sign in | Normal | Email field and "Send code"; buttons for passkey, Google, Apple, Microsoft | F3 |
| Sign in | Rate limited | "Too many attempts, try again in N minutes" | F3 |
| Code entry | Normal / wrong code / expired | Code field; "wrong code, N attempts left"; "code expired — send a new one" | F3 |
| Sign in | Blacklisted or deactivated | Neutral message: "You can't sign in with this account. Contact the federation" — no reason given | F3 |
| First-time profile | Normal | First name, last name, date of birth, gender, club (optional); privacy notice link; language follows the UI | F3 |
| First-time profile | Under 13 | "Ask your guardian to create your login" with a short how-to; nothing is saved | F3 |
| First-time profile | Possible existing record | "We may already have your competition history. We've asked [your guardian / your club / the federation] to confirm." No details of the record | F3, F6 |
| My profile | Claim pending / rejected / expired | Banner with status; site usable meanwhile | F6 |
| My profile | Missing history | "Is some of your history missing?" ("Puuttuuko sinulta historiaa?"). After sending, always the same answer: the request was received and an Administrator will check it | F6 |
| Date of birth missing | Normal | Asked once after sign-in before anything else; explains why | F3 |
| Claim invitation landing | Signed in | Asks to sign out first; shows no names (Q143) | F4 |
| Claim invitation landing | Valid / expired / used / revoked | "Sanna invited you to create your own login for Iida" + sign-in options; or an explanation and "ask for a new invitation" | F4 |
| My people → person | Invitation | "Invite to own login" (email field); pending invitation with resend / revoke | F4 |
| Claims to decide | List / empty | For guardians and Club Representatives: who wants to claim whom, approve / reject; empty state | F6 |
| My profile | Normal / read-only fields | Editable fields per capability; others shown read-only with the reason ("only a guardian can change this") | F6 |
| Sign-in and security | Normal | Sign-in email (change), linked methods (remove), passkeys (add / remove), "sign out everywhere" | — |

## 6. Business rules

### Sign-in

| ID | Rule | Source |
|---|---|---|
| `BR-ID-001` | Sign-in methods are email one-time code, passkeys, Google, Apple and Microsoft. There are no passwords and no password reset | §4.14, ADR-0004 |
| `BR-ID-002` | An email is verified (by a code, or by a provider that marks it verified) before it is used for sign-in or notifications. One verified email belongs to one account | §4.14, §4.16 |
| `BR-ID-003` | Sign-ins with the same verified email belong to the same account. Microsoft is linked only when its token marks the email verified; otherwise the user signs in with an email code and links Microsoft from Sign-in and security | §4.14, ADR-0004 rule 3 |
| `BR-ID-004` | Starting an email sign-in answers the same way whether or not an account exists, and whether or not it is blacklisted | §7 Security |
| `BR-ID-005` | Records refer to the Judokisa account ID only; the identity service's user ID appears only in IdentityLink | ADR-0004 rule 2 |
| `BR-ID-006` | Email-code sign-in to the account's verified email always works and cannot be removed; other methods can be added and removed freely | §4.14 |

### Sessions

| ID | Rule | Source |
|---|---|---|
| `BR-ID-007` | Access tokens last at most 60 minutes. The session is renewed with a refresh token held only in the HttpOnly session cookie. It extends with use: it ends after 30 days without use, and at the latest when the refresh token expires (180 days after sign-in). The identity service cannot do the 30-day idle limit itself, so Judokisa records each session's last use and refuses and revokes an idle one (Q57) | §7 Security |
| `BR-ID-008` | Sign out ends the session on that device; sign out everywhere ends every session of the account | §7 Security |
| `BR-ID-009` | A blacklisted or deactivated account cannot sign in, and requests with its existing access tokens get 401 from the next request on (authorization.md §3) | §4.14 |

### Sign-up and claims

**Local slice 2 (Q102):** Until the approved notice and identity claims are available, first-time sign-up shows a development placeholder without a notice link, records `draft` to mean no finalized notice was shown, omits club and creates a new Person without matching. The marker is not consent. The local sign-in email stays on the mock identity. Before real-user sign-up, replace the placeholder and address identity claims and duplicates ([#560](https://github.com/Judoliitto/judokisa-platform/issues/560); it follows [#141](https://github.com/Judoliitto/judokisa-platform/issues/141)); Q11 remains open.

| ID | Rule | Source |
|---|---|---|
| `BR-ID-010` | A verified identity becomes an account only through `createAccount`, with either a first-time profile or a valid claim invitation token. Until then it can call nothing else | ADR-0004 |
| `BR-ID-011` | The first-time profile requires first name, last name, exact date of birth and gender; club is optional. The privacy notice version shown is recorded | §3 Person, privacy-and-data.md §6 |
| `BR-ID-012` | A person under 13 on the day (exact date of birth, Finnish time) cannot sign up without a claim invitation: no Account or Person is created, the entered data is not stored, and the identity-service user is deleted | §4.16, §5 Age Rules, hard rule 4 |
| `BR-ID-013` | A first-time profile is matched against existing Persons on normalized name (ignoring case, accents, apostrophes and extra spaces, with a hyphen as a space; Q140) and date of birth (the club narrows the match when given). No match: a new Person and an active account. A match: the account gets a new **provisional** Person and an IdentityClaim on the matched Person is created (Q55) | §4.16 |
| `BR-ID-014` | The sign-up response never shows any data of the matched Person, and is the same for one or several matches | §7 Privacy by Design |
| `BR-ID-015` | A claim is approved or rejected by a guardian of the claimed person (effective delegation with `add_guardian`), a Club Representative of a club where the claimed person has a confirmed membership and has not blocked the club (18 or over, BR-CLB-020), or an Administrator. It is **Administrator-only** when several Persons matched, the claimed person already has an account, or the claimed person is blacklisted | §4.16, authorization.md §6.3 |
| `BR-ID-016` | Approving a claim merges the provisional Person into the claimed Person (the claimed one is kept) and links the account to it. Rejecting keeps the provisional Person as the account's Person. Either way the claimant is notified | §4.16 |
| `BR-ID-017` | A pending claim gives no access to the claimed Person's data, history or registrations. While it is pending the claimant, including a 13–17-year-old, may use the account and register themselves with the provisional Person (Q55); on approval the guardians see those registrations | §5 Delegation Rules, Q55 |
| `BR-ID-018` | A guardian with `add_guardian`, or an Administrator, can invite a Person without an account to create one, at any age. The email must not belong to any account (409 `email_in_use`), so a guardian cannot reuse their own | §4.16 |
| `BR-ID-019` | A claim invitation is single-use, expires 14 days after sending, and can be revoked. A new invitation for the same Person revokes the previous one. Redeeming it links the new account directly to the invited Person: no matching and no approval. The redeemer may sign in with any method whose verified email is not used by another account. The invitation works only while whoever made it could still make it: an effective guardian or an Administrator, with an active account (`BR-NTF-013`, Q138). Otherwise it is refused as revoked | §4.16 |
| `BR-ID-020` | The `turned_18` invitation (issued by `features/delegations.md`) is redeemed the same way | §4.16 |
| `BR-ID-021` | A person who signs up and matches the Person of a blacklisted account gets an Administrator-only claim, never a silent new account for that Person | §4.14 |

### Claim expiry and missing history

Not built yet: these rules belong to [#560](https://github.com/Judoliitto/judokisa-platform/issues/560), which is in no agreed slice (Markus, 25.12.2026).

| ID | Rule | Source |
|---|---|---|
| `BR-ID-052` | A claim that nobody approves or rejects within 30 days of its creation expires (`status = expired`), also an Administrator-only one. From then on it can't be approved, whether or not a job has run. The claimant is told, and their account keeps working on the provisional Person | §4.16 |
| `BR-ID-053` | A signed-in user can ask from their own profile, "Is some of your history missing?", and only about themselves. It covers a name spelled differently, a record with no date of birth, an expired claim, and an account made before claims existed. The request goes to the Administrator queue. An Administrator finds the record and merges the two (`person.merge`). The answer is always the same and never says whether a matching record exists (as `BR-ID-014`). Until it is decided the request gives no access | §4.16, §7 Privacy by Design |
| `BR-ID-054` | Merging an account's Person into an existing record, by a claim or a missing history request, never widens guardian rights and never skips an age rule. The kept Person's own guardian links stay as they are. A guardian or other delegation **for** the merged-away Person is not carried over: it ends with `end_reason = merged`, and can be asked for again. A merge never makes a delegation effective that wasn't. Links in which the merged-away Person is the **delegate** move to the kept Person, and count only while the age rules allow them. Age rules use the kept Person's date of birth; if it has none, the account holder's date is saved on it. If the two dates differ, the Administrator settles which is right before merging (`BR-ID-025`). A merge never gives an uninvited account to a person under 13 (`BR-ID-012`) | §4.16, §5 Age Rules, hard rule 4 |

### Profile

| ID | Rule | Source |
|---|---|---|
| `BR-ID-022` | Who may change which Person field follows authorization.md §6.2–§6.3. A request that changes any field the caller may not change is refused as a whole (403), never partly applied | §2.6 |
| `BR-ID-023` | A person with no date of birth (migrated) is asked for it right after sign-in, before anything else, and is treated as a minor until it is entered. While it is empty, the person themselves or a guardian may enter it | §3 Person, authorization.md §7 |
| `BR-ID-024` | An account holder's contact email is their account's verified email; changing it needs a code sent to the new address, and the old address is told. `Person.email` is used only for persons without an account | §4.14 |
| `BR-ID-025` | Once set, a date of birth change that would move the person across the 13 or 18 threshold today can be made only by an Administrator (Q58). Other identity-field changes follow BR-ID-022 | Hard rule 4 |
| `BR-ID-026` | A profile picture is set by the person if 13 or older, or by a guardian or trusted helper; for a child under 13 only by a guardian. Uploads (JPEG, PNG or HEIC, up to 10 MB) are cropped square, resized, stripped of all metadata, and the original is deleted after processing | §3 Person |
| `BR-ID-027` | The language preference is saved on the account (default Finnish) and used for signed-in screens, emails and push messages. On public pages the address decides the language, with no automatic switch; switching the language with the link saves the preference (Q90) | §4.15 |

### Blacklist and deactivation

| ID | Rule | Source |
|---|---|---|
| `BR-ID-028` | Blacklisting an account blocks sign-in at the identity service and in the API, ends its sessions, and blocks new sign-up with its email | §4.14 |
| `BR-ID-029` | Deactivation blocks sign-in and ends sessions like a blacklist, without blocking the email; reactivation restores the account as it was. Neither changes the Person, its history, or what guardians may do for it | §4.14 |
| `BR-ID-030` | An Administrator may change an account's sign-in email after checking the person's identity outside Judokisa (lost email access, Q56). The Administrator must record how the identity was checked (club, phone, in person or other, with a note); it goes to the audit entry. Both addresses are told | §4.14 |

## 7. Acceptance criteria

People from sample-data.md. "Today" is fixed per test.

### `AC-ID-001` — Sign-in start reveals nothing
Verifies: `BR-ID-004`
```gherkin
When a visitor starts an email sign-in for sanna.lehtinen@example.com (an account exists)
And another for an address no account uses
Then both answers are 202 with identical bodies
```

### `AC-ID-002` — Google and email code reach the same account
Verifies: `BR-ID-003`
```gherkin
Given Sanna Lehtinen has an account and signs in with Google using sanna.lehtinen@example.com
When she signs in with an email code to the same address
Then she is signed in to the same account and sees Eetu and Iida in My people
```

### `AC-ID-003` — A child under 13 cannot sign up alone
Verifies: `BR-ID-012`
```gherkin
Given today is 22.11.2026
When someone signs up with an email code and enters Eetu Lehtinen, born 14.3.2017
Then the answer is 422 "under_13_needs_guardian"
And no Account or Person is created and the identity-service user is deleted
```

### `AC-ID-004` — Teen claims her existing identity
Verifies: `BR-ID-013`, `BR-ID-015`, `BR-ID-016`
```gherkin
Given Aino Koskinen (born 21.5.2011) exists without an account, and Tiina Koskinen is her active guardian
When Aino signs up and enters her name and date of birth
Then her account is created with a provisional Person and a pending claim
When Tiina approves the claim
Then Aino's account is linked to the existing Person and she sees her 7 competitions
```

### `AC-ID-005` — A pending claim gives nothing
Verifies: `BR-ID-017`, `BR-ID-014`
```gherkin
Given Aino's claim is pending
Then the sign-up answer contained no data of the matched Person
And Aino's requests for the matched Person's profile and registrations answer 404
```

### `AC-ID-006` — Unrelated people cannot decide a claim
Verifies: `BR-ID-015`
```gherkin
Given Aino's claim is pending and Aino is a confirmed member of Seinäjoen JS
When Mikko Rantanen (Club Representative of Tampereen Judo) tries to approve it
Then the answer is 404
And a Club Representative of Seinäjoen JS may approve it
```

### `AC-ID-007` — Guardian invites a child to their own login
Verifies: `BR-ID-018`, `BR-ID-019`
```gherkin
Given Eetu Lehtinen (9) has no account and Sanna is his guardian
When Sanna invites Eetu at eetu.lehtinen@example.com
And Eetu opens the link and signs in with that address
Then Eetu's new account is linked to his existing Person with no claim or approval
And the invitation can't be used again
```

### `AC-ID-008` — Invitation to an address in use is refused
Verifies: `BR-ID-018`
```gherkin
When Sanna invites Eetu at sanna.lehtinen@example.com
Then the answer is 409 "email_in_use" and no invitation is sent
```

### `AC-ID-009` — Expired invitation
Verifies: `BR-ID-019`
```gherkin
Given Sanna invited Eetu on 1.11.2026 and today is 22.11.2026
When the link is opened
Then the landing page says it has expired and nothing is created
```

### `AC-ID-010` — Teen cannot change her identity fields
Verifies: `BR-ID-022`
```gherkin
Given Iida (14) is signed in
When she changes her phone number and her date of birth in one request
Then the answer is 403 and neither change is saved
When she changes only her phone number
Then it is saved
```

### `AC-ID-011` — Missing date of birth is asked first
Verifies: `BR-ID-023`
```gherkin
Given referee Sami Vuorinen was migrated without a date of birth and has an account
When he signs in
Then accountState is "needs_date_of_birth" and other operations answer 409 until he enters it
And until then he is treated as a minor
```

### `AC-ID-012` — Date of birth change across 18 needs an Administrator
Verifies: `BR-ID-025`
```gherkin
Given today is 22.11.2026 and Kasper Ojala is born 2009 (17)
When his guardian changes his date of birth to one that makes him 18 today
Then the answer is 403 "admin_required"
When an Administrator makes the change
Then it is saved and audit-logged
```

### `AC-ID-013` — Sign-in email change is verified
Verifies: `BR-ID-024`
```gherkin
Given Jari Mäkelä signs in with jari.makela@example.com
When he changes it to a new address and enters the code sent there
Then the new address is his sign-in and contact email
And a notice is sent to jari.makela@example.com
```

### `AC-ID-014` — Blacklisted account is shut out
Verifies: `BR-ID-009`, `BR-ID-028`
```gherkin
Given an account is signed in on two devices
When an Administrator blacklists it
Then its next API request answers 401 and its sessions can't be refreshed
And a new sign-up with the same email is refused
```

### `AC-ID-015` — Session cookie is not a credential elsewhere
Verifies: `BR-ID-007`
```gherkin
Given Sanna is signed in
When a request to GET /me carries only her session cookie
Then the answer is 401
And the cookie is not readable from page scripts
```

### `AC-ID-016` — Sign out everywhere
Verifies: `BR-ID-008`
```gherkin
Given Mikko is signed in on his phone and laptop
When he signs out everywhere on the laptop
Then refreshing the session on the phone fails and he must sign in again
```

`AC-ID-034` to `AC-ID-037` set up their own records: in the seeded sample data Aino already has a login and Tiina's request is only pending. Aino's record here is as in `AC-ID-004`: no account, and Tiina is its active guardian.

### `AC-ID-034` — An undecided claim expires
Verifies: `BR-ID-052`
```gherkin
Given Aino's claim was created on 22.11.2026 and nobody has decided it
When 30 days have passed
Then the claim is expired and Aino is told
And neither Tiina nor an Administrator can approve it
And Aino's account keeps working on the provisional Person
```

### `AC-ID-035` — Asking for missing history reveals nothing
Verifies: `BR-ID-053`
```gherkin
Given Aino signed up as "Ayno Koskinen", so she has a provisional Person and no claim
And no earlier record of Mikko Rantanen is missing
When each of them asks "Is some of your history missing?" on their profile
Then both get the same answer
And both requests are in the Administrator queue
And Aino still cannot see the existing record
When an Administrator finds Aino's record and merges the two
Then Aino sees her 7 competitions
```

### `AC-ID-036` — A merge does not widen guardian rights
Verifies: `BR-ID-054`
```gherkin
Given Tiina is the guardian of Aino's existing record
And Sanna Lehtinen has a pending guardian request for Aino's provisional Person
When an Administrator merges the provisional Person into the existing record
Then Tiina's link is as it was
And Sanna's request ends as merged and gives no access
```

### `AC-ID-037` — A merge keeps the age rules
Verifies: `BR-ID-054`, `BR-ID-012`
```gherkin
Given Sanna Lehtinen's account has a provisional Person that is Eetu's guardian
And her older record has no date of birth
When an Administrator merges the two
Then Eetu's guardian link moves to the older record
And Sanna's date of birth is saved on it
Given instead the two records' dates of birth differ
Then they are not merged until the Administrator has settled which date is right
And a link that moved gives no access if that date makes her under 18
Given an account's provisional Person and a record whose date of birth says under 13
When an Administrator tries to merge them and the account was not invited
Then the merge is refused
```

## 8. Notifications

Defined in `features/notifications.md`.

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-ID-001` | Email sign-in code | The address entered (sent by the identity service with Judokisa's texts) |
| `NTF-ID-002` | Email change code | The new address |
| `NTF-ID-003` | Sign-in email changed (by the user or an Administrator) | The old address (and the new one when an Administrator changed it) |
| `NTF-ID-004` | New sign-in method linked or passkey added | The account |
| `NTF-ID-005` | Identity claim waiting for a decision | Those who may decide it (BR-ID-015); Administrators see it in their queue |
| `NTF-ID-006` | Identity claim approved, rejected or expired | The claimant |
| `NTF-ID-007` | Claim invitation | The invited address |
| `NTF-ID-008` | Claim invitation accepted | The inviting guardian or Administrator |
| `NTF-ID-016` | An Administrator invited a minor to their own login (slice 9b) | The child's guardians |

## 9. Audit, privacy and logging

**Audit entries** (§2.8): account created (with `created_by`); identity claim requested, approved, rejected, cancelled, expired; missing history request made and resolved; claim invitation created, accepted, revoked, expired; Person merge from a claim or a missing history request; account blacklisted, unblacklisted, deactivated, reactivated. **Added to §2.8 by this spec:** sign-in email changes, sign-in method links and removals, and changes to identity fields (name, date of birth, gender, nationality, grade) — these protect the age rules and help investigate account takeover. An Administrator's change of somebody else's contact details is recorded by field name, without values (features/admin.md BR-ADM-007).

**Personal data:** first-time profile fields (Person), sign-in email (Account), invited email (ClaimInvitation, erased when it ends). Under-13 sign-up attempts store nothing (BR-ID-012). Profile pictures: processed image only.

**Never logged:** email addresses, codes, tokens, the session cookie, names or dates of birth from sign-up — only account, person, claim and invitation IDs (hard rule 2). Sign-in failures are counted as metrics by reason.

## 10. Edge cases

- **Birthday thresholds:** a person who turns 13 today can sign up today (Finnish time, from 00:00). 29 February birthdays reach an age on 28 February in non-leap years (Q42).
- **Under-13 retry with a false date:** cannot be prevented technically. If a match then finds the real Person, the claim goes to a guardian, who sees the claimant's entered data.
- **Claimed Person merged or erased while a claim is pending:** the claim is cancelled; the claimant keeps the provisional Person and is told.
- **Claim expires:** the same as a rejection for the account: it keeps the provisional Person. The user can still ask for their missing history (BR-ID-053).
- **Two pending claims on one Person:** both stay pending; approving one cancels the others.
- **Provisional Person registered for a competition before approval:** the merge moves the registration to the claimed Person; a resulting duplicate entry in the same category is flagged to the organizers, not removed.
- **Guardian's delegation ends (child turns 18) while a claim is pending:** the guardian can no longer decide it; the other approvers still can.
- **Invited address is taken by another sign-up before the invitation is redeemed:** redemption with that address fails with 409; the guardian can invite another address.
- **The inviting guardian can no longer act for the person** (the link ended, or the person turned 18) while the invitation is pending: the invitation no longer works, as if revoked. Otherwise a former guardian could take an adult's account.
- **Social provider email changes later:** the link is by provider subject, not email, so sign-in keeps working; the account email is unchanged.
- **Deactivated or blacklisted minor:** guardians keep acting for the Person (BR-ID-029).
- **Lost access to the sign-in email and no other method:** Administrator recovery (BR-ID-030, Q56).
- **Identity service unavailable:** sign-in fails with 503 and a clear message; public pages keep working (operations.md §8).

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q40 — Second factor for federation roles | Not required; passkeys available | BR-ID-001 |
| Q55 — Account while an identity claim is pending (answered) | Account works at once with a provisional Person, also for 13–17; merged on approval | BR-ID-013, BR-ID-016, BR-ID-017 |
| Q56 — Recovery when the sign-in email is lost (answered) | Administrator changes the email after an identity check, recorded on the admin screen | BR-ID-030 |
| Q57 — How long a session lasts (answered) | 30 days without use; outer limit 180 days | BR-ID-007 |
| Q58 — Date of birth changes across the 13 or 18 threshold (answered) | Administrator only | BR-ID-025 |
| Q74 — Is the date of birth verified anywhere (answered) | Not in the first version; SuomiSport once the sync exists | BR-ID-025 |
| Q145 — Who may change an existing date of birth (on hold) | BR-ID-025 stays; changes are audit-logged | BR-ID-025 |
