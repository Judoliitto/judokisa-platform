# Operations

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `OPS` |
| **Requirements** | [§7 Availability, Security, Monitoring & Operations, Cost, Maintainability](requirements/7-non-functional.md), [§4.20](requirements/4.20-status-page.md) (on hold) |
| **Depends on** | [architecture.md](architecture.md), [privacy-and-data.md](privacy-and-data.md), [authorization.md](authorization.md), ADR-0002, ADR-0003, ADR-0004; ADR-0008 (planned) decides tools |
| **Last updated** | 1.1.2027 |

How Judokisa is built, deployed, watched, backed up and recovered by a small volunteer team. Tool choices (IaC, CI service) are made in ADR-0008; this spec states what they must do.

## 1. Goal

Keep the service reliable on competition days and registration deadlines with little routine work: every check automated, every deploy repeatable, every failure alerting someone, and a restore that has actually been tested.

## 2. Scope

**In scope**
- Service levels and how they are measured
- Release timing
- Environments, the delivery pipeline and database migrations
- The CI harness: every automated check a change must pass
- Monitoring, alerts and competition-day support
- Backups, restore and the quarterly restore test
- Rate limits
- Access to production and cost monitoring

**Out of scope**
- The system status page (§4.20, on hold) — until then, CloudWatch dashboards and alerts
- Retention and erasure — privacy-and-data.md
- Tool choice — ADR-0008 (IaC and CI/CD), ADR-0009 (analytics)

## 3. Service levels

| Target | Value | Measured by |
|---|---|---|
| Availability | 99.5 % per month (§7) | A function of our own calls (a) the calendar, past CloudFront's cache, and (b) the API health endpoint, both through CloudFront, once a minute. A minute counts as down when either doesn't answer 200 within 10 seconds, or when the check didn't run. It runs in the same region as the site, so it doesn't see an outage of the whole region or of a network elsewhere |
| Recovery point (data loss) | 1 hour | Database point-in-time recovery; S3 versioning |
| Recovery time (back online) | 4 hours | Quarterly restore test (section 9) |
| Public page speed | Main content within 2.5 s on 4G, response to a tap within 200 ms, no layout jumps: Cumulative Layout Shift ≤ 0.1, the Core Web Vitals "good" limit (§7, Q94) | The speed check after each staging deploy and before a production release, not on every change (section 6); real-user Core Web Vitals at analytics level 1, with the same limit at the 75th percentile. Known shifts below the limit are still fixed as bugs |

The health endpoint checks that the API runs and can reach the database; it returns no data and needs no credential (`BR-OPS-015`).

| operationId | Method and path | Permission action | `x-public-api` | Cache |
|---|---|---|---|---|
| `getHealth` | `GET /health` | `health.view` | `first-party`: not in the description for outside apps | `private` |

## 4. Release timing

There is no automated deploy freeze. Developers decide when to release and use judgment: planned maintenance and risky changes are avoided on competition weekends and registration deadline days (§7), and an urgent fix can go out at any time. An automated freeze can be added later if experience shows it is needed (Q53).

## 5. Environments and delivery

Environments are as in [architecture.md §5](architecture.md#5-environments): local, on-demand PR sandboxes, staging and production. The cloud environments use the same infrastructure code and are isolated by AWS account as described there. Non-production data comes only from sample-data.md (privacy-and-data.md §12).

### 5.1 Pipeline

| Step | Trigger | What happens |
|---|---|---|
| 1. Checks | Every push to a pull request | The CI harness (section 6); a failing check blocks merge |
| 2. PR sandbox | Explicit request for a selected PR revision after its checks and a Pulumi preview for the target stack pass | Deploy the selected revision, seed the sandbox and post its link and deployed revision on the PR. Delete the sandbox when the PR closes |
| 3. Review | Pull request ready | A review agent, separate from the author and on a model of the same grade or higher, finds no open P0 or P1 bug. P2 and P3 findings become GitHub issues (AGENTS.md Review) |
| 4. Staging | Merge to the main branch | Automatic deploy, migrations, smoke tests |
| 5. Production | A release tag, approved by a Maintainer | Migrations, deploy, smoke tests; automatic rollback of the code if smoke tests fail |

CI and deploys authenticate to AWS with short-lived federated credentials (OpenID Connect), never stored keys (architecture.md §6). Third-party CI actions are pinned to a full commit hash.

### 5.2 Database migrations

- Migrations live in the repository and run as a pipeline step before the code that needs them.
- One DDL statement per migration step; only the SQL subset of ADR-0003.
- On DSQL a change to a table can make a request that runs at the same moment fail with a conflict. Writes are tried again for up to 10 seconds and reads outside a transaction for up to 3. After that the API answers 503 `service_unavailable`.
- **Until production:** any change is allowed, but in a new migration: one that is on `main` is never edited, because staging has run it. Dev and beta data may be wiped and re-seeded (AGENTS.md Compatibility).
- **After production:** forward-only, and every migration keeps the previous code version working (expand, then contract in a later release), so a code rollback never needs a database rollback.
- Data backfills run as batched, idempotent jobs of at most 3,000 rows per transaction, not inside the migration.

### 5.3 Rollback

Redeploy the previous release. Because migrations are backwards compatible for one release (after production), this is always safe for one step back. Rolling back further is an incident (section 8).

## 6. CI harness

The Checks and Local stack workflows report results on every pull request and block merge on failure: the ruleset on `main` requires `check`, `bootstrap` and `review`. Only an admin can bypass it, on a pull request, for the changes AGENTS.md leaves to Markus. The harness selects the application and offline infrastructure suites independently (BR-OPS-013):

- **Only documentation changed:** a pull request skips both suites. Documentation is Markdown, `specs/design/` and `tools/prototype-screenshots/`. OpenAPI, permissions and the seed sources (`sample-data.md` and `appendix-clubs.md`) are test inputs. The general repository checks and agent review still run.
- **Only one suite's inputs changed:** a pull request with changes confined to `infra/` and documentation runs `pnpm infra:check` without application unit, integration or browser tests. The exception is the database functions and the other files in `infra/` that the integration tests read, listed in `tools/ci/scope.mjs`: they affect both suites. A pull request with changes confined to known application-only paths in `tools/ci/scope.mjs` and documentation runs the application suite. Both run when files affect both suites or when the scope is unclear, including changes to shared dependencies, runtime configuration, migrations or CI.
- **Already tested on main:** a push runs the offline infrastructure and application unit checks. It skips integration and browser tests when both passed on the same files, or on an ancestor followed only by documentation and infrastructure changes, with the same exception. A skipped or cancelled run doesn't count as passed.
- **In doubt, the tests run.**

The integration tests and the parts of the browser tests run at the same time, each on its own stack. The [command reference](../README.md#commands) lists the local commands.

| Check | Fails when | Source |
|---|---|---|
| Type check, lint, format | Any error | §7 Maintainability |
| Unit and integration tests | Any failure; integration tests run against PostgreSQL with the DSQL subset. On Aurora DSQL itself they are proposed to run weekly, without blocking a merge (developer-experience.md §6.1) | ADR-0003 |
| Acceptance criteria coverage | An `AC-` ID in an Approved spec has no test named after it, or a test names an unknown ID | specs/README.md |
| Generated authorization tests | Any (action, role, scope) case from `permissions.yaml` behaves differently from the file | authorization.md §11 |
| OpenAPI contract and `x-permission` | An operation has no or an unknown `x-permission`; the implementation differs from `api/openapi.yaml` | Hard rule 1 |
| SQL subset lint | A migration, or SQL in application code, breaks a rule in `packages/db/src/sql-lint.ts`, which has the full list | ADR-0003 |
| Personal data in logs | Code passes anything but IDs and primitives to the logging helper | privacy-and-data.md §8 |
| Analytics payload test | An analytics payload contains a UUID, email address or long number | privacy-and-data.md §9.1 |
| Accessibility | Automated WCAG 2.2 AA checks find a violation on any page in the preview | §7 Accessibility |
| Translations | A user-visible text key lacks Finnish or English | §4.15 |
| Infrastructure policy | A log group has no retention or more than 30 days; a Lambda has no declared log group or is attached to a VPC; a database isn't locked against deletion; a resource is outside the EU; an S3 bucket doesn't block public access; an IAM permission covers every action or every resource | privacy-and-data.md §8, architecture.md §4 |
| Agent review | The review agent reports an open P0 or P1, or produces no result; P2 and P3 findings are filed as issues (`.github/workflows/agent-review.yml`, `REVIEW.md`) | AGENTS.md Review |
| Secret scanning | A secret-like value is committed | Hard rule 5 |
| Dependency scanning | A dependency has a known Moderate, High or Critical vulnerability without a recorded exception | §7 Security |
| Test data check | Fixtures or seeds contain names not in sample-data.md | Hard rule 3 |

**The speed check** isn't one of the checks in the table: it doesn't run on a pull request, and it blocks neither a merge nor an ordinary deploy. It measures the speed of the key public pages (section 3, §7 Performance):

- **After each staging deploy** it only reports ([#1063](https://github.com/Judoliitto/judokisa-platform/issues/1063)).
- **Before a production release** a clear regression stops the release until a person accepts it. This is built with the release workflow ([#938](https://github.com/Judoliitto/judokisa-platform/issues/938)).

## 7. Monitoring and alerts

Alerts go to the operator contact (Q18) by email; the competition-day alerts also by a push channel chosen in ADR-0008. Every alert links to a CloudWatch dashboard or log query that shows the cause without personal data.

| Alert | Condition | Severity |
|---|---|---|
| Service down | Availability check down 5 minutes in a row. A second email tells when it answers again | Critical |
| Error rate | Server errors over 2 % of requests in 5 minutes, at least 20 errors | High |
| Slow API | 95th percentile latency over 2 s for 10 minutes | Medium |
| Failed jobs | Any message in a dead-letter queue | High |
| Retention or expiry job failed | No nightly run has finished in 26 hours, also when none was started (ADR-0011) | High |
| Backup | No successful backup or copy in the last 26 hours | High |
| Results upload failing | A results client of a live competition gets errors for 5 minutes, or a live competition receives no upload for 15 minutes | Critical (competition day) |
| Email | Bounce rate over 4 % or complaint rate over 0.08 % (below the levels where Amazon SES suspends sending) | High |
| Cost | Monthly forecast over 80 % and 100 % of the budget per account, or 80 % of it spent: AWS has no forecast for about the first five weeks | Medium |
| Security | Root account sign-in; changes to IAM or to the audit table's grants; WAF blocking an unusual volume | High |

**Competition-day dashboard:** one CloudWatch dashboard with availability, error rate, latency, results uploads per live competition, email delivery and job queues. It stands in for the status page (§4.20) until that is built.

## 8. Incidents and competition-day fallbacks

| Situation | Fallback |
|---|---|
| Results interface unavailable | JudoShiai keeps running offline at the venue; uploads resume when the service is back. Uploads are idempotent (domain-model.md ResultsUpload content hash), so replaying them is safe |
| Outage near a registration deadline | The Competition Manager extends the deadline or reopens registration (`registration.set_open_state`); no developer needed |
| Email delivery suspended | Registrations still succeed; confirmations are queued and sent when delivery resumes; users see their registrations in "My registrations" |
| Identity service unavailable | Public pages and the results interface keep working; signed-in actions are unavailable until it returns |

After every Critical incident a short written review (what happened, impact, fix, follow-ups) is added to the repository's operations documentation. Reviews contain no personal data.

## 9. Backups and restore

| Data | Backup | Kept |
|---|---|---|
| Database | Point-in-time recovery, which must be turned on for each cluster ([#920](https://github.com/Judoliitto/judokisa-platform/issues/920)), plus daily backups through AWS Backup, copied to a second EU region (ADR-0002) | 30 days (§7) |
| Files (S3: info page files, pictures, invitation PDFs) | Versioning; replication to the second EU region | Old versions 30 days |
| JudoShiai uploads (S3) | Versioning and replication to the second EU region | Indefinitely — they are the source of the match history (§7) |
| Infrastructure and configuration | The repository (infrastructure as code) | Git history |
| Secrets | Recreated from their sources (rotation runbook); not backed up as values | — |
| Identity service users | Not backed up (see 9.2) | — |

All backups are encrypted with AWS-managed or customer-managed keys.

### 9.1 Quarterly restore test

1. Restore the latest database backup and file versions into an isolated restore-test account. The database comes back as a new cluster with a new address.
2. Re-apply completed erasures and retention (privacy-and-data.md §4) before anything else reads the data.
3. Run the smoke tests and regenerate match history from the JudoShiai uploads for one completed competition.
4. Record the time taken (against the 4-hour RTO) and the data loss (against the 1-hour RPO).
5. Delete the restore-test account's data.

The result and date are recorded in the operations documentation (later on the status page, §4.20). A missed quarter is an alert.

### 9.2 Losing the identity service user pool

Cognito user pools cannot be restored from a backup. Recovery relies on ADR-0004's design: Judokisa's own account ID is the identity, and sign-in methods link only on a verified email. A new user pool is created from infrastructure code; on each user's first sign-in, the backend links the new identity-service subject to the account whose verified notification email matches (a new IdentityLink). Passkeys must be registered again; everything else — roles, delegations, history — is unaffected.

## 10. Rate limits

Starting values, tuned after the beta from level 0 metrics. For comparison, the [current site's traffic](research/current-site-usage.md), also its bursts (#909). Limits answer 429 with a retry time.

| What | Limit (starting value) | Where |
|---|---|---|
| Public reads without an app key | 600 requests per 5 minutes per IP | AWS WAF rate rule |
| Competitor searches without an app key, part of the row above too | 30 searches per 5 minutes per IP (`BR-OPS-014`, Q183) | AWS WAF rate rule |
| Public reads with an app key | 6,000 requests per 5 minutes per key | Backend (API Gateway HTTP APIs have no usage plans) |
| The API pilot's keys | 600 requests per 5 minutes per key, of which at most 30 competitor searches (`BR-API-022`, Q175, Q176) | Backend |
| Sign-in code requests | 5 per 15 minutes per email address, 20 per hour per IP | Backend, plus the identity service's own limits |
| One-click referee links | 20 per hour per token, 60 per hour per IP | Backend |
| Profile picture reports | 10 per day per IP or account | Backend |
| Results uploads | 120 per minute per results client | Backend |
| Signed-in API calls | 1,200 requests per 5 minutes per account | Backend |

Cached public pages served by CloudFront do not count against the API limits.

## 11. Access to production

- **Day-to-day maintainers** get read-only access to production logs, metrics and dashboards, which contain no personal data (§2.2: no access to personal data through the Maintainer role).
- **Production data access** (database, S3, identity service) is limited to approved people (Q18): the project team proposes each person and the federation approves them (Markus, 28.12.2026). Access is through single sign-on with a second factor, and every session is recorded by AWS CloudTrail.
- A **break-glass** root account has a hardware second factor kept by the federation; its use alerts (section 7).
- Nobody reads personal data in production outside an incident or a GDPR request; when it happens, the reason is recorded in the incident review.
- **First Administrator** ([features/admin.md](features/admin.md) `BR-ADM-012`): once for a new environment, after the person has signed in and so has an account, somebody with approved access runs `pnpm first-administrator` with `DATABASE_URL` set to that environment's database. It asks for the person's sign-in email without showing it. It refuses while there is an active Administrator, and writes an audit entry with `via` `command:first-administrator`. Later Administrators are named on the site. It finds the account by the email of the local identity service, so it works on the local stack only until the lookup in Cognito is built (Q200).

## 12. Cost monitoring

- A budget with alerts per AWS account (section 7). Staging has $20 a month, and the federation's IT admin gets the alerts (Markus, 31.12.2026).
- Fixed monthly costs are listed with their reason in [architecture.md §7](architecture.md#7-cost-guardrails).
- A monthly cost review by the operator; any new fixed cost needs a reason in architecture.md before it is added.
- Preview environments must cost close to nothing when idle; a preview stack older than 14 days without a commit is deleted.

## 13. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-OPS-001` | *Retired:* automated deploy freeze removed | — |
| `BR-OPS-002` | Every check in the table of section 6 must pass before a change can merge; a test skipped under BR-OPS-013 counts as passed | §7 Maintainability, AGENTS.md |
| `BR-OPS-003` | After production, every migration keeps the previous release working | AGENTS.md Compatibility |
| `BR-OPS-004` | Production deploys run smoke tests and roll back the code automatically on failure | §7 Availability |
| `BR-OPS-005` | Every alert in section 7 reaches the operator contact | §7 Monitoring |
| `BR-OPS-006` | Backups are encrypted, copied to a second EU region and kept 30 days; JudoShiai uploads are kept indefinitely | §7 Availability, Data Integrity |
| `BR-OPS-007` | A restore is tested every quarter and re-applies completed erasures first | §7, privacy-and-data.md §4 |
| `BR-OPS-008` | After losing the identity user pool, users regain their accounts by signing in with their verified email | ADR-0004 |
| `BR-OPS-009` | Requests over a rate limit get 429 with a retry time | §7 Security |
| `BR-OPS-010` | CI and deploys use short-lived federated credentials only | Hard rule 5, architecture.md §6 |
| `BR-OPS-011` | Only people whom the federation has approved can access production personal data, with a second factor and recorded sessions | §2.2, §7 Privacy |
| `BR-OPS-012` | Results uploads replayed after an outage are stored once each, and the match list ends up the same as without the outage | Section 8 |
| `BR-OPS-013` | A pull request can skip a test suite if none of its inputs changed. A push to main can skip integration and browser tests only if both passed with the same inputs. Missing or ambiguous evidence runs the tests (section 6) | §7 Maintainability |
| `BR-OPS-014` | Competitor searches without an app key have a lower limit of their own for each visitor's IP address, signed in or not: the number is in section 10. It counts `searchCompetitors` and searches posted to the search page, which works without JavaScript. Other public reads keep their limit. A search with a key counts against the key's limit instead (`BR-API-022`) | §7 Security, Q183 |
| `BR-OPS-015` | `GET /api/v1/health` answers 200 when the database answers within 1 second, otherwise 503 `service_unavailable`. Anyone may read it, also in closed mode (`BR-API-024`). The answer never tells a reason or any data and is never cached. Checkers call it every few seconds, so it reads no table, and only failures are logged | §7 Availability, #973 |

## 14. Acceptance criteria

### `AC-OPS-001` — *Retired* with the deploy freeze

### `AC-OPS-002` — *Retired* with the deploy freeze

### `AC-OPS-003` — Failed smoke test rolls back
Verifies: `BR-OPS-004`
```gherkin
Given a release whose smoke tests fail in production
When it is deployed
Then the previous release is serving again within 10 minutes
And an alert is sent
```

### `AC-OPS-004` — Dead-letter queue alerts
Verifies: `BR-OPS-005`
```gherkin
Given a registration confirmation email for Sanna Lehtinen fails on every retry
When the message lands in the dead-letter queue
Then the operator is alerted with the queue name and message ID, without Sanna's email address
```

### `AC-OPS-005` — Results upload replay is safe
Verifies: `BR-OPS-012`
```gherkin
Given the results interface was down during Lahden Marraskuun Judo 2026
When JudoShiai sends the same uploads again after recovery
Then each upload is stored once and the match list is correct
```

### `AC-OPS-006` — Restore test re-applies erasure
Verifies: `BR-OPS-007`
```gherkin
Given Aino Koskinen's deletion was executed after the backup was taken
When the backup is restored in the restore test
Then Aino's erased fields are empty before the smoke tests run
```

### `AC-OPS-007` — Recovering accounts after losing the user pool
Verifies: `BR-OPS-008`
```gherkin
Given the identity user pool is replaced with a new one
When Sanna Lehtinen signs in with Google using her verified email
Then she reaches her existing account with her guardian delegations for Eetu and Iida
```

### `AC-OPS-008` — Rate limit
Verifies: `BR-OPS-009`
```gherkin
Given a visitor without an app key has made 600 public API requests in 5 minutes
When they make another request
Then the response is 429 with a retry time
And cached public pages still load
```

### `AC-OPS-009` — Lower limit for competitor searches
Verifies: `BR-OPS-014`, `BR-OPS-009`
```gherkin
Given a visitor without an app key has made 30 competitor searches in 5 minutes
When they search for competitors again, through the API or the search page
Then the response is 429 with a retry time
And they can still get the competition list
And a visitor at another IP address can still search
```

### `AC-OPS-010` — Health check
Verifies: `BR-OPS-015`
```gherkin
Given the API runs in closed mode and its database answers
When a checker without a credential reads GET /api/v1/health
Then the answer is 200 without a body, with Cache-Control "private, no-store"
When the database refuses or doesn't answer within 1 second
Then the answer is 503 without the reason
And GET /api/v1/openapi.json doesn't show the operation
```

## 15. Notifications

None to users. Alerts to the operator are listed in section 7.

## 16. Edge cases

- **Restore during a competition:** results uploaded after the restore point are replayed from JudoShiai (section 8) or from the replicated upload bucket.
- **Alert storm:** alerts are grouped per condition; one notification per condition per 30 minutes.

## 17. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q18 — Who operates the system and receives alerts | A configurable operator contact; only people whom the federation has approved have access to production data | Sections 7, 11 |
| Q41 — Public status message on competition days | Not in the first version | Section 7 |
| Q53 — Deploy freeze | Answered: no automated freeze; developers time releases by judgment | Section 4 |
| ADR-0008 — IaC tool, CI service, alert push channel, repository hosting | — | Sections 5, 6, 7 |
