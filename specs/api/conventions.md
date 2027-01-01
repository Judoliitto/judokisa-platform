# API conventions

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `API` |
| **Requirements** | [§4.19](../requirements/4.19-open-api.md), [§4.15](../requirements/4.15-language-support.md), [§7 Security](../requirements/7-non-functional.md#security) |
| **Depends on** | [ADR-0005](../adr/0005-api-style.md) (Accepted), [authorization.md](../authorization.md), [privacy-and-data.md](../privacy-and-data.md), [operations.md](../operations.md) |
| **Last updated** | 1.1.2027 |

Rules every operation in [openapi.yaml](openapi.yaml) follows, so feature specs only describe what is specific to them. Built on ADR-0005 (REST-style HTTP + JSON, OpenAPI 3.1, `/api/v1`); if that ADR changes, this file changes with it.

## 1. Addresses and naming

| Item | Convention | Example |
|---|---|---|
| Base address | `https://judokisa.fi/api/v1` (same origin as the site) | |
| Paths | Plural nouns, lowercase, words joined with `-`; IDs in the path | `/competitions/{competitionId}/registrations` |
| Actions | `POST` to a verb under the resource, for state changes that are not plain edits | `POST /registrations/{registrationId}/withdraw` |
| `operationId` | camelCase verb + noun | `listCompetitionRegistrations`, `withdrawRegistration` |
| JSON fields | camelCase | `registrationClosesAt` |
| Enum values | lowercase snake_case, as in domain-model.md | `"waitlisted"`, `"trusted_helper"` |
| IDs | UUID strings (UUIDv7) | `"0193b6e2-…"` |

Nesting goes at most one level (`/competitions/{id}/registrations`); a record with its own ID is also reachable at the top level (`/registrations/{id}`).

## 2. Methods and status codes

| Method | Use | Success |
|---|---|---|
| `GET` | Read; never changes anything. Only an audit entry may be written about who read (features/admin.md BR-ADM-004) | 200 |
| `POST` (collection) | Create | 201 with the created resource and a `Location` header |
| `POST` (action) | State change (withdraw, publish, approve…) | 200 with the updated resource |
| `PATCH` | Partial update, JSON Merge Patch (RFC 7396) | 200 with the updated resource |
| `DELETE` | Only for things that are truly removed: a follow, a push subscription, a draft file version | 204 |
| Long-running work | Data export, results reprocessing | 202 with a `Location` to a job resource |

Records that are never hard-deleted (domain-model.md §1) have no `DELETE`; they change status through an action.

Error statuses: 400 malformed request, missing `If-Match` or more than one credential · 401 no valid credential · 403 may see but not do · 404 not found or not visible (authorization.md §10) · 409 conflicts with the current state · 412 version mismatch (section 7) · 413 body too large · 415 body is not JSON (or the type the operation names) · 422 validation failed · 429 rate limited · 500 server error · 503 temporarily unavailable.

## 3. Data formats

| Type | JSON form |
|---|---|
| Date (`date`) | `"2026-12-12"` |
| Timestamp (`timestamp`) | RFC 3339 in UTC with `Z`: `"2026-12-01T21:59:00Z"`. Clients show Finnish time (§4.15); the API never sends local times |
| Bilingual text (`ltext`) | Object with both languages: `{"fi": "Yleistä", "en": "General info"}`; `en` may be `null` (the client shows Finnish with a notice, §4.12) |
| Rich content | Block lists as defined in `features/info-pages.md`; never HTML (§7 Security) |
| Money | Not used — payments are outside Judokisa (§1) |
| Absent vs empty | A field the caller may not see is **omitted**; a visible field with no value is `null` |

Responses contain both languages instead of varying by `Accept-Language`, so one cached copy serves everyone.

## 4. Languages and messages

- User-facing texts are produced by the frontend in Finnish or English. The API returns **codes**, not sentences.
- Errors and warnings carry a `code` and `params`; the frontend translates them. A short English `detail` is included for developers and is never shown to users as-is.
- Emails and push notifications are written by the backend in the recipient's account language (`fi` default).

## 5. Errors

Errors use Problem Details (RFC 9457), `Content-Type: application/problem+json`:

```json
{
  "type": "https://judokisa.fi/api/problems/validation-failed",
  "title": "Validation failed",
  "status": 422,
  "code": "validation_failed",
  "detail": "One or more fields are invalid.",
  "errors": [
    { "pointer": "/weightClass", "code": "not_in_category", "params": { "allowed": ["-30", "-34"] } }
  ],
  "traceId": "1-6759…"
}
```

- `code` is stable and listed in openapi.yaml; feature specs add their own codes (e.g. `registration_closed`, `changes_not_allowed`).
- `detail`, `params` and `errors` **never contain personal data** — no names, emails or dates of birth — only codes, field pointers, IDs and allowed values (hard rule 2; error bodies end up in client logs).
- `traceId` links to server logs, which contain IDs only.
- Stack traces and internal paths are never returned.

## 6. Warnings ("warn, don't block")

Validation issues that must not block (eligibility, unchecked licence, possible duplicates — ux-brief.md) are returned in successful responses:

```json
{
  "registration": { "id": "…", "status": "registered" },
  "warnings": [
    { "code": "age_ineligible", "pointer": "/participants/0", "params": { "minAge": 18, "maxAge": null, "year": 2026 } }
  ]
}
```

- **Dry run:** create and update operations that can produce warnings accept `?dryRun=true`. Nothing is saved; the response shows the warnings and the outcome (e.g. "would be waitlisted"). The confirmation step before submitting uses this.
- Warnings are re-evaluated when the request is submitted for real; a dry-run result is not a promise.

## 7. Concurrency and idempotency

- **Optimistic locking:** every editable resource has an `ETag` (derived from `updated_at`). `PATCH` and actions require `If-Match`; a stale version gets 412 with the current version, so two staff members cannot silently overwrite each other. A weak tag (`W/"…"`) names the same version, because CloudFront marks the `ETag` of a compressed answer as weak.
- **Idempotency keys:** `POST` operations that create records accept an `Idempotency-Key` header (a client-generated UUID). A repeat with the same key and body within 24 hours returns the original response; the same key with a different body gets 409. Required for registration creation and batches; results uploads use their content hash instead (domain-model.md ResultsUpload).

## 8. Lists, filtering and batches

- **Pagination:** cursor-based. `?limit=` (default 50, maximum 200) and `?cursor=`; the response is `{ "items": [...], "nextCursor": "…" | null }`. Cursors are opaque and expire after 24 hours.
- **Sorting:** each list has one documented default order with a unique tie-breaker (ID); `?sort=` only where a feature spec lists alternatives.
- **Filtering:** named query parameters per list (`?status=registered&categoryId=…`); no generic query language.
- **No personal data in URLs:** searches by name, email or date of birth are `POST …/search` with the terms in the body, because URLs end up in browser history, proxies and access logs (privacy-and-data.md §8).
- **Batches:** where a feature needs many changes at once (a Club Representative registering members, F5), it gets a batch operation that returns one result per item — success with warnings, or a problem — and does not fail the whole batch for one bad item. Each item is authorized separately.

## 9. Credentials

| Credential | How it is sent |
|---|---|
| Signed-in user | `Authorization: Bearer <access token>` from the identity service |
| App key (public read, optional) | `Judokisa-App-Key: <key>` header; never in the URL. It identifies the app, has a limit of its own, and gives only the operations offered to outside apps (`BR-API-017`). It grants nothing a visitor doesn't have |
| Results client | `Authorization: Bearer <token>` obtained with the client's credentials (ADR-0006) |
| Session cookie | `__Secure-` cookie, `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`, holding the refresh token. Accepted only by the refresh and sign-out operations (features/identity-accounts.md) |
| Action token (email link) | The link opens a site page; the page sends the token in the **body** of a `POST` (e.g. `/action-tokens/redeem`), never as an API query parameter |

Public operations accept requests with no credential at all (authorization.md §3, `BR-AUTH-022`). Without an app key the caller gets the anonymous per-IP rate limit; with one, the per-key limit (operations.md §10). During the API pilot, an environment in closed mode refuses requests without a key, except reading the API description and the health check ([features/open-api.md](../features/open-api.md) `BR-API-024`). A request with more than one credential gets 400.

## 10. Caching

| Response | `Cache-Control` | Notes |
|---|---|---|
| Public, slowly changing (competition list, info pages) | `public, max-age=60, stale-while-revalidate=300` | Cached by CloudFront |
| Public, live (match list, results of a running competition, competitor pages) | `public, max-age=5` | The match list and results are polled by pages (ADR-0006); a hidden competitor page is gone within 10 seconds (BR-REC-008) |
| A public read with an app key, or in closed mode (`BR-API-026`; not the API description read without a key) | As above, with `private` instead of `public` | Never cached by CloudFront; the app may cache it |
| Anything else that depends on who asks, and every error | `private, no-store` | Never cached by CloudFront |

Public responses never depend on who is asking, so they are identical for all visitors and safe to cache: a signed-in user or app reading a public operation gets the same body and headers as a visitor. The exception is a request with an app key: its key and limit are checked every time, so its answer is `private` instead of `public`, and it may be 401, 403 or 429 (`BR-API-016`, `BR-API-017`, `BR-API-026`). A public response never sets a cookie, and the API's never sets `Vary`; public pages set `Vary: Cookie`, as below. Each operation's cache class is set with `x-cache: public-slow | public-live | private` in openapi.yaml.

**Public pages** of the website ([ADR-0007](../adr/0007-language-and-frontend.md)) have these times, in Finnish and, under `/en`, in English:

| Page | `Cache-Control` | Notes |
|---|---|---|
| Calendar (`/`) | `public, max-age=60` | Without `stale-while-revalidate`, so that free places and cancellations are at most about a minute old |
| Competition page (`/kilpailut/<slug>`) with its overview, competitors (`/kilpailijat`), video (`/video`) and registration (`/ilmoittautuminen`) tabs | `public, max-age=60` | As the calendar |
| Results: the Tulokset tab (`/kilpailut/<slug>/tulokset`) with its medal table, and the class pages (`…/tulokset/<classKey>`) | `public, max-age=5` | So that results of a running competition are fresh, as the API's results are |
| Competitor page (`/kilpailijat/<personId>`) | `public, max-age=5` | `BR-REC-008` |
| Club list (`/seurat`) | `public, max-age=60, stale-while-revalidate=300` | `public-slow`, as above |

These are times of pages only: the API's answers keep the times of the first table. An error page, "not found" included, is `private, no-store`, like every error.

**The user's own changes show at once** (Markus, 1.1.2027, #1094). A visitor's own browser also keeps a public page, so without this the user would not see what they just changed:

- After every successful write, the browser sets the cookie `judokisa-changed` with `Path=/`, `SameSite=Lax`, `Secure` on https, and a lifetime of 6 minutes (360 seconds): as long as a copy of a public page may be served, which for the club list is `max-age` and `stale-while-revalidate` together. Its value is the time of the change and nothing else. A failed request, a dry run, a `POST` that only reads (searches, previews) and the session's own `/auth/` requests set none. The site's one browser API client does this, so that no form can forget it.
- A public page and its data requests send `Vary: Cookie`, so the browser does not use a copy kept without the cookie, or with an earlier time. CloudFront keeps nothing for a request with a cookie, and such an answer is `private` instead of `public`. Visitors without a cookie are served from the cache as before.

Only the browser that made the change reads anew: other visitors may see the earlier page for the times above.

The times may change: #909 decides them from the [current site's traffic](../research/current-site-usage.md), for example a longer one for old results.

## 11. Rate limits

Over a limit, the API answers 429 with `Retry-After` (seconds). Limits are in operations.md §10. `searchCompetitors` has a lower limit than other public reads, without an app key too (`BR-OPS-014`). Responses may include `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` headers.

## 12. Cross-origin access

- Judokisa's own frontend is same-origin and needs no CORS.
- Public read operations allow any origin (`Access-Control-Allow-Origin: *`) without credentials, so club websites can show competitions and results. A public read that is `x-public-api: first-party` or `app-key`, such as `getClassResults`, doesn't.
- Other operations allow no cross-origin browser calls until "Sign in with Judokisa" is designed.

## 13. Request limits and safety

- JSON bodies only (`application/json`), at most 1 MB; file uploads use pre-signed upload addresses with their own size limits (`features/info-pages.md`). `uploadResults` is the exception: a `multipart/form-data` body of at most 5 MB, because the files are checked before anything is kept (`BR-RES-026`). It is read only after the caller is authorized.
- Unknown JSON fields in requests are rejected with 422, so typos are caught instead of ignored.
- Strings are stored and returned as plain text; nothing the API returns is meant to be rendered as HTML.
- Server time is authoritative for every deadline; clients never send "now".

## 14. OpenAPI extensions

| Extension | On | Meaning |
|---|---|---|
| `x-permission` | Every operation | The `permissions.yaml` action that authorizes it (hard rule 1) |
| `x-cache` | Every `GET` | Cache class (section 10) |
| `x-public-api` | Every operation | `public-read` (offered to outside apps without sign-in), `app-key` (offered to outside apps only with a key, [features/open-api.md](../features/open-api.md) §4), `first-party` (Judokisa's frontend only, for now), or `results-client` (JudoShiai). Answers Q38 operation by operation |
| `x-audit` | Operations that write the audit log | The §2.8 event it records |

CI checks that every operation has `x-permission`, `x-public-api` and, for `GET`, `x-cache` (operations.md §6).

## 15. Versioning and change rules

From ADR-0005:
- **Until production:** anything may change.
- **After production,** allowed in `v1`: new operations, new optional request fields, new response fields, new enum values and error codes. Clients must ignore unknown fields and tolerate unknown enum values.
- **Breaking** (needs `v2`): removing or renaming a field or operation, making an optional field required, changing a type or meaning. `v1` stays for at least 12 months after `v2` is published, with `Deprecation` and `Sunset` headers (Q54).

## 16. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-API-001` | Every operation declares `x-permission`, `x-public-api` and (for reads) `x-cache` | Hard rule 1, section 14 |
| `BR-API-002` | Error and warning bodies contain no personal data, stack traces or internal paths | Hard rule 2, §7 Security |
| `BR-API-003` | Non-blocking validation issues are returned as warnings on success, and are available through dry run | ux-brief.md, §4.3 |
| `BR-API-004` | Edits and actions require a matching `If-Match` version | Section 7 |
| `BR-API-005` | A repeated create with the same idempotency key returns the original result | Section 7 |
| `BR-API-006` | Personal data is never sent in URLs | privacy-and-data.md §8 |
| `BR-API-007` | Public responses are identical for every caller and cacheable; private responses are `no-store`. With an app key, or in closed mode (except the API description read without a key), a public response has the same body but isn't stored in shared caches, and it can be refused (`BR-API-016`, `BR-API-017`, `BR-API-026`) | Section 10 |
| `BR-API-008` | Unknown request fields are rejected | Section 13 |
| `BR-API-009` | After production, `v1` changes are backwards compatible only | ADR-0005 |

## 17. Acceptance criteria

### `AC-API-001` — Eligibility warning does not block
Verifies: `BR-API-003`
```gherkin
Given Mikko Rantanen is a Club Representative of Tampereen Judo
When he registers Kasper Ojala (born 2009) in M21 for Tampereen Talvijudo 2026 with dryRun=true
Then the response has warning "age_ineligible" and nothing is saved
When he submits the same request without dryRun and with acceptWarnings
Then the registration is created with the same warning
```

### `AC-API-002` — Stale edit is refused
Verifies: `BR-API-004`
```gherkin
Given Leena Virtanen and another manager of Espoon Kevätjudo 2027 both opened its settings
When the other manager saves a change first
And Leena saves with her older version
Then Leena gets 412 and the current version, and her change is not applied
```

### `AC-API-003` — Double submit creates one registration
Verifies: `BR-API-005`
```gherkin
Given Sanna Lehtinen submits Eetu Lehtinen's registration with idempotency key K
When the same request with key K is sent again
Then exactly one registration exists and both responses are identical
```

### `AC-API-004` — Errors carry no personal data
Verifies: `BR-API-002`
```gherkin
When a registration for Iida Lehtinen fails validation
Then the problem response contains codes, field pointers and IDs
And it does not contain Iida's name, date of birth or any email address
```

### `AC-API-005` — Public response is cacheable and the same for everyone
Verifies: `BR-API-007`
```gherkin
When a visitor and Sanna Lehtinen (signed in) request the public results of Savon Judo 2026
Then both receive the same body with "Cache-Control: public"
When Sanna requests her own registrations
Then the response has "Cache-Control: private, no-store"
```

## 18. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q38 — Which endpoints are offered to outside apps | Decided per operation with `x-public-api`; first version: public reads only | Section 14 |
| Q54 — How long an old API version is kept after a breaking change | At least 12 months, with `Deprecation` and `Sunset` headers | Section 15, ADR-0005 |
