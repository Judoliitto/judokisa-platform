# Authorization

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `AUTH` |
| **Requirements** | [§2](requirements/2-roles-and-permissions.md), [§4.14](requirements/4.14-accounts-and-sign-in.md), [§4.16](requirements/4.16-identity-and-delegation.md), [§4.19](requirements/4.19-open-api.md), [§5 Age Rules](requirements/5-business-rules.md#age-rules), [§5 Delegation Rules](requirements/5-business-rules.md#delegation-rules) |
| **Depends on** | [permissions.yaml](permissions.yaml), [domain-model.md](domain-model.md), [ADR-0004](adr/0004-identity-service.md), [architecture.md](architecture.md) |
| **Last updated** | 2.1.2027 |

How every request is decided: who the caller is, which roles and relationships they have, and how `permissions.yaml` plus the delegation and age rules turn that into allow or deny. Feature specs refer here for "who may"; they define only their own `conditions`.

## 1. Goal

One authorization layer in the backend decides every request — from Judokisa's own frontend, an outside app or JudoShiai — before any domain logic runs (AGENTS.md hard rule 1, architecture.md §2). The rules are data (`permissions.yaml`) plus a small, fixed set of relationship and age checks defined here, so they can be tested exhaustively and changed in one place.

## 2. Scope

**In scope**
- Caller types (principals) and how a request is mapped to one
- The decision procedure: roles, scopes, delegation capabilities, age rules, blocks
- Read visibility of personal data (which fields a caller sees)
- List filtering, error responses, caching, and how decisions are tested

**Out of scope**
- Sign-in methods and tokens — ADR-0004 and `features/identity-accounts.md`
- How delegations are requested and verified — `features/identity-accounts.md`
- Feature-specific `conditions` (registration window, draft visibility, …) — the feature spec named in `permissions.yaml`
- Rate limits — `operations.md`
- "Sign in with Judokisa" consent and app levels for user-delegated apps — later ADR; section 9 only reserves the hook

## 3. Principals

Every request is resolved to exactly one principal before authorization.

| Principal | How it is recognised | Acts as | Notes |
|---|---|---|---|
| **Visitor** | No credential | role `public` | |
| **Public-read app** | App key (AppClient kind `public_read`) | role `public` | The key only identifies the app and sets its rate limit tier; it adds no permissions (§4.19) |
| **Account** | Identity-service access token, verified (signature, issuer, audience, expiry), mapped to the account through IdentityLink | the account's roles and relationships (section 4) | Group or role claims inside the token are ignored: Cognito never decides permissions (ADR-0004). A blacklisted or deactivated account is treated as no credential (401) |
| **Results client** | App credential of an AppClient of kind `competition_results` | no role: two actions on that one competition, nothing else | Issued by a Competition Manager (§4.7, Q225). Only `results.upload` and `results.view_upload_status`. Ends when the credential is revoked or the competition is completed or cancelled (§4.7, features/competitions.md BR-CMP-021, BR-CMP-022) |
| **New identity** | Verified identity-service access token with no IdentityLink yet | role `public`, plus `account.create` | Only between first sign-in and account creation (features/identity-accounts.md BR-ID-010) |
| **Action token** | Single-purpose link token (ActionToken) | the one operation the token was issued for, on that one record | `referee_response` → `referee_invitation.respond` for one invitation. `claim_invitation` tokens are not a principal: a New identity sends the token in the body of `createAccount`, and the token decides which Person the account is linked to. Only the hash is stored. Expired, revoked or used tokens give 401, except `claim_invitation` tokens, whose answers are those of `previewClaimInvitation` (404 or 409) |

**Public data needs no credential.** Every action granted to `public` works without signing in and without an app key; an app key identifies the app and has a limit of its own (§4.19). During the API pilot, an environment can be closed to callers without a key, who can then only read the API description ([features/open-api.md](features/open-api.md), Q172, Q181). Staging is open (Q208).

**A key gives no more than a visitor has, and only what is offered to outside apps:** the operations marked `public-read` or `app-key` (`BR-API-017`).

A request carries at most one credential. If it carries more than one (e.g. a token and an app key), the request is rejected with 400 rather than guessing which one counts.

## 4. Caller context

For an Account principal, the backend loads once per request:

| Fact | From | Used for |
|---|---|---|
| `account_id`, `person_id` | Account | `self` scope; "own" records |
| Federation roles | AccountRole | `all` grants |
| Competition roles | CompetitionStaff rows with `removed_at` null | `competition` scope |
| Club roles | ClubRepresentative rows with `removed_at` null | `club` scope |
| Referee | Person `referee_license_level` set | role `referee` (§2.5) |
| Acts-for set | Effective Delegations where the caller is the delegate (section 6) | `own` scope and capabilities |
| Caller's age | Person `date_of_birth` | Age rules (section 7) |

A stored federation or competition role that `permissions.yaml` doesn't have, such as a dropped one, is left out of the context. It gives no rights and never fails the request.

No part of this context is cached across requests in the first version: a removed role, revoked delegation or new block takes effect on the caller's next request. (Each fact is one indexed lookup; this is cheap enough on DSQL and avoids a cache-invalidation problem. Revisit only if measurements say so.)

## 5. Decision procedure

`authorize(principal, action, resource) → allow | deny(reason)`

1. **Unknown action** (not in `permissions.yaml`) → deny. An operation without `x-permission` fails the build (section 11).
2. **Status:** action `on_hold` or `legacy` → deny for everyone.
3. **Principal restriction:** Results client and Action token principals are allowed only their listed actions on their one record (section 3); anything else → deny.
4. **Roles:** expand the caller's roles with inheritance (`public` ⊂ `signed_in` ⊂ every other role). `open` entries count as not granted.
5. **Scope:** allow if **any** granted (role, scope) pair covers the resource (section 5.1). Competition and club roles normally cover their own competition or club. A competition role never covers creating a competition (BR-CMP-006). An assignment is effective while its staff row has no removal timestamp.
6. **Capability:** if the only covering grant is `own` through a delegation, or `club`, the relationship must also have the capability the action needs (section 6).
7. **Age rules:** apply section 7 to the caller and the subject person.
8. **Conditions:** the feature's `conditions` for the action (time windows, visibility…) are checked last by the feature module, through the same layer, and produce their own reason codes. One is decided here, from the scope facts: access that ends when the competition is completed or cancelled (`BR-AUTH-017`). If the facts don't tell whether it has ended, a competition role or results client doesn't get it.

The first failing step gives the deny reason. Reasons are for logs, metrics and tests; the response to the caller follows section 10.

### 5.1 Scopes per resource

What "inside the scope" means for each kind of resource. A resource is described to the layer by its scope facts (competition, clubs, persons, creator), loaded by the operation before the check.

| Resource | `own` covers it when… | `self` | `club` covers it when… | `competition` |
|---|---|---|---|---|
| Person (profile, record, delegations) | the person is the caller, or in the caller's acts-for set | the person is the caller | the person has a **confirmed** membership in the caller's club and has not blocked that club (PersonClubBlock) | `person.view` only: the person has an entry in the competition that is not withdrawn or removed (Q139) |
| Entry (registration) | a participant is the caller or in the acts-for set; or the caller registered it **and** could still register every participant now (Q46) | — | a participant is covered by `club` for Person; for a team entry, the team's club is the caller's club | entry's competition |
| Referee invitation, availability, career page | — | the invited person is the caller | — | invitation's competition |
| Result report | the caller made it, or it concerns the caller or a person in the acts-for set | — | — | — |
| Competition and its child records (staff, categories, pages, video, uploads) | — | — | — | the competition itself |
| Club and its memberships and representatives | a membership of a person in the acts-for set, or of the caller (`club_membership.manage`) | the caller's own representative row | the club itself | — |

Creating a record is checked against the record that would be created: e.g. `registration.create` for Eetu in Tampereen Talvijudo is checked as an Entry whose participant is Eetu and whose competition is Tampereen Talvijudo. For a kata pair, at least one participant must be covered; an uncovered partner's side confirms (Q25 working assumption, features/registration-bulk-kata-team.md BR-REG-212). A team is checked against its club (BR-REG-221).

## 6. Delegations and capabilities

### 6.1 Effective delegation

A Delegation is in the caller's acts-for set only when **all** hold (§5 Delegation Rules, hard rule 4):
- `status = active` — requested, rejected, revoked and expired give nothing;
- for `guardian`: today (Europe/Helsinki) is before the subject's 18th birthday, by their exact date of birth now. `valid_until` stores that date for display and jobs, and never decides access: it can be out of date after a correction. This is evaluated at request time; the nightly status change to `expired` is for notifications and the audit log, not for access;
- the subject person is not erased or merged away (a merged person's delegations are moved to the kept person by the merge; a merge of an account's Person into an existing record follows `BR-ID-054`).

### 6.2 Capabilities

The §2.6 table as capabilities. A relationship gives only the capabilities ticked for it.

| Capability | Guardian | Athlete themselves | Coach | Trusted helper | Club Representative |
|---|---|---|---|---|---|
| `register` — create, edit, withdraw entries | ✓ | ✓ (any age) | ✓ | ✓ | ✓ |
| `view_contact` — see the person's phone, email, address | ✓ | ✓ | – | ✓ | – |
| `edit_contact` — phone, email, address, defaults, settings (Judokisa-only fields) | ✓ | ✓ | – | ✓ | – |
| `edit_public_profile` — picture and the public page's visibility (features/competitor-record.md `BR-REC-010`). For a child under 13 with a login, only a guardian or an Administrator | ✓ | 13+ only | – | ✓ (13+ only) | – |
| `edit_identity` — name, date of birth, gender, nationality, grade (non-SuomiSport fields once sync exists) | ✓ | 18+ only | – | – | – |
| `manage_helpers` — add and remove coaches and trusted helpers; block club representatives | ✓ | 13+ only | – | – | – |
| `add_guardian` — invite or approve another guardian; invite the child to claim their account | ✓ | – | – | – | – |
| `view_full_record` — match history, head-to-head (Q33) | ✓ | ✓ | ✓ | ✓ | ✓ |

`view_contact` is not a §2.6 column; it follows `edit_contact` (Q48).

### 6.3 Actions and the capability they need

| Action | Needs | Extra rules |
|---|---|---|
| `registration.create`, `registration.edit` | `register` | |
| `profile.edit` | `edit_contact`, `edit_public_profile` and/or `edit_identity`, per field changed | A request that changes a field the caller may not change is denied as a whole, not partly applied |
| `delegation.manage` | depends on the delegation type (below) | |
| `competitor_record.view_full` | `view_full_record` | |
| `club_membership.manage` (person side, `own`) | `manage_helpers` | Only the side that did not start a request confirms it (features/clubs.md BR-CLB-006) |
| Reading a Person's contact fields | `view_contact` | Section 8 |

`delegation.manage` in detail. The authorization layer decides it per delegation, by its type and the caller's place in it (`packages/authz/src/delegations.ts`): a caller whom neither the subject nor their own delegate role covers gets 404, one who is covered but may not do the operation gets 403.

| Operation | Who may |
|---|---|
| Request to become a guardian of a person | Separate action `delegation.request`: any signed-in adult (it gives no access until verified) |
| Accept an invitation to act for a person | Separate action `delegation_invitation.accept`: the holder of the invitation link, signed in, 18+ |
| Approve a guardian request | The athlete if 13+; an existing guardian (`add_guardian`); a Club Representative of the athlete's club who is 18 or over (vouch, `guardian_link.vouch`, BR-CLB-020); an Administrator, for somebody else, and not in a family that they have a part in (features/admin-tasks.md `BR-ADM-025`, slice 9b) |
| Revoke a guardian | Administrator only, and never one's own (section 7), nor in a family that they have a part in (features/admin-tasks.md `BR-ADM-025`, slice 9b) — a guardian cannot revoke another guardian, and the athlete cannot revoke a guardian before 18 |
| Add or revoke a coach | A guardian; the athlete if 13+ |
| Add or revoke a trusted helper | The athlete (18+; the subject of a trusted helper is always an adult) |
| Block or unblock a club's representatives | A guardian; the athlete if 13+ |
| End one's own role as delegate (step down) | The delegate, for any type |
| Approve a 13+ identity claim | Separate action `identity_claim.approve`: a guardian, a Club Representative of the person's club who is 18 or over (BR-CLB-020), or an Administrator (§4.16, features/identity-accounts.md BR-ID-015) |
| Invite a person to their own login | Separate action `claim_invitation.create`: a guardian (`add_guardian`) or an Administrator |

Nobody can approve a request they made themselves, or approve themselves as a Club Representative.

## 7. Age rules

All ages use the exact date of birth, evaluated in Europe/Helsinki; a person born on 29 February reaches an age on 28 February in non-leap years (Q42). Category eligibility uses birth year and is not an authorization rule (domain-model.md section 11).

| Rule | Effect |
|---|---|
| Subject under 18 | Guardians have every capability; the athlete's own capabilities are limited per section 6.2 |
| Subject reaches 18 | Guardian delegations stop being effective that day (00:00 Finnish time), whether or not the expiry job has run |
| Athlete under 13 with a login (created by a guardian) | May register themselves and edit their contact details; cannot change their picture or the visibility of their public page (only a guardian or an Administrator, `BR-REC-010`), manage helpers, block clubs, approve requests or approve apps |
| Athlete 13–17 | May also change their picture and visibility, manage coaches, block clubs and approve guardian requests; cannot edit identity fields or remove a guardian |
| Club Representative 13–17 | `club` scope gives only registering, entries, the member list, previous competitors and full records; nothing that decides on other people's access (BR-CLB-020) |
| Athlete 18+ | Full control of their own data; guardians gone; may add trusted helpers |
| Minor's contacts | Where a feature sends to "the person", a minor's notifications go to guardians (and the athlete if they have a login) — defined in `features/notifications.md`, not here |

Missing date of birth (migrated persons): the person is treated as a **minor** for every rule in this section until the date is entered — the safe default, since it keeps guardians involved and denies age-gated self-actions.

**An Administrator's own record (`BR-ADM-009`).** On a role holder's own record, the Administrator role adds nothing that the age rules deny. The layer decides it in one place (`packages/authz/src/authorize.ts`), and a missing date of birth counts as a minor here too:

- A minor who is an Administrator can't change their own identity fields or remove their own guardian. They approve or reject a guardian request only as the athlete, from 13. Under 13 they also can't manage their own helpers or club memberships, or change their own picture or page visibility.
- No Administrator moves their own date of birth across 13 or 18 (`BR-ID-025`), at any age. Another Administrator does it (Q191).
- What they may do to other people's records doesn't depend on their age.

A denied action answers 403, because the person sees their own record.

## 8. Read visibility of personal data

Permission to call an operation does not mean every field is returned. Responses are shaped by the caller's relationship to each person in them.

| View | Fields of a Person | Who gets it |
|---|---|---|
| **Public** | Name, club, nationality, category, results, public record (§4.17) | Everyone. Never the full date of birth or contact details (§4.14). Only a competition's competitor list adds grade and year of birth (Q130, working assumption). A hidden public page is shown to nobody, not even the person (BR-REC-009) |
| **Basic** | Public + date of birth, gender, grade, licence status, memberships, picture, and whether the public page is visible | `own` (any delegation type), `club` scope, competition staff for persons entered in their competition, Administrators. The picture and public-page visibility are in this view (Q157) |
| **Contact** | Basic + phone, email, postal address | The person, guardians, trusted helpers (`view_contact`); Administrators |
| **Entry contact** | An entry's contact email and phone | The registrant; the participants and those with `view_contact` for them; holders of `registration.view_all` for that competition |
| **Referee contact** | A referee's phone and email | `referee.view_contact_details` (all referees); `referee_invitation.view_competition` (only referees invited to or offering for that competition, §4.2) |

The Maintainer role sees none of these through its role (§2.2). Fields are removed in the backend before the response is built — never sent and hidden in the frontend.

## 9. Outside apps

The first version has two kinds of outside clients, both covered by section 3: public-read apps and the JudoShiai results client. The layer already accepts a second condition so that "Sign in with Judokisa" can be added without a new system (§4.19):

`allowed = user_allowed(account, action, resource) AND app_allowed(app, action, resource)`

where `app_allowed` checks the app's approved level and, for a user-delegated app, the persons the user approved (AppGrant, reserved). An app can never do more than its user. Until that ADR is accepted, any credential other than those in section 3 is rejected.

## 10. Responses and enumeration

- **401** — no valid credential where one is needed, or the credential is expired, revoked, blacklisted or deactivated.
- **404** — the caller may not even see the resource (e.g. another person's registration, a draft competition). Same response as for an ID that does not exist, so IDs cannot be probed.
- **Order:** an anonymous caller of an action that needs sign-in gets 401 before any record is looked up. For every other caller, an ID that does not exist gets the same response as an existing record the caller is not covered for, including 403 on operations that answer 403; only a caller covered for every record (scope `all`) gets 404 for it on such an operation (Q93).
- **403** — the caller can see the resource but may not do this action (e.g. a coach viewing an entry tries to change the athlete's email). On `updateEntry` and `withdrawEntry` the record decides: a caller whom `registration.view` covers for the entry gets 403, and everyone else 404, as for an ID that does not exist.
- **Conditions** (window closed, capacity full…) return the feature's own error with a reason code, so the UI can explain; exact codes are in `api/conventions.md`.

Lists are filtered **in the query** by the caller's scope, not by loading everything and dropping rows. A list never contains an item that the matching single-item request would answer with 404.

## 11. Implementation rules

- Every operation in `api/openapi.yaml` declares `x-permission: <action id>`. CI fails if an operation lacks it, names an unknown action, or names an `on_hold`/`legacy` action.
- The router calls `authorize` before the handler; handlers cannot skip it. Operations whose rule depends on the loaded record (most of them) load the scope facts first, then call `authorize`, then do the work — in that order.
- A list operation has no one record to check. The router asks the layer which records the caller's grants cover (`authorizeList`): every record for scope `all`; otherwise those of the competitions where the caller holds a granted role, those about only the caller and their children (`own`), and those about someone in the scope of the clubs where they hold a granted role (`club`). The handler filters its query by that answer (section 10). A list that is narrower than what the caller may open one by one names the scopes that count: `listMyEntries` uses `own` and `club`, so staff roles add nothing to it. A caller whose grants cover nothing is denied like any other request: 401 when anonymous, otherwise 404 (working assumption for list operations, see Q101).
- Roles, scopes and capabilities are evaluated from the database only. Nothing in a token, header, query parameter or request body can add a role or widen a scope.
- Deny is the default. A new role, scope or capability is added to `permissions.yaml` and this spec in the same change.
- Denials are counted as metrics with action ID, principal kind and reason — never with person data (hard rule 2). They are not audit entries.

## 12. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-AUTH-001` | Every API operation is authorized by the backend authorization layer against one action in `permissions.yaml`, for every client | Hard rule 1, §4.19 |
| `BR-AUTH-002` | Anything not granted is denied; `open` cells are denied until answered | permissions.yaml |
| `BR-AUTH-003` | Permissions come only from Judokisa's own data; identity-service claims never grant permissions | ADR-0004 |
| `BR-AUTH-004` | A blacklisted or deactivated account is refused even with a valid token | §4.14 |
| `BR-AUTH-005` | A competition role grants rights only on its own competition | §2.3 |
| `BR-AUTH-006` | Club scope covers only persons with a confirmed membership who have not blocked that club | §2.4, §5 |
| `BR-AUTH-007` | Only active delegations give access; requested, rejected, revoked or expired give none | §5 Delegation Rules |
| `BR-AUTH-008` | A guardian delegation stops giving access on the subject's 18th birthday, evaluated at request time | §2.6, §5 Age Rules |
| `BR-AUTH-009` | A delegate may do only what their delegation type allows (section 6.2) | §2.6 |
| `BR-AUTH-010` | An athlete under 13 cannot manage helpers, block clubs or approve requests; 13–17 cannot edit identity fields; only an Administrator can remove a guardian | §2.6, §4.16, §5 |
| `BR-AUTH-011` | A person with no date of birth is treated as a minor | §3 Person, hard rule 4 |
| `BR-AUTH-012` | Nobody approves their own request or their own Club Representative role | §2.4, §4.16 |
| `BR-AUTH-013` | Registering a kata pair or team requires covering every participant, otherwise confirmation by the other athlete or their guardian | Q25 |
| `BR-AUTH-014` | Personal data fields are returned only per the views in section 8 | §4.14, §2.7 |
| `BR-AUTH-015` | A resource the caller may not see returns 404, identical to a non-existent one | Org security rules (IDOR) |
| `BR-AUTH-016` | Lists contain only items the caller may see, filtered in the query | Section 10 |
| `BR-AUTH-017` | A results client acts only on its own competition, only for results actions, and stops working when the competition is completed. The Competition Managers' right to upload ends then too; Administrators can still upload corrections (features/results-interface.md BR-RES-015) | §4.7, Q161, Q225 |
| `BR-AUTH-018` | An action token allows only its one operation on its one record, until it expires, is used (where single-use) or is revoked | §4.14 |
| `BR-AUTH-019` | The Maintainer role gives no access to competition, registration or personal data | §2.2 |
| `BR-AUTH-020` | A profile change containing any field the caller may not change is refused as a whole | Section 6.3 |
| `BR-AUTH-021` | A registrant keeps access to an entry they made only while they could still register every participant; when the relationship ends (delegation revoked, club blocked, membership ended), access ends | Q46 |
| `BR-AUTH-022` | Public data is readable without signing in and without an app key. Temporary exception: an environment in closed mode during the API pilot, which serves only the API description and the health check without a key (`BR-API-024`) | §2.1, §4.19, Q172, Q181 |

## 13. Acceptance criteria

People, clubs and competitions from [sample-data.md](sample-data.md). "Today" is 22.11.2026 unless stated.

### `AC-AUTH-001` — Guardian registers a child without a login
Verifies: `BR-AUTH-007`, `BR-AUTH-009`
```gherkin
Given Sanna Lehtinen has an active guardian delegation for Eetu Lehtinen
And registration for Tampereen Talvijudo 2026 is open
When Sanna registers Eetu in P11 -30
Then the registration is created with registered_via "guardian"
```

### `AC-AUTH-002` — Pending guardian request gives nothing
Verifies: `BR-AUTH-007`, `BR-AUTH-015`
```gherkin
Given a signed-in user has a requested (not approved) guardian delegation for Aino Koskinen
When the user opens Aino's profile
Then the response is 404
And Aino's date of birth and contact details are not returned anywhere
```

### `AC-AUTH-003` — Guardian rights end at 18
Verifies: `BR-AUTH-008`
```gherkin
Given Sanna Lehtinen has an active guardian delegation for Iida Lehtinen (born 2.8.2012)
And the expiry job has not run yet
When Sanna tries to edit Iida's phone number on 2.8.2030 at 00:01 Finnish time
Then the request is denied
```

### `AC-AUTH-004` — Club Representative registers a confirmed member
Verifies: `BR-AUTH-006`
```gherkin
Given Mikko Rantanen is a Club Representative of Tampereen Judo
And Elias Salonen has a confirmed membership in Tampereen Judo
When Mikko registers Elias for Tampereen Talvijudo 2026
Then the registration is created with registered_via "club_representative"
```

### `AC-AUTH-005` — Pending membership and blocked club are outside club scope
Verifies: `BR-AUTH-006`
```gherkin
Given Mikko Rantanen is a Club Representative of Tampereen Judo
And Topias Räsänen's membership in Tampereen Judo is requested, not confirmed
And Saga Berg's guardian has blocked Tampereen Judo's representatives
When Mikko tries to register Topias, and then Saga
Then both requests are denied
And neither person appears in Mikko's list of members he can register
```

### `AC-AUTH-006` — Competition role is limited to its competition
Verifies: `BR-AUTH-005`
```gherkin
Given Leena Virtanen is Competition Manager of Espoon Kevätjudo 2027 only
When Leena opens the full registration list of Tampereen Talvijudo 2026
Then the request is denied with 403
```

### `AC-AUTH-007` — What is not granted is denied
Verifies: `BR-AUTH-002`
```gherkin
Given Ville Mattila holds only the Maintainer federation role
When Ville tries to create a competition
Then the request is denied with 403, because no role of his is granted it
```

### `AC-AUTH-008` — Coach cannot see or change contact details
Verifies: `BR-AUTH-009`, `BR-AUTH-014`, `BR-AUTH-020`
```gherkin
Given Mikko Rantanen has an active coach delegation for Aino Koskinen
When Mikko opens Aino's profile
Then he sees her date of birth, gender and grade but not her phone, email or address
When Mikko sends a profile change for Aino containing her grade and her email
Then the whole change is refused and nothing is saved
```

### `AC-AUTH-009` — Teen athlete limits
Verifies: `BR-AUTH-010`
```gherkin
Given Iida Lehtinen is 14 and signed in
When Iida adds Mikko Rantanen as her coach
Then the coach delegation is created
When Iida tries to change her own date of birth
Then the request is denied
When Iida tries to revoke Sanna Lehtinen's guardian delegation
Then the request is denied
```

The same holds when Iida is an Administrator: `AC-ADM-009`.

### `AC-AUTH-010` — Token claims cannot add roles
Verifies: `BR-AUTH-003`
```gherkin
Given Sanna Lehtinen holds no federation role
And her access token carries an identity-service group named "administrator"
When Sanna opens the audit log
Then the request is denied
```

### `AC-AUTH-011` — Blacklisted account
Verifies: `BR-AUTH-004`
```gherkin
Given an account is blacklisted
When it calls any operation with a valid, unexpired token
Then the response is 401
```

### `AC-AUTH-012` — Results client is confined
Verifies: `BR-AUTH-017`
```gherkin
Given a results client issued for Lahden Marraskuun Judo 2026
When it uploads results for Lahden Marraskuun Judo 2026
Then the upload is accepted
When it uploads results for Savon Judo 2026, or reads any registration list
Then the request is denied
When Lahden Marraskuun Judo 2026 is completed
Then its next upload is refused with 401
```

### `AC-AUTH-013` — Referee link is single-purpose
Verifies: `BR-AUTH-018`
```gherkin
Given Jari Mäkelä received an invitation link for Tampereen Talvijudo 2026
When the link is used to accept that invitation
Then the invitation is accepted, recorded as answered by link
When the same token is used to read Jari's profile or another invitation
Then the response is 401
```

### `AC-AUTH-014` — Lists match single-item access
Verifies: `BR-AUTH-016`
```gherkin
Given Sanna Lehtinen is guardian of Eetu and Iida Lehtinen
When Sanna lists "my registrations"
Then every listed entry can also be opened by Sanna individually
And no entry of another family or club appears
```

### `AC-AUTH-015` — Maintainer sees no personal data
Verifies: `BR-AUTH-019`
```gherkin
Given an account whose only role is Maintainer
When it requests any person, registration, referee invitation or audit entry
Then the response is 404 or 403, and no personal data is returned
```

### `AC-AUTH-016` — Missing date of birth counts as a minor
Verifies: `BR-AUTH-011`
```gherkin
Given a migrated person with no date of birth has a login and an active guardian
When the person tries to add a coach for themselves
Then the request is denied
And the guardian can still act for them
```

Generated tests (permissions.yaml, "Test generation") cover every (action, role, scope) combination; the criteria above cover what generation cannot: capabilities, age, blocks, principals and visibility.

## 14. Notifications

None. Delegation and role notifications belong to `features/identity-accounts.md`.

## 15. Audit, privacy and logging

- Role, staff, club representative and delegation changes are audit-logged by the features that make them (§2.8), including the verification method and the acting app.
- Every audited change records the principal: account, app client, and on whose behalf (`registered_via` / `via`). A scheduled job has no principal and no role: it makes only the changes a business rule gives to it, and is recorded as `via` = `job:<name>` ([ADR-0011](adr/0011-scheduled-jobs.md)).
- Denials are metrics, not audit entries, and contain no personal data.

## 16. Edge cases

- **Time zones:** the 18th birthday and deadlines are evaluated in Europe/Helsinki, not UTC (an account in another zone sees the same cut-off).
- **Several relationships:** a coach who is also the athlete's Club Representative gets the union of both capabilities, still without `view_contact`.
- **Roles removed mid-session:** the next request is decided with the new facts; an already-open page may show stale data until reloaded.
- **Merged persons:** requests by the merged-away person ID return 404 for scope purposes; the kept person carries the delegations (except as `BR-ID-054` says).
- **Erased persons:** delegations to and from an erased person give no access.
- **Self-registration of a delegate:** a guardian who is also a competitor registers themselves through `self`, their child through `guardian` — separate checks.

## 17. Open questions

Answered while writing this spec: Q46 (section 5.1, BR-AUTH-021), Q47 (permissions.yaml), Q48 (sections 6.2 and 8).


| Question | Working assumption built | Affects |
|---|---|---|
| Q8 | Denied (open cells) | permissions.yaml |
| Q93 — Missing ID on a 403 operation (answered) | Answered like an existing record the caller is not covered for | Section 10 |
| Q25 | Every kata/team participant must be covered, otherwise the other side confirms | BR-AUTH-013 |
| Q40 — Second factor for federation roles | Not required in the first version | Section 3 |
| Q132 — 403 or 404 on the organizers' entry list (answered) | 403 for every signed-in caller without `registration.view_all` there, also for a competition that does not exist | `AC-AUTH-006`, `AC-REG-101` |
