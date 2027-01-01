# Architecture

| | |
|---|---|
| **Status** | Draft |
| **Requirements** | §1, §4.7, §4.14, §4.19 (architecture requirements), §7 |
| **Depends on** | ADR-0002 cloud provider (AWS), ADR-0003 database (Aurora DSQL), ADR-0004 identity service (Cognito) — all accepted |
| **Last updated** | 29.12.2026 |

This document describes the system's building blocks and the rules that hold across all of them. Section 3 is the logical, provider-neutral architecture; section 4 maps it to AWS services (ADR-0002). Technology choices are made in ADRs (section 8), not here.

Sections 2 to 4 describe the target. What exists today is drawn in [apps/README.md](../apps/README.md) and [infra/README.md](../infra/README.md#what-runs-on-staging).

## 1. Goals and constraints

| Goal | From | What it means for the architecture |
|---|---|---|
| Covers all requirements | Markus, criterion 1 | Every building block below has a service or component behind it, in the EU |
| Low running cost | Markus, criterion 2; §7 Cost | Usage-based services that cost close to nothing when idle; no always-on servers; fixed costs listed and justified |
| Easy to maintain | Markus, criterion 3; §7 Cost, Maintainability | Few services, one backend, one IaC tool, no servers to patch; runnable locally |
| API first | §4.19 | Judokisa's own frontend uses the same public, versioned API as outside apps |
| One authorization point | §4.19, AGENTS.md hard rule 1 | Every request — frontend, outside app, JudoShiai — is authorized in the backend, in one place, from `permissions.yaml` |
| Privacy by design | §7 | EU hosting; no personal data in logs; minimal data to third parties |
| Accessible and fast on phones | §7 Accessibility, Performance | Public pages server-rendered or pre-rendered and cached; WCAG 2.2 AA |
| Reliable on competition days | §7 Availability | 99.5 %/month; planned maintenance avoided on competition weekends and deadline days (by judgment, not enforced); RPO 1 h, RTO 4 h |

Scale is small (§9): thousands of persons, hundreds of competitors per competition, a few hundred spectators at peak. **Capacity is not a design driver; cost and simplicity are.**

## 2. Context

```mermaid
flowchart LR
  visitor[Public visitor] --> web
  user[Signed-in user:<br/>athlete, guardian, coach,<br/>referee, staff, admin] --> web
  web[Judokisa web app] --> api[Judokisa API]
  extapp[Club and personal apps] --> api
  judoshiai[JudoShiai at the venue] -->|results interface| api
  api --> idp[Identity service]
  idp --> social[Google / Apple / Microsoft]
  api --> email[Email service]
  api --> push[Browsers: web push]
  web --> video[YouTube / Vimeo embeds]
  maintainer[Maintainer] --> ops[Cloud monitoring]
```

SuomiSport is on hold (§4.9) and not shown.

## 3. Logical architecture

```mermaid
flowchart TB
  subgraph edge[Edge]
    cdn[CDN + WAF<br/>cache, rate limits, TLS]
  end
  subgraph app[Application]
    web[Web frontend<br/>public pages pre-rendered or server-rendered]
    api[API<br/>/v1, OpenAPI]
    authz[Authorization layer<br/>permissions.yaml]
    domain[Domain modules<br/>identity, competitions, registration,<br/>referees, results, records, info pages]
    ingest[Results ingest<br/>JudoShiai client]
    jobs[Jobs and scheduler]
  end
  subgraph data[Data]
    db[(Database)]
    files[(File storage)]
    raw[(Raw results uploads<br/>versioned)]
    audit[(Audit log)]
  end
  idp[Identity service]
  notify[Notifications<br/>email, web push, .ics]

  cdn --> web
  cdn --> api
  web --> api
  api --> authz --> domain
  ingest --> authz
  domain --> db
  domain --> files
  domain --> audit
  ingest --> raw
  ingest --> domain
  jobs --> domain
  domain --> notify
  api -. verifies tokens .-> idp
```

### Building blocks

| Block | Responsibility | Key rules |
|---|---|---|
| **CDN + WAF** | TLS, caching of public pages and public API responses, rate limiting, basic attack filtering | HTTPS only, HSTS; strict CSP; rate limits on sign-in, one-time codes, one-click links and public API (§7, §4.19) |
| **Web frontend** | All screens in §8, Finnish and English | Public pages are fast on 4G and indexable (§4.12, §7 Performance); calls only the public API — no private backdoor endpoints |
| **API** | Versioned REST API described in `api/openapi.yaml` | Every operation has `x-permission`; same API for own frontend, outside apps and JudoShiai (§4.19); style in ADR-0005 |
| **Authorization layer** | Decides every request from: caller identity (account, app, competition credential), roles, delegations, age rules, app permission level | One implementation, called before any domain logic; generated tests from `permissions.yaml`; details in `authorization.md` |
| **Domain modules** | Business logic per area, matching the feature specs | Modules inside one deployable backend (a modular monolith), not separate services; each module owns its tables |
| **Identity service** | Sign-in (email code / magic link, passkeys, Google, Apple, Microsoft), tokens, stable account identifier | Managed service preferred; Judokisa keeps all *authorization* in its own backend; standard OpenID Connect so "Sign in with Judokisa" (§4.19) can be added; chosen in ADR-0004 |
| **Results ingest** | Receives live data from JudoShiai: draws, match order per tatami, results, standings | Competition-scoped credentials; idempotent; every upload stored raw and versioned so match history can be regenerated (§4.7, §7); HTTPS only — sent by a venue uploader or an HTTPS upload in JudoShiai (Q36 answered, Q61); details in ADR-0006 |
| **Live updates** | Pushes or serves changing data (results, match list) to open pages | Pages update without reload (§4.7); simplest option first: short-interval polling of CDN-cached JSON, upgraded to push only if needed; decided with ADR-0006 |
| **Jobs and scheduler** | Reminders, notifications, retention deletes (contact details 3 months after a competition), guardian expiry at 18, waiting list promotion, image processing | Idempotent and retry-safe; failures alert (§7 Monitoring); time-based rules evaluated in Europe/Helsinki; where possible, rules are evaluated at request time (e.g. "is registration open?") rather than by a job flipping a flag |
| **Notifications** | Email, web push, calendar files (.ics), from the catalog in `features/notifications.md` | SPF, DKIM, DMARC; bounces handled; for minors, sent to guardians (§3 Person) |
| **Database** | Persons, accounts, delegations, competitions, registrations, referees, pages, match history | Chosen in ADR-0003; transactions where rules require them (capacity and waiting list) |
| **File storage** | Info page files and images, profile pictures, invitation PDFs | Images resized and metadata stripped on upload (§3); file versions keep their address (§3) |
| **Audit log** | Append-only record of the events in §2.8 | Who, on whose behalf, via which app, what, when, before/after; read only by Administrators; retention Q9 |

[Backend conventions](backend-conventions.md) describe how to implement a domain module and test its boundaries.

### Cross-cutting rules

1. **No personal data in logs, metrics or traces** — record identifiers only (AGENTS.md hard rule 2, §7). Enforced by a logging helper that accepts IDs, not objects.
2. **All times stored in UTC, shown and evaluated in Europe/Helsinki** (§4.15).
3. **Everything translatable** — no user-visible text in code outside the translation files (§4.15).
4. **Secrets only in the cloud's secret store**, never in code, config files or CI logs (hard rule 5).
5. **Idempotency** for results ingest, job handlers and registration submits (double clicks on a weak phone connection).
6. **Stable, never-reused account identifier** from day one (§4.19), separate from email address.
7. **Breaking changes allowed until production**, then backwards compatible (specs/README.md).

## 4. Service mapping

Use **AWS eu-north-1 (Stockholm)** and copy backups to a second EU region ([ADR-0002](adr/0002-cloud-provider.md)). Keep all Lambda functions outside a VPC to avoid NAT Gateway costs. When adding an AWS service, explain why it is needed in the table below. Rows marked with an ADR stay open until that ADR is decided.

| Building block | AWS service | Notes |
|---|---|---|
| CDN + WAF | CloudFront, AWS WAF | One address for pages, static files and the API. Billed by use, with no fixed cost. WAF comes later (slice 11) and has a fixed base cost — keep the rule set small |
| Web frontend | Static assets on S3 via CloudFront; public pages server-rendered in Lambda behind API Gateway and cached by CloudFront; signed-in screens rendered in the browser | ADR-0007 (React Router v8) |
| API, authorization, domain modules | API Gateway HTTP API + Lambda | One backend codebase |
| Identity service | Cognito Essentials, behind our own sign-in screens; email one-time code, passkeys, Google, Apple, Microsoft (OpenID Connect federation) | ADR-0004 |
| Results ingest | Same API (separate route group and credentials); raw uploads to S3 with versioning | ADR-0006 |
| Live updates | Polling CloudFront-cached JSON; API Gateway WebSocket or AppSync Events only if needed | ADR-0006 |
| Jobs and scheduler | EventBridge Scheduler starts one nightly Lambda function that runs our code; SQS keeps failed runs | [ADR-0011](adr/0011-scheduled-jobs.md). Dead-letter queue with alerts |
| Notifications | Outbox table, SES; web push via VAPID from Lambda | [ADR-0012](adr/0012-email-outbox-and-secret-links.md) |
| Database | Aurora DSQL, confirmed by the spike in ADR-0003 | ADR-0003 |
| File storage | S3 + Lambda image processing | |
| Audit log | Database table (append-only) | Separate store only if retention or volume demands it |
| Secrets | SSM Parameter Store (free tier) or Secrets Manager | |
| Monitoring | CloudWatch logs, alarms and dashboards; Route 53 health checks; AWS Budgets for the cost alert | Log retention limited (§7 Privacy); details in operations.md. AWS Budgets follows the bill of a whole account and sends email itself, and costs nothing without budget actions. It is a global service (`budgets.amazonaws.com`): we can't choose an EU region for it, and the `eu-region` policy checks only the provider's region. It keeps the receiver's email address, so this is an accepted exception to keeping data in the EU, and the address is a role mailbox, not a person's own. Route 53 publishes the numbers of its health checks only in us-east-1, so their alarms and the alarms' email list (SNS) are there, with the same mailbox: a second accepted exception (#1084), and the only resources outside the EU that `eu-region` lets through |
| Usage analytics | Level 0: CloudWatch metrics and log queries. Level 1–2: CloudWatch RUM (cookie-less) or an EU cookie-less analytics service | ADR-0009; levels and rules in privacy-and-data.md §9.1 |
| Backups | Database point-in-time recovery; AWS Backup copy to a second EU region | Quarterly restore test (§7) |

How the current site is used, and what it means for caching, limits and the database: [current-site-usage.md](research/current-site-usage.md).

## 5. Environments

| Environment | Purpose | Data | Lifetime |
|---|---|---|---|
| Local | Development, tests; runs without AWS ([developer-experience.md](developer-experience.md)) | Seeded from `sample-data.md` | — |
| Preview | On-demand sandbox for a selected PR revision, with one stack per PR | Seeded from `sample-data.md` | Deleted when the PR closes |
| Staging | The first beta, the pilot on sample data, and release candidates. Open to everyone, also the API (Q208) | `sample-data.md` only, always; never real data or copies of production (privacy-and-data.md §12) | Permanent |
| Production | Real use | Real data | Permanent; created when we prepare to go live, possibly with the API before the website |

Each environment is a separate, fully code-defined stack in its own cloud account or project, so a mistake in preview can never touch production data. No production data ever leaves production.

**Simultaneous Lambda runs:** every account needs AWS's normal quota of **1,000**, production included. All functions of an account share it, and a page made on the server uses two runs. A new account can start with only 10, and above that visitors get 503 before our code runs. Staging has 1,000 (read 1.1.2027). The quota belongs to one account, so it is requested separately for production (step B9 of the [delivery plan](delivery-plan.md)).

## 6. Security baseline

OWASP ASVS level 2 (§7). Architecture-level controls:

- Tokens from the identity service are verified in the backend on every request; no session state in the frontend that the backend trusts.
- One-click referee links (§4.14) and results upload credentials (§4.7) are separate, narrowly scoped, expiring credentials — never a general sign-in.
- Least-privilege roles per function; no shared admin credentials; CI deploys with short-lived federated credentials, not stored keys.
- Uploads are type-checked, size-limited and processed out of band; user content is never rendered as HTML (§3 blocks).
- Dependency and secret scanning in CI; penetration test before launch (§7).

## 7. Cost guardrails

- Prefer services billed per request or per second over per hour.
- Every fixed monthly cost is listed in this section with its reason, once known.
- Budget alerts per environment; preview environments must cost close to nothing when idle.
- Log retention limited (e.g. 30 days) unless a requirement says otherwise.

| Fixed cost | Reason | Estimate |
|---|---|---|
| One KMS key per account | Encrypts the secret values in the Pulumi state (ADR-0008) | About $1 a month |
| Two Route 53 health checks per environment that has them | Alarm when the site is down, and keep its functions awake (#1084). $1 each for HTTPS; $2.75 each if AWS doesn't count the addresses as our own | $2, at most $5.50 a month |
| *(more after ADR-0002–0004)* | | |

**The API's usage cost has a ceiling:** API Gateway lets through about 20 requests a second in staging, which would be 52 million a month. At that rate all month, API Gateway, Lambda and logs would cost very roughly $100 to $200, from AWS's example prices for the US (30.12.2026), without the database. Normal use costs cents. The website has the same limit of its own, so the two together could cost about twice that. CloudFront's own traffic has no ceiling before WAF (slice 11), but its first 1 TB and 10 million requests a month are free. The health checks' calls come on top: an estimated $2 to $4 a month of API Gateway, Lambda and logs. An email tells when the costs of staging approach $20 a month ([infra/README.md](../infra/README.md#the-cost-alert)).

## 8. Decisions

| ADR | Decision | Status |
|---|---|---|
| [ADR-0001](adr/0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [ADR-0002](adr/0002-cloud-provider.md) | Cloud provider: AWS eu-north-1 | Accepted |
| [ADR-0003](adr/0003-database.md) | Database: Aurora DSQL, confirmed after a spike | Accepted |
| [ADR-0004](adr/0004-identity-service.md) | Identity service: Cognito Essentials behind our own screens | Accepted |
| [ADR-0005](adr/0005-api-style.md) | API style: REST-style HTTP + JSON, OpenAPI 3.1, `/api/v1` | Accepted |
| ADR-0006 | Results interface transport and live updates | Planned (Q36 answered: HTTPS only; uploader vs. JudoShiai upload open, Q61) |
| [ADR-0007](adr/0007-language-and-frontend.md) | Language, rendering and frontend: TypeScript; server rendering for public pages only; React Router v8 | Accepted |
| [ADR-0008](adr/0008-infrastructure-as-code-and-ci-cd.md) | IaC and CI/CD: Pulumi in TypeScript, state in S3 per account; GitHub Actions with OIDC | Accepted |
| ADR-0009 | Usage analytics tool (level 1–2) | Planned, before beta |
| [ADR-0010](adr/0010-backend-architecture.md) | Backend application architecture | Proposed |
| [ADR-0011](adr/0011-scheduled-jobs.md) | Scheduled jobs: logic in the application, started by EventBridge Scheduler once a night | Accepted |
| [ADR-0012](adr/0012-email-outbox-and-secret-links.md) | Email: a small outbox, Mailpit locally, secret links made when sent | Accepted |

## 9. Open points

To verify in the cloud slices (delivery-plan.md): Cognito in slice 0c, the rest in slice 0b.

- **Aurora DSQL:** verified on 30.12.2026 (ADR-0003).
- **Pulumi:** stack locking with the S3 state backend, and the other ADR-0008 items.
- **Cognito email-code sign-in** (ADR-0004), configured through Pulumi:
  - email one-time codes through the API in eu-north-1 on Essentials;
  - SES with our own domain as the sender (Cognito's default email has a low daily limit, to verify);
  - code lifetime and resend limits that fit the sign-in screens in identity-accounts.md;
  - sign-in request quotas at a registration-deadline peak;
  - Finnish and English message texts.

Other open points:


- Who operates the system and receives alerts (Q18) — affects monitoring setup, not structure.
- Whether a second sign-in factor is required for federation roles (Q40) — affects ADR-0004.
- Whether JudoShiai data is sent by a venue uploader or by an HTTPS upload in JudoShiai (Q61) — affects ADR-0006, not the API.
