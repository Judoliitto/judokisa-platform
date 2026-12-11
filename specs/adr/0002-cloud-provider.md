# ADR-0002: Cloud provider

| | |
|---|---|
| **Status** | Accepted (11.12.2026): AWS, region eu-north-1 (Stockholm), backups in a second EU region |
| **Date** | 11.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | Every other ADR, especially ADR-0003 database and ADR-0004 identity service |

## Context

The cloud provider decides which managed services are available for the database, sign-in, email, scheduled jobs, live updates and backups. Changing it later means rewriting the infrastructure code and, depending on the services used, parts of the application.

The board deck for 15.12.2026 already assumes **serverless AWS** with build-time running costs of roughly 600–1,900 €/year. Choosing another provider is still possible, but the deck's cost figures would need checking.

## Decision drivers (in priority order, as set by Markus)

1. **Supports all the requirements.** The provider, alone or with a small number of EU-hosted add-ons, must cover:
   - EU/EEA hosting and a data processing agreement (§7 Privacy by Design)
   - Passwordless sign-in: email one-time code or magic link, passkeys, Google, Apple, Microsoft (§4.14); later, acting as an OpenID Connect provider for outside apps with user consent (§4.19)
   - A database that fits highly relational data (persons, delegations, registrations, permissions)
   - Pages that update live during competitions (§4.7, §4.18)
   - Scheduled and background jobs: reminders, automatic registration close, guardian expiry at 18, deleting contact details 3 months after a competition
   - Transactional email with SPF, DKIM, DMARC and bounce handling (§7); web push
   - File storage with image resizing and metadata stripping (§3)
   - Rate limiting and a web application firewall (§7 Security, §4.19)
   - Encrypted backups in a second location, RPO 1 h, RTO 4 h, 30-day retention (§7)
   - Infrastructure as code, automated deployments, a staging environment and a preview per pull request (§7, handover)
2. **Low running cost.** Usage-based services that cost close to nothing when idle. Traffic is small and peaks on competition days and registration deadlines (§9).
3. **Easy to maintain.** Few services, no servers to patch, and skills that volunteers are likely to have.

## Key finding

Compute, storage, email and scheduling are a commodity: every option below covers them serverlessly. **The two requirements that separate the options are identity and the database.**

- **Identity:** no provider's built-in sign-in service is confirmed to cover *both* magic links *and* acting as an OpenID Connect provider for outside apps with a consent screen and self-service app registration. Amazon Cognito, for example, offers passkeys and email one-time codes in its Essentials tier, but no magic link is documented and outside app clients are created by an administrator with no consent screen (to verify against the managed login docs). The first implementation only needs Judokisa's own sign-in, and the later OIDC-provider need can be met by adding a component, so this does not rule out any provider — but it means **identity is decided in its own ADR (ADR-0004)**, and the cloud choice should not be made for its sign-in service alone.
- **Database:** relational databases that truly scale to zero wake up slowly. Aurora Serverless v2 can pause at 0 capacity but takes about 15 seconds to resume (30+ seconds after a day's pause), which a public site cannot show its first visitor. Azure SQL's free offer pauses after a fixed 15 minutes. So each option must be judged on a realistic database setup: either a small always-on relational database (a fixed monthly cost), a serverless NoSQL database (near zero cost, more design effort), or a serverless Postgres that wakes in well under a second. Decided in ADR-0003.

## Options considered

### A. AWS (region eu-north-1 Stockholm; backups in a second EU region)

| Need | Service |
|---|---|
| Compute and API | Lambda, API Gateway (HTTP API) |
| Database | DynamoDB (serverless, near-zero idle cost), or Aurora Serverless v2 PostgreSQL, or an external serverless Postgres in an AWS EU region (ADR-0003) |
| Sign-in | Cognito Essentials (passkeys, email one-time code, social sign-in; magic link via custom flow — to verify), or another service (ADR-0004) |
| Live updates | CloudFront-cached data polled every few seconds; or API Gateway WebSocket / AppSync Events |
| Jobs | EventBridge Scheduler, SQS |
| Email | SES (SPF, DKIM, DMARC, bounce notifications) |
| Files | S3 + Lambda for image processing, CloudFront |
| Security | WAF, CloudFront, Secrets Manager / SSM Parameter Store, KMS |
| Backups | DynamoDB point-in-time recovery or Aurora continuous backup; AWS Backup copies to a second EU region |
| IaC | AWS CDK, SST, or Terraform/OpenTofu |

- **Requirements:** everything is covered by native services; nothing needs a third party except possibly identity (ADR-0004).
- **Cost:** pay-per-use with free tiers for Lambda, API Gateway, DynamoDB, S3, SES. Known fixed-cost traps to design around: NAT Gateway (avoid by not putting Lambda in a VPC), WAF base charge per rule and web ACL, an always-on Aurora instance, KMS keys and Secrets Manager secrets per month, and CloudWatch log retention. Overall the cheapest of the big three at this scale *if* the traps are avoided.
- **Maintenance:** the most widely known cloud among developers, so the easiest for finding volunteers. Downside: many services and IAM complexity; mitigated by using few services, one IaC tool and no VPC.
- **Other:** matches the board deck. AWS European Sovereign Cloud exists as an option if the board later asks for EU-operated infrastructure (to verify scope and pricing).

### B. Google Cloud (region europe-north1 Hamina, Finland)

| Need | Service |
|---|---|
| Compute and API | Cloud Run (containers, scale to zero) or Cloud Functions |
| Database | Firestore (serverless NoSQL with built-in live listeners); Cloud SQL has no scale to zero |
| Sign-in | Identity Platform / Firebase Auth (email link sign-in and social sign-in; passkey support to verify) |
| Live updates | Firestore listeners — the strongest native fit for live results |
| Jobs | Cloud Scheduler, Cloud Tasks |
| Email | **No native transactional email** — needs a third-party EU email service |
| Files | Cloud Storage + Cloud Run for image processing |
| Security | Cloud Armor (WAF), Secret Manager |
| Backups | Firestore point-in-time recovery and scheduled backups |
| IaC | Terraform/OpenTofu |

- **Requirements:** covered, but email needs a third party, and passkeys are unconfirmed.
- **Cost:** low with Firestore and Cloud Run. A relational database (Cloud SQL) adds a fixed monthly cost.
- **Maintenance:** simpler service catalog than AWS; Cloud Run's containers are easy to run locally. Fewer volunteers know it.
- **Other:** a data centre in Finland. Firestore pushes the data model towards documents, which suits live results but not the relational core.

### C. Microsoft Azure (region Sweden Central)

| Need | Service |
|---|---|
| Compute and API | Azure Functions (Flex Consumption), Static Web Apps |
| Database | Azure SQL serverless (auto-pause; slow resume) or Cosmos DB serverless |
| Sign-in | Entra External ID (passkeys and email one-time code to verify) |
| Live updates | Web PubSub / SignalR — the free tier allows very few connections; paid tiers have a fixed monthly cost |
| Jobs | Functions timers, Queue Storage |
| Email | Azure Communication Services Email |
| Files | Blob Storage, Front Door |
| Security | Front Door WAF (fixed monthly cost), Key Vault |
| Backups | Built into Azure SQL / Cosmos DB |
| IaC | Bicep or Terraform/OpenTofu |

- **Requirements:** covered.
- **Cost:** the WAF (Front Door) and live-update services have noticeable fixed costs; otherwise usage-based.
- **Maintenance:** familiar to .NET developers; less common in the open-source web community.

### D. EU-native cloud (e.g. Scaleway, Paris/Amsterdam)

| Need | Service |
|---|---|
| Compute and API | Serverless Containers / Functions |
| Database | Serverless SQL Database (PostgreSQL, wakes within seconds, billed per second with a 5-minute minimum) |
| Sign-in | **No managed sign-in service** with passkeys — needs a third-party or self-hosted identity service |
| Live updates | Polling a cached endpoint; no managed WebSocket service |
| Jobs | Cron triggers, queues |
| Email | Transactional Email |
| Files | Object Storage |
| Security | Fewer managed options; no managed WAF comparable to the others |
| Backups | Database backups; cross-region copies to verify |
| IaC | Terraform/OpenTofu |

- **Requirements:** gaps in identity and WAF must be filled by other services or by our own code.
- **Cost:** low, and a serverless Postgres is a good fit for the relational core.
- **Maintenance:** more pieces to assemble and fewer volunteers who know the platform.
- **Other:** EU company, outside US jurisdiction — the strongest data sovereignty story for children's data.

(Platform services such as Cloudflare, Vercel or Supabase were not evaluated as the main cloud; they may still appear as components, e.g. in ADR-0003 or ADR-0004.)

## Comparison

| Criterion | A. AWS | B. Google Cloud | C. Azure | D. EU-native |
|---|---|---|---|---|
| **1. Requirements** — native coverage | All | All but email | All | Gaps: identity, WAF |
| Identity fit | Partial (no magic link documented; no consent screen) | Partial (passkeys to verify) | Partial (to verify) | None built in |
| Relational DB without idle cost or slow wake | Via DynamoDB or external serverless Postgres | Firestore only | No | Yes |
| Live updates | Good (polling via CDN or WebSocket) | Best (Firestore) | Fixed-cost service | Polling only |
| **2. Running cost** at Judokisa scale | Lowest, if fixed-cost traps avoided | Low | Medium (WAF, live updates) | Low |
| **3. Maintenance** — simplicity | Medium (many services, IAM) | Good | Medium | Medium–hard (assembly) |
| Volunteer familiarity | Highest | Medium | Medium–low | Low |
| Data sovereignty | US company, EU region, DPA | Same; Finnish data centre | Same | EU company |
| Fits board deck | Yes | Cost figures to recheck | To recheck | To recheck |

## Recommendation

**AWS, region eu-north-1 (Stockholm), with backups copied to a second EU region.**

1. It is the only option that covers every requirement with native services; identity is partial everywhere and is decided separately.
2. At Judokisa's traffic, a design that avoids the known fixed-cost traps runs mostly inside free tiers, with costs driven by usage.
3. It is the cloud volunteers are most likely to know, and it matches what the board is being shown on 15.12.

To keep maintenance easy, the architecture commits to a short list of AWS services (see `architecture.md`), no VPC, one IaC tool, and one deployable backend.

**Runner-up:** Google Cloud, if live updates turn out to dominate and Firestore's data model fits after ADR-0003. **Watch:** if the board or the DPIA requires EU-operated infrastructure for children's data, revisit with D or AWS European Sovereign Cloud.

## Consequences

- ADR-0003 (database) chooses between DynamoDB, Aurora Serverless v2 and an external serverless Postgres in an AWS EU region — with cold starts and fixed costs as explicit criteria.
- ADR-0004 (identity) chooses between Cognito (plus custom flows) and another EU-hosted identity service, keeping the later OIDC-provider requirement (§4.19) in view.
- Infrastructure guardrails go into `architecture.md`: no NAT Gateway, log retention limits, budget alerts, tagging.
- A monthly cost estimate per environment is produced once ADR-0003 and ADR-0004 are decided, and checked against the board deck's 600–1,900 €/year.

## To verify before accepting

- All chosen services are available in eu-north-1 (Cognito Essentials features, SES, AppSync Events if used).
- Cognito: magic link support or custom-flow effort; consent and app registration for outside apps (relevant to ADR-0004).
- Current prices for WAF, Cognito Essentials beyond the free 10,000 monthly active users, and Aurora Serverless v2 minimum capacity.
- Whether the federation or its DPO has a stated position on US-owned cloud providers for children's data (input for the DPIA).

## Sources (checked 11.12.2026)

- [Amazon Cognito pricing](https://aws.amazon.com/cognito/pricing/) — Essentials is the default tier; third-party summaries put passkeys and email one-time codes in Essentials, free up to 10,000 monthly active users ([Frontegg](https://frontegg.com/guides/aws-cognito-pricing), [DEV Community](https://dev.to/rafagross/amazon-cognito-pricing-tiers-mau-counting-and-the-defaults-that-inflate-the-bill-25hg))
- [Aurora Serverless v2: scaling to zero with automatic pause and resume](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html) — about 15 s resume, longer after a day's pause; open connections and RDS Proxy prevent pausing
- [Cognito managed login](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-managed-login.html) and [authorization endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html); consent-screen gap described by a vendor ([Descope](https://www.descope.com/blog/post/mcp-auth-amazon-cognito)) — to verify
- [Azure SQL Database free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-tier?view=azuresql) and [serverless auto-pause](https://learn.microsoft.com/en-us/azure/azure-sql/database/serverless-tier-auto-pause-resume?view=azuresql) — fixed 15-minute auto-pause on the free offer
- [Scaleway Serverless SQL Database](https://www.scaleway.com/en/serverless-sql-database/) and [pricing](https://www.scaleway.com/en/pricing/managed-databases/) — per-second billing with a 5-minute minimum; wakes within seconds
- Google Cloud Identity Platform passkey support and Entra External ID features were not confirmed in this check.
