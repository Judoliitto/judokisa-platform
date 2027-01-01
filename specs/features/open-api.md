# Open API

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `API`, shared with [api/conventions.md](../api/conventions.md); this file has `BR-API-010` and `AC-API-006` onwards |
| **Requirements** | [§4.19](../requirements/4.19-open-api.md) |
| **UX flows** | None |
| **Depends on** | [api/conventions.md](../api/conventions.md), [authorization.md](../authorization.md) §3 and §9, [operations.md](../operations.md) §10, [domain-model.md](../domain-model.md) §8, [competitor-record.md](competitor-record.md) |
| **Last updated** | 29.12.2026 |

## 1. Goal

An outside developer can build an app on Judokisa's public data from the API's own description. The first user is one pilot, an Android app that only reads. An environment can be closed during the pilot, so that its API answers only callers with a key, except that anyone can read the description. Staging has only made-up data and is open (Q208).

This file covers slices 8a (description), 8b (pilot access) and 8f (documentation page) of the [delivery plan](../delivery-plan.md#slices-8a-to-8f--api-pilot).

## 2. Scope

**In scope**
- The API description, served by the API (#737)
- Which operations outside apps get, and what their descriptions must contain
- App keys: one for each tester, made and revoked with a command
- Closed mode, where the API answers only callers with a key, apart from the health check and the description
- What the pilot guide tells
- A documentation page on the site, made from the description, and a link to it in the footer (#762)

**Out of scope**
- Registering apps and getting keys without us, and terms of use: after the pilot
- Operations offered and described only to certain customers: later (Q218)
- "Sign in with Judokisa", club apps and write access: later (§4.19)
- Private competitor records with losses and win percentages (`BR-REC-006`): never public, so not offered to outside apps
- Calls with a key from a web page in a browser: the pilot is a native app
- Deploying the pilot and its real data: slices 8d and 8e

## 3. Data

Uses the tables of domain-model.md §8.

| Entity | Field / derived value | Notes |
|---|---|---|
| AppClient | `kind` = `public_read` | One row for the pilot app. It has no owner account or club during the pilot |
| AppCredential | `label` | Tells keys apart, for example `tester-1`. Never a person's name, so the command takes only `tester-` and a number. Two valid keys never have the same label |
| AppCredential | `secret_hash`, `expires_at`, `revoked_at` | One row for each key. The key itself isn't stored |
| AppRequest | `app_credential_id`, `is_competitor_search`, `created_at` | One row for each counted request (`BR-API-022`, section 10). No address, search text or key |
| AppCredential | Derived: **valid** | Not revoked, not expired, and its AppClient is `active` |

**Who has which key** is written down outside Judokisa by whoever hands the keys out.

## 4. API

| operationId | Method and path | Permission action | `x-public-api` | Cache |
|---|---|---|---|---|
| `getApiDescription` | `GET /openapi.json` | `api_description.view` | `public-read` | `public-slow` |

`getApiDescription` answers OpenAPI 3.1 as JSON. A caller with a key may read it, and the description lists it too. In the description each operation's `security` has only the app key: optional, or required where the API is closed or the operation is `app-key`. Reading the description itself never needs a key (`BR-API-014`, Q181). Signing in isn't offered to outside apps.

**What the pilot's app uses**

| The app shows | Operations | Offered today? |
|---|---|---|
| Calendar and upcoming competitions | `listCompetitions`, `getCompetition`, `listCompetitionCategories`, `listPublicCompetitors` | Yes |
| Results | `listCompetitionResults`, `getClubMedals` | Yes |
| Matches, brackets and pools | `getClassResults` | Yes, only with a key: `app-key` (Q159) |
| Videos and clubs | `getCompetitionVideo`, `listClubs` | Yes |
| Competitor history | `getCompetitorPage` | Yes |
| Finding a competitor | `searchCompetitors` | Yes, only with a key: `app-key` (Q175) |

**Offered operations** are those marked `public-read` and those marked `app-key`. `app-key` means: offered to outside apps, but only with a key. Without one, only Judokisa's own site uses it, and pages of other sites can't read it.

This is all public competition data that is built. `searchCompetitions` stays `first-party`, because `listCompetitions` finds the same competitions.

**New error code:** `operation_not_offered` (403): the key is valid, but the operation isn't offered to outside apps.

**Errors in the description.** An operation lists what an outside app can get from it: not what only a signed-in caller gets, and not `operation_not_offered`, which no listed operation answers and the general text explains.

## 5. UI states

Keys have no screens: they are handled with a command (`BR-API-023`). The documentation page (slice 8f), `/api-docs` and `/en/api-docs`:

| State | What is shown |
|---|---|
| Loading | The site's header and footer, the page's heading and a skeleton where the viewer comes |
| Loaded | The heading, a short text in the page's language, a link to the description as JSON, and the viewer. On the Finnish page the short text says that the documentation itself is in English |
| The description or the viewer can't be loaded | A notice in the page's language, a button to try again, and the link to the JSON |
| No JavaScript | The heading, the short text and the link to the JSON |

The viewer is Scalar (Q217). Its own texts and those of the description are in English in both languages. The design system's exception for it is in [design-system.md §5.4](../design-system.md#54-the-api-documentation-viewer).

## 6. Business rules

### Description (slice 8a)

| ID | Rule | Source |
|---|---|---|
| `BR-API-010` | The API serves its own description. It is made from `specs/api/openapi.yaml` of the deployed version, so the two can't differ | §4.19, #737 |
| `BR-API-011` | The description lists exactly the offered operations that are built (section 4), and only the shared parts they use | #737, Q38 |
| `BR-API-012` | Every listed operation has a summary, a description, every error status it can return with its codes, and an example answer that fits its schema. Examples use only sample-data.md | §4.19, hard rule 3 |
| `BR-API-013` | The texts in the description make sense without Judokisa's specs: no rule, criterion or question IDs and no file names. In `openapi.yaml` those are in YAML comments | §4.19 |
| `BR-API-014` | The description shows how to send the key, and whether one is required in this environment. Reading the description never requires one | §4.19, Q172, Q180, Q181 |
| `BR-API-015` | `searchCompetitors` is offered to outside apps with the same rules as on the site (`BR-REC-011`), and with a lower limit of its own (`BR-API-022`) | Q175 |
| `BR-API-029` | The matches, brackets and pools of a class are offered to outside apps, with the same limits as on the site: only published results, nothing that gathers one person's matches (`BR-RES-007`), and the same rule that can limit an age group to placements (`BR-RES-003`) | Q159; Markus, 27.12.2026 |
| `BR-API-030` | A competitor's public profile is offered only while it is visible (`BR-REC-003`). A hidden one gets 404, isn't found by search, and has no `publicPageId` in results. The name stays in results as plain text (`BR-RES-005`) | §4.17, Q32; Markus, 27.12.2026 |

### Keys (slice 8b)

| ID | Rule | Source |
|---|---|---|
| `BR-API-016` | A key is sent only in the `Judokisa-App-Key` header. A missing key in closed mode, except on the requests that need none (`BR-API-024`), and an unknown, expired or revoked key in any mode, on any address, get the same 401 `unauthenticated` | conventions.md §9, Q181 |
| `BR-API-017` | A caller with a key has the role `public` and nothing more, and gets only the offered operations (section 4). Every other operation answers 403 `operation_not_offered`, also when a visitor on the site may call it. This is checked in the authorization layer | §4.19, authorization.md §9, Q159 |
| `BR-API-018` | Each tester has a key of their own. One app can have many valid keys at a time, and revoking one doesn't affect the others | Q172 |
| `BR-API-019` | A key has at least 128 random bits, made by a cryptographic random generator. It contains only characters that are easy to tell apart, so it can be typed. It starts with a fixed prefix, so that secret scanning recognises it: `judokisa_` and 26 of the letters A–Z and digits, without I, O, 0 and 1 | Hard rule 5 |
| `BR-API-020` | Only a hash of a key is stored. The key is shown once, when it is made. Logs, errors and traces name a key only by its ID | Hard rules 2 and 5 |
| `BR-API-021` | Every key has an end date, at most 90 days after it was made. It works until the end of that day in Finnish time. Revoking and expiry apply from the next request | Q176 |
| `BR-API-022` | Limits are counted for each key: 600 requests in any 5 minutes, of which at most 30 are competitor searches. Every request with a valid key counts, also one that gets 403 or 404, but not one that gets 429. Over a limit the answer is 429 with `Retry-After`. The count is shared by all running copies of the API. A request with a key that can't be counted is refused with 503 `service_unavailable` and `Retry-After`; callers without a key aren't affected | operations.md §10, Q175, Q176, Q178 |
| `BR-API-023` | Keys are made, listed and revoked with a command, by someone with access to that environment's database. The list shows ID, label, dates and whether the key is valid. The command isn't run in CI, because the new key would be in its log. A key works only in the environment where it was made | Q172 |

### Handing out a key (slice 8b)

| ID | Rule | Source |
|---|---|---|
| `BR-API-028` | For the first 10 to 20 testers, the command shows the key as text. Whoever made it sends it privately to one tester, who pastes it into the app once. There is no QR code, invite link or registration in the app. How keys are handed out is decided again before there are more testers (Q177) | Markus, 27.12.2026 |

### Closed mode (slice 8b)

| ID | Rule | Source |
|---|---|---|
| `BR-API-024` | In closed mode, every request without a valid key gets the same 401, whatever its address, also outside `/api/v1`, for public data, for unknown addresses and for signed-in users. There are two exceptions, only with exactly that method and address: `GET /api/v1/health`, which returns no data (operations.md §3), and `GET /api/v1/openapi.json`. Both are answered without a key as in open mode, also to a request with a sign-in token. With a key, it is checked and counted as everywhere | Q172, Q179, Q181, temporary exception to `BR-AUTH-022` |
| `BR-API-025` | Closed or open is a setting of the environment, `JUDOKISA_API_ACCESS`: `open` or `closed`. The API doesn't start with any other value. In staging and production the API doesn't start if the setting is missing. Local and preview are open by default. Staging is set to `open`. The setting for production is decided when the pilot on real data is planned (slice 8e) | Q172, Q208 |
| `BR-API-026` | In closed mode, and in open mode for a request with a key, no answer is stored in a shared cache or served from one: public reads answer `private` instead of `public`, and the rest of the header is the same as for a visitor. The app itself may cache them. So the key and its limit are checked on every request that reaches Judokisa. The one exception is the description read without a key (`BR-API-024`), which is cached as in open mode | conventions.md §10, Q181 |
| `BR-API-027` | Open mode works as before: public data needs no key (`BR-AUTH-022`) | §4.19 |

### Documentation page (slice 8f)

| ID | Rule | Source |
|---|---|---|
| `BR-API-031` | The site has a page with the API's documentation, open to everyone without signing in or a key. The footer links to it on every page that shows the footer | §4.19, Q217 |
| `BR-API-032` | The page is made in the browser from the description that the API of the same environment serves at that moment (`BR-API-010`). The web app has no copy of the description, so the two can't differ, also when they are deployed at different times | §4.19, Q217 |
| `BR-API-033` | The viewer is a pinned dependency served from Judokisa's own origin. The page makes no request to any other origin. The viewer's telemetry, web fonts, request proxy and services of its maker, such as an AI assistant, are off | §7 Privacy by Design, BR-UI-006 |
| `BR-API-034` | A visitor can send a request from the page. It goes straight to the API of the same environment, also when the description names other servers. It never carries the visitor's sign-in token, so the answer is what an outside app gets | §4.19, Q217 |
| `BR-API-035` | A key typed on the page is only in that page's memory, and is sent only in the `Judokisa-App-Key` header. It isn't stored in the browser or put in an address, and it is gone when the page is reloaded | Hard rule 5, BR-API-016 |
| `BR-API-036` | The viewer's code is loaded only on the documentation page | §7 Performance |
| `BR-API-037` | The page meets WCAG 2.2 AA, the viewer included. Where the viewer's own colours don't, they are replaced with design system tokens. The English part of the Finnish page is marked as English | §7 Accessibility |

## 7. Acceptance criteria

### Slice 8a

### `AC-API-006` — The description matches the API

Verifies: `BR-API-010`, `BR-API-011`

```gherkin
Given the API is running
When a caller gets /api/v1/openapi.json
Then the answer is a valid OpenAPI 3.1 document
And it lists every built operation that is offered to outside apps, and no other operation
And it has no shared schema that a listed operation doesn't use
```

### `AC-API-007` — Every offered operation is fully described

Verifies: `BR-API-012`, `BR-API-013`

```gherkin
Given the API description
Then every operation in it has a summary, a description, its error codes and an example answer
And every example fits the schema of its answer
And no text in it has the ID of a rule, a criterion or a question, or the name of a spec file
```

### `AC-API-008` — The description tells whether a key is required

Verifies: `BR-API-014`

```gherkin
Given an API in closed mode
When a caller with a valid key, or without any key, gets the description
Then every operation in it except reading the description requires the header Judokisa-App-Key
And the description shows the key as optional for reading itself
Given an API in open mode
Then the description shows the key as optional
But as required for the operations offered only with a key
```

### `AC-API-009` — An app finds a competitor and their history

Verifies: `BR-API-015`

```gherkin
Given a caller with a valid key
When they search competitors for "koskinen"
Then they find Aino Koskinen, with the ID of her page
When they get that page
Then it has her placement in Savon Judo 2026
And it has no losses, matches or date of birth
```

### `AC-API-020` — An app reads matches and brackets

Verifies: `BR-API-029`

```gherkin
Given a caller with a valid key
When they get the results of T18 -57 in Savon Judo 2026
Then they get the same matches and the same structure of the class as Judokisa's own class page
When a page of another site asks for them without a key
Then the answer has no Access-Control-Allow-Origin header
```

### `AC-API-021` — A hidden profile is hidden from apps

Verifies: `BR-API-030`

```gherkin
Given Aino Koskinen's public page is hidden
When a caller with a valid key gets her page
Then the answer is 404
And a search for "koskinen" doesn't find her
And the results of Savon Judo 2026 have her name without a link to a page
```

### Slice 8b

### `AC-API-010` — Closed mode refuses everyone without a key, except for the description

Verifies: `BR-API-016`, `BR-API-024`

```gherkin
Given an API in closed mode
When a caller without a key gets the competition list, a competition that doesn't exist, or an unknown address
Then each answer is the same 401 "unauthenticated"
And no answer tells whether the competition exists
When a caller without a key gets the API description
Then they get it
When a caller gets the description with an unknown, expired or revoked key
Then the answer is 401 "unauthenticated"
```

### `AC-API-011` — A valid key reads public data

Verifies: `BR-API-017`, `BR-API-024`

```gherkin
Given an API in closed mode and a valid key "tester-1"
When the app gets the competition list with the key
Then it gets the same competitions as a visitor in open mode
And Espoon Kevätjudo 2027, which is a draft, isn't among them
```

### `AC-API-012` — A key gives only what is offered to outside apps

Verifies: `BR-API-017`

```gherkin
Given a valid key
When the app calls any built operation that isn't offered to outside apps, such as creating a competition
Then the answer is 403 "operation_not_offered"
And nothing is changed
```

### `AC-API-013` — Revoking one key leaves the others

Verifies: `BR-API-016`, `BR-API-018`, `BR-API-021`

```gherkin
Given valid keys "tester-1" and "tester-2" of the pilot app
When "tester-1" is revoked
Then the next request with "tester-1" gets 401 "unauthenticated"
And a request with "tester-2" gets its data
```

### `AC-API-014` — An expired key stops working

Verifies: `BR-API-016`, `BR-API-021`

```gherkin
Given a key made on 1.1.2027 that ends on 31.1.2027
When the app uses it on 31.1.2027 at 23:59 Finnish time
Then it gets its data
When the app uses it on 1.2.2027 at 00:00 Finnish time
Then it gets 401 "unauthenticated"
When someone makes a key that ends more than 90 days later
Then the command refuses
```

### `AC-API-015` — The key is shown once and never stored or logged

Verifies: `BR-API-019`, `BR-API-020`, `BR-API-023`, `BR-API-028`

```gherkin
When someone makes the key "tester-3" with the command
Then the command shows the key once, as text that can be copied
And the database has only its hash
When the app makes one request with the key, and one with a wrong key
Then the log has the ID of "tester-3", and neither of the keys
When someone lists the keys
Then the list has the ID, label, dates and state of "tester-3", but not the key
```

### `AC-API-016` — Limits are counted for each key

Verifies: `BR-API-022`

```gherkin
Given "tester-1" has made 600 requests in 5 minutes
When it makes another request
Then the answer is 429 "rate_limited" with a retry time
And a request with "tester-2" gets its data
Given "tester-2" has made 30 competitor searches in 5 minutes
When it searches again
Then the answer is 429 "rate_limited" with a retry time
And it can still get the competition list
```

### `AC-API-017` — Closed answers stay out of shared caches

Verifies: `BR-API-026`

```gherkin
Given an API in closed mode and a valid key
When the app gets the competition list
Then the answer has "Cache-Control: private, max-age=60, stale-while-revalidate=300"
When the app gets the description with the key
Then the answer has "Cache-Control: private, max-age=60, stale-while-revalidate=300"
When a caller without a key gets the description
Then the answer has "Cache-Control: public, max-age=60, stale-while-revalidate=300"
```

### `AC-API-018` — The setting can't be forgotten

Verifies: `BR-API-025`

```gherkin
Given the API configured for staging without the setting for open or closed mode
When it starts
Then it stops with an error that names the setting
```

### `AC-API-019` — Open mode still needs no key

Verifies: `BR-API-016`, `BR-API-026`, `BR-API-027`

```gherkin
Given an API in open mode
When a visitor without a key gets the competition list
Then they get the competitions
When a caller sends a revoked key
Then the answer is 401 "unauthenticated"
When a caller with a valid key gets the competition list
Then the answer has "Cache-Control: private, max-age=60, stale-while-revalidate=300"
```

A request with both a key and a sign-in token gets 400 `multiple_credentials` (authorization.md §3), as today. In closed mode the key is checked first, so without a valid key the answer is the 401 of `BR-API-024`. The description without a key is the exception: a sign-in token is treated there as in open mode.

### Slice 8f

### `AC-API-022` — The documentation shows what the API offers

Verifies: `BR-API-031`, `BR-API-032`

```gherkin
Given a visitor who isn't signed in
When they open /api-docs
Then the page shows every operation in the answer of /api/v1/openapi.json, and no other operation
And it has a link to that address
When the API starts to serve a description with one more operation, and the visitor reloads the page
Then the page shows that operation too, without a new version of the web app
```

### `AC-API-023` — The footer leads to the documentation

Verifies: `BR-API-031`

```gherkin
Given a visitor on the front page in Finnish
When they follow "API-dokumentaatio" in the footer
Then /api-docs opens
Given a visitor on the front page in English
When they follow "API documentation" in the footer
Then /en/api-docs opens
```

### `AC-API-024` — A visitor tries a request

Verifies: `BR-API-034`

```gherkin
Given Sanna Lehtinen is signed in and has the documentation open
When she sends the request that lists clubs
Then the page shows the clubs that the API answered
And the request went to the site's own /api/v1, without an Authorization header
And the page offers no other server to send requests to
```

### `AC-API-025` — A key stays in the page

Verifies: `BR-API-035`

```gherkin
Given a visitor has typed a valid key on the documentation page
When they send a request that needs a key
Then the request has the key in the Judokisa-App-Key header and gets its answer
And the key isn't in the browser's storage, in a cookie or in any address
When they reload the page
Then the key is gone
```

### `AC-API-026` — The documentation contacts nobody else

Verifies: `BR-API-033`, `BR-API-036`

```gherkin
When a visitor opens the documentation, opens an operation and sends a request
Then every request the page makes goes to Judokisa's own origin
When a visitor opens the front page
Then the viewer's code isn't loaded
```

### `AC-API-027` — The description can't be loaded

Verifies: `BR-API-032`

```gherkin
Given the API doesn't answer
When a visitor opens /api-docs
Then a notice in Finnish says that the documentation can't be shown now
And there is a button to try again
When the API answers again and the visitor presses the button
Then the page shows the operations
```

### `AC-API-028` — The documentation is accessible

Verifies: `BR-API-037`

```gherkin
Given the documentation is open at 390 px or 1440 px, with an operation in view
Then the automated WCAG 2.2 AA checks find nothing on the page, the viewer included
And the English part of the Finnish page is marked with lang="en"
When a visitor uses only the keyboard
Then they can open an operation, send a request, and leave the viewer
```

## 8. Notifications

None. Testers are told about new and ending keys by whoever handed them out.

## 9. Audit, privacy and logging

- **Personal data the app gets:** names, clubs, grades, years of birth (Q130) and results with matches, also of minors. On sample data (slice 8d) this affects nobody. Real data waits for the blockers of slice 8e.
- **Logs:** the ID of the key, never the key, the search text or an address with a query string.
- **Audit log:** making and revoking a key isn't in the audit log during the pilot, because no account does it. The key's row has the times. The app register after the pilot adds the events.
- **Retention:** the pilot's keys and counters are deleted when the pilot ends. They hold no personal data.

### Pilot guide

Slice 8a writes a short guide in English for the pilot's developer, next to the code of the API. It tells:
- the address, how to send the key, and how to get the description
- which operations give the calendar, results, matches and brackets, and competitor history, with one example of each
- paging, caching, error codes and limits. After a 429 the app waits for `Retry-After`; after a 401 it asks for the key again
- that anything may change during the pilot, and that the app must ignore fields it doesn't know
- **handling the key:** the tester pastes it once. The app encrypts it with a key made in Android Keystore, and never puts it in the app file, logs, crash reports, addresses or backups
- how to report a problem or a lost key

## 10. Edge cases

- **A tester takes the key from their own phone.** Nothing prevents it. The key reads only public data, has its own limit and can be revoked.
- **A phone is lost or changed:** the old key is revoked and a new one made. A backup restored to a new phone can't decrypt the key, so the app asks for it again.
- **A shared cache in front of the API** (CloudFront, later) must pass every request with a key on to the API, because a cached answer would skip the check.
- **The cached description:** in closed mode a stored copy may answer other requests without a key. It is the same for every caller and holds no secrets or personal data. Reading it without a key has no limit of its own before the per-IP limit exists (operations.md §10).
- **Guessing keys:** 128 random bits can't be guessed. API Gateway's throttling (slice 0b) limits the load from wrong keys.
- **How requests are counted:** each counted request is a new row, and the count is the key's rows of the last 5 minutes, read from an index. The price is up to 600 small index rows read for each request. One counter row for each key would be cheaper, but simultaneous requests would conflict on it on Aurora DSQL (ADR-0003). Counters for fixed 5-minute periods would allow 1,200 requests around the change of a period.
- **Old rows of counted requests** are never read by the count, so they don't slow it down. The nightly `retention` job deletes them. The pilot has no nightly jobs yet (delivery-plan.md), so there they stay until the pilot ends. A key at its limit all day makes about 170,000 rows.
- **A request can't be counted** because of a database error: it gets 503 `service_unavailable`, and callers without a key aren't affected (`BR-API-022`).
- **Many requests at once with one key:** counting must not make requests fail or wait for each other. Requests sent one at a time are counted exactly; a few over the limit are acceptable when many are sent at once.
- **The website in a closed environment** doesn't work, because its visitors have no key. That is why staging, which has the website, is open (Q208).
- **The end of the pilot:** a closed environment is switched to open mode or taken down, and the keys are revoked.
- **Addresses that begin alike:** `/api-docs` is a page of the site, and `/api/` is the API. What routes requests, such as the dev server and CloudFront (slice 0b), sends only addresses that begin with `/api/` to the API.

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q38 — Which operations outside apps get | Reading public data only, marked operation by operation | `BR-API-011`, `BR-API-017` |
| Q130 — Years of birth of minors in the public list | Shown. Settled before real data | Section 9, slice 8e |
| Q177 — Handing out keys to more than 10 to 20 testers | Not decided. The first testers get their key as text | `BR-API-028` |
| Q218 — Operations for certain customers only | Not built. Every key gets the same operations, and the description is the same for everyone | `BR-API-011`, `BR-API-017` |
