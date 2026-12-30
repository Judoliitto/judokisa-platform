# ADR-0003: Database

| | |
|---|---|
| **Status** | Accepted (11.12.2026): Aurora DSQL, subject to the spike below; fallback Aurora Serverless v2 with the Data API |
| **Date** | 11.12.2026 |
| **Decider** | Markus Paasovaara |
| **Depends on** | ADR-0002 (AWS eu-north-1, accepted) |

## Context

Judokisa's core data is relational: persons, accounts, delegations, clubs and memberships, competitions with categories, registrations, referee invitations, info pages, match history. Most screens and nearly every authorization check join several of these ("can this account act for this person, who is a member of this club, registering for this category?"). Some features need aggregates and search: competitor records and head-to-head (§4.17), referee suggestions and statistics (§4.2), duplicate detection (§4.16), Analyze (§4.3), competitor search.

Volume is tiny (§9: thousands of persons, tens of thousands of registrations and matches over years). Traffic is low most of the time and peaks on competition days and registration deadlines.

## Decision drivers

1. **Supports the requirements:** transactions for capacity and waiting lists (§4.3); joins and aggregates; point-in-time recovery with RPO 1 h, encrypted backups in a second region, 30-day retention (§7); EU region.
2. **Low running cost:** no meaningful charge when idle, and **no slow wake-up** — the first visitor after a quiet night must not wait seconds.
3. **Easy to maintain:** no servers, versions or connection pools to manage; reachable from Lambda **without a VPC** (ADR-0002 avoids NAT Gateway cost); familiar to volunteers; runnable locally for development and tests.

## Options considered

### A. DynamoDB (on-demand)

- **Requirements:** transactions, point-in-time recovery and cross-region backup copies are all available. But every access pattern must be designed up front (single-table design); joins, aggregates, ad-hoc admin queries and search need extra tables, streams or a separate search service.
- **Cost:** effectively zero at this volume; no cold start.
- **Maintenance:** no servers. But the data model is the hardest part for new volunteers, and every new screen may need a new index or a data migration.

### B. Aurora Serverless v2, PostgreSQL

- **Requirements:** full PostgreSQL. The RDS Data API lets Lambda query over HTTPS without a VPC. Continuous backups and cross-region copies are standard.
- **Cost:** to avoid the ~15-second wake-up, production must stay at the 0.5 capacity unit minimum — about **$44/month** in us-east-1 (Stockholm price to verify), roughly **€500/year for production alone**, before storage. Staging and previews could pause at 0.
- **Maintenance:** familiar PostgreSQL; engine version upgrades and capacity limits to look after. Monitoring features such as Performance Insights can stop it scaling down.

### C. Aurora DSQL (serverless, PostgreSQL-compatible)

- **Requirements:** SQL with joins and transactions; no instance to start or stop, so no cold start was expected (measured under the spike below); available in Stockholm (since May 2026); IAM-token connections without a VPC; managed backups (cross-region copy to verify). It supports a **subset** of PostgreSQL. As of this check:
  - not supported: triggers, extensions (e.g. no `pg_trgm` for fuzzy name matching), `SERIAL` sequences (use UUIDs or identity columns), nested transactions
  - limits: at most 3,000 rows changed per transaction, whatever the number of indexes, and at most 10 MiB of changed data ([quotas](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/CHAP_quotas.html), read 25.12.2026); one DDL statement per transaction, not mixed with data changes; connections time out after 1 hour
  - concurrency is optimistic: conflicting transactions fail at commit and must be retried
  - **foreign key support is contradictory** across sources — must be verified
- **Cost:** pay per use with an ongoing free tier of 100,000 processing units and 1 GB of storage per month; at Judokisa's volume most months should be near zero (Stockholm prices to verify).
- **Maintenance:** no versions, capacity or connection pools to manage. But it cannot run locally: development uses ordinary PostgreSQL, and a small set of CI tests must run against a real DSQL cluster to catch dialect differences. Few volunteers will know its limits yet.

### D. External serverless PostgreSQL (e.g. Neon, AWS Frankfurt)

- **Requirements:** full PostgreSQL; scales to zero with sub-second to a few-second wake-up (median ~0.5 s reported); database branches per pull request suit preview environments.
- **Cost:** low, usage-based.
- **Maintenance and risk:** another vendor account, contract and data processing agreement; US-owned (Databricks since 2025) with some uncertainty about the product's future; data in Frankfurt rather than Stockholm (still EU). Cold starts are short but not zero.

## Comparison

| Criterion | A. DynamoDB | B. Aurora Serverless v2 | C. Aurora DSQL | D. Neon |
|---|---|---|---|---|
| Relational fit (joins, aggregates) | Poor | Full | Good (subset) | Full |
| Transactions for capacity / waiting list | Yes | Yes | Yes, with retry on conflict | Yes |
| No slow wake-up | Yes | Only if always on | Yes | Mostly (~0.5 s) |
| Idle cost (production) | ~0 | ~€500/year | ~0 | Low |
| No VPC needed | Yes | Yes (Data API) | Yes | Yes |
| Runs locally | Yes (local emulator) | Yes (PostgreSQL) | No (PostgreSQL as stand-in) | Yes (PostgreSQL) |
| Stays inside AWS | Yes | Yes | Yes | No |
| Volunteer familiarity | Medium | High | Low–medium | High |
| Exit path | Hard (data model rewrite) | Any PostgreSQL | Any PostgreSQL (we only use a subset) | Any PostgreSQL |

## Recommendation

**C. Aurora DSQL — subject to a short spike (1–2 days) that confirms the points marked below. Fallback: B. Aurora Serverless v2 with the Data API.**

1. It is the only option that is relational, has no cold start **and** costs close to nothing when idle, while staying inside AWS under the existing agreement.
2. Its limits fit Judokisa: no triggers is fine (business logic lives in the backend anyway); UUID keys suit an API; optimistic conflicts are a correct way to protect capacity and waiting lists, provided we retry; fuzzy matching for duplicates and search is cheap to do in application code at this volume.
3. Because we write only standard SQL that DSQL accepts, moving to ordinary PostgreSQL (option B or D) later is a configuration change, not a rewrite. That keeps the decision reversible.

If the spike shows a blocker — most likely foreign keys, or conflict rates on registration bursts — switch to B, accepting roughly €500/year for an always-on production database (inside the board deck's cost range).

### Spike: what to verify

1. Foreign keys, identity columns, `ON CONFLICT`, JSON columns, and indexes we need (per the domain model).
2. Registration burst: 200 simultaneous registrations into a nearly full category — correct capacity and waiting list, conflict retry rate.
   - **Pass mark** (Markus, 29.12.2026): 40 registrations for one competition at the same moment, all accepted within the API's 10-second limit. A realistic peak is about 10–20, as one request holds up to 100 entries and different competitions don't conflict. 200 stays as a stress test: places and waiting list must be right, but some requests may be asked to try again.
   - **Measured** from inside AWS: 40 passed, the slowest in about 4 seconds, with about 210 retries. Of 200 (10 connections), 23–86 were refused at the 10-second limit. With a 60-second limit all succeeded, the slowest in 15–19 seconds, and places and waiting list were right. Each registration writes the competition's row, so about 12 a second get through for one competition.
3. Cross-region backup copy and point-in-time restore meeting RPO 1 h / RTO 4 h.
   - **Tried** (30.12.2026): point-in-time recovery restored deleted rows into a second cluster in 44 seconds, with a trial database of sample data. It is off by default, must be on before the accident, and goes back at most 35 days. The restored cluster has a new address. The Pulumi provider in use (7.58) has no setting for it.
   - From the AWS documentation, not tried: AWS Backup makes full copies, also to another region. A backup fails while the cluster is *Idle* or *Inactive*.
4. Stockholm prices for processing units and storage; estimated monthly cost for production, staging and previews.
   - **Prices** in Stockholm (AWS price list, 12/2026): $9.50 for a million DPUs, $0.36 per GB and month of storage, $0.11 per GB and month for point-in-time recovery. The first 100,000 DPUs and 1 GB each month are free.
   - **Measured** DPUs each: a public page 0.01–0.16, the public competitor list 1.9, the registration options 1.7, a registration 1.7, a managed competition 1.0, a small edit 11, the staff list of entries 55.
   - **Estimate** for a busy month in production: about 200,000 DPUs, so about $1, or $18 with ten times the traffic. It assumes 100,000 public pages, 20,000 competitor lists, 10,000 signed-in pages, 2,000 staff lists, 5,000 other staff pages, 1,000 registrations and 1,000 edits. Nearly all of it is reading. The cost grows with the data where a query reads a whole table, as the tables have no indexes besides their keys.
5. A migration tool that respects one DDL statement per transaction.
6. Developer loop: local PostgreSQL plus a CI job against a DSQL cluster.
7. Wake-up after a quiet period. AWS documents that a cluster without traffic becomes *Idle* and later *Inactive*, and that the next connection is slower.
   - **Measured** (30.12.2026, from a computer in Finland): after 10 minutes, 1 hour and 8 hours without connections the status was still `ACTIVE`, and the first connection worked at once. Connecting and two queries took 0.37–0.56 s, against about 0.15 s right after another connection. Longer quiet periods were not tried.

8. Page times, added during the spike. **Measured** from inside AWS with sample data: public pages 3–8 ms, signed-in pages 14–42 ms, a registration 66 ms, a small edit 63 ms. Queries that look something up again for each row are far slower than on PostgreSQL: the staff list of entries took 0.5–0.6 s, because it read the waiting list once for each entry. That query was changed. The public competitor list went from 0.7 s to 0.06 s without a change, probably when DSQL updated its statistics.

With point 1, confirm the limit of 3,000 changed rows per transaction on the largest writes, such as a batch of 100 entries with every extra field.

## Consequences

- **SQL subset rule:** schema and queries use only features that both DSQL and ordinary PostgreSQL support — no triggers, extensions, stored procedures or sequences. Written into `domain-model.md` and AGENTS.md.
- **IDs are UUIDs** (time-ordered, e.g. UUIDv7). The stable account identifier (§4.19) is one of these.
- **Retry wrapper** around every write transaction; writes are idempotent (architecture.md cross-cutting rule 5).
- **Large jobs are batched** under the 3,000-row limit — relevant to match history regeneration and the later migration.
- **Search and duplicate detection** run in application code or a small precomputed table, not database extensions.
- **Audit log** is an append-only table in the same database.

## Sources (checked 11.12.2026)

- [Aurora DSQL pricing](https://aws.amazon.com/rds/aurora/dsql/pricing/) — ongoing free tier of 100,000 DPUs and 1 GB per month
- [Aurora DSQL region availability](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/region-availability.html); [Stockholm added May 2026](https://aws.amazon.com/about-aws/whats-new/2026/05/amazon-aurora-dsql-five-additional-aws-regions/)
- [Unsupported PostgreSQL features in Aurora DSQL](https://docs.aws.amazon.com/ja_jp/aurora-dsql/latest/userguide/working-with-postgresql-compatibility-unsupported-features.html), [SQL feature compatibility](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/working-with-postgresql-compatibility.html), [migration guide](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/working-with-postgresql-compatibility-migration-guide.html) (states foreign keys are supported), [DSQL SQL dialect](https://aws.amazon.com/blogs/database/dsql-sql-dialect-how-amazon-aurora-dsql-differs-from-single-instance-postgresql/); third-party guides disagree on foreign keys
- [Aurora pricing](https://aws.amazon.com/rds/aurora/pricing/); 0.5 ACU ≈ $43.80/month in us-east-1 per [Usage.ai](https://www.usage.ai/blogs/aws/rds/aurora-serverless-v2/)
- [Aurora Serverless v2 auto-pause](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html) — ~15 s resume
- Neon: [Prisma comparison](https://www.prisma.io/blog/serverless-postgres), [cloudmagazin on Neon after Databricks](https://www.cloudmagazin.com/en/2026/04/25/neon-serverless-postgres-dach-2026-architecture-patterns-pitfalls-databricks-acquisition/), [hoststack EU Postgres guide](https://hoststack.dev/blog/managed-postgresql-europe-buyers-guide)
