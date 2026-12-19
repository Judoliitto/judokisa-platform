# ADR-0005: API style and versioning

| | |
|---|---|
| **Status** | Accepted (13.12.2026): REST-style HTTP + JSON described in OpenAPI 3.1, served at `/api/v1` on the site's origin |
| **Date** | 12.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | api/conventions.md, api/openapi.yaml, every feature spec's API section, ADR-0006 (results interface), ADR-0007 (frontend) |

## Context

§4.19 requires an **API-first** backend: Judokisa's own web frontend, club and personal apps, and JudoShiai all use the same documented, versioned API, authorized in one place. The API must be publishable as an OpenAPI description, readable without sign-in for public data, cheap to cache at the CDN, and simple for volunteer developers and outside app authors.

The style chosen here shapes every endpoint, so it is decided before `api/openapi.yaml` is written.

## Decision drivers

1. **Fits §4.19 and the authorization model:** one permission action per operation (`x-permission`), public reads without credentials, outside apps later.
2. **Cheap and fast public reads:** public pages and live results are served from CloudFront's cache (architecture.md).
3. **Easy for others to use:** club developers and personal app authors should need nothing beyond HTTP and JSON.
4. **Easy to maintain:** tooling for contract tests, generated clients and documentation; few concepts.

## Options considered

| Option | Fit with drivers |
|---|---|
| **A. REST-style HTTP + JSON, described in OpenAPI 3.1** | One operation = one HTTP method and path = one permission action, which matches `permissions.yaml` exactly. GET responses cache naturally at the CDN. Every language can call it. OpenAPI gives documentation, contract tests and generated clients. Downside: several requests for some screens; solved with purpose-built read endpoints where needed |
| B. GraphQL | One flexible endpoint suits complex screens. But authorization becomes per field and per nested object rather than per operation, which works against "one action per operation" and the generated authorization tests; public responses are POSTs and hard to cache at the CDN; query cost limits are needed for public access; harder for casual club developers |
| C. RPC tied to the frontend language (e.g. tRPC) | Very productive inside one TypeScript codebase, but not a public, language-neutral API — fails §4.19 |
| D. gRPC | Efficient, but browsers and simple club scripts cannot call it directly; poor CDN caching |

## Decision

**Option A.**

- **Style:** resource-oriented HTTP + JSON. Status changes that are not simple field edits are explicit actions (`POST /v1/registrations/{id}/withdraw`), matching the state machines in domain-model.md §10.
- **Contract:** OpenAPI 3.1 in `specs/api/openapi.yaml` is the source of truth; every operation has `operationId` and `x-permission`. The implementation is tested against it in CI (operations.md §6).
- **Address:** served on the same origin as the site, under `https://judokisa.fi/api/v1/…`, through CloudFront. Same origin means no CORS for Judokisa's own frontend and one TLS certificate; outside apps call the same address, with CORS allowed for public reads.
- **Versioning:** the major version is in the path (`/v1`).
  - **Until production:** breaking changes are made in `v1` freely (AGENTS.md Compatibility).
  - **After production:** `v1` gets only backwards-compatible changes (new endpoints, new optional fields, new enum values that clients must tolerate). A breaking change creates `v2`; `v1` keeps working for at least 12 months after `v2` is published, and its responses carry `Deprecation` and `Sunset` headers (Q54).
- Details — errors, pagination, languages, idempotency, caching — are in [api/conventions.md](../api/conventions.md).

## Consequences

- Screens that need data from several resources get dedicated read endpoints (e.g. a "my registrations" view) rather than many calls; these still have one permission action each.
- JudoShiai's results interface (ADR-0006) is a set of operations in the same API, not a separate protocol. JudoShiai itself cannot make HTTPS calls (Q36), so a venue uploader or an HTTPS upload added to JudoShiai calls these operations (Q61).
- Generated TypeScript types for the frontend come from the OpenAPI file, so the contract and the code cannot drift silently.

## To verify (with ADR-0007)

- The frontend framework (ADR-0007) can call a same-origin `/api` path served by API Gateway behind CloudFront in local development and preview environments.
