# ADR-0010: Backend application architecture

| | |
|---|---|
| **Status** | Proposed |
| **Date** | 21.12.2026 |
| **Decider** | Markus Paasovaara |

## Context

The public calendar already separates some pure rules from HTTP. Its routes still own SQL and row mapping. Registration will need several writes to succeed together, even when the database retries a transaction. The next contributor needs to know where those decisions belong.

## Decision drivers

Keep one authorization path for all clients, make business rules easy to test in isolation and keep transaction boundaries visible. Keep simple reads cheap to implement for volunteers.

## Options considered and comparison

| Approach | Benefit | Cost |
|---|---|---|
| Keep SQL and orchestration in handlers | Few files for a simple read | Tests for multi-step decisions need HTTP and database setup |
| Feature modules with explicit dependencies and SQL functions | Rules run in isolation and the caller can see which writes share a transaction | Requires mapping rows to feature types |
| Framework-managed services, dependency injection container and ORM | Standard wiring and CRUD operations | More conventions to learn and generated SQL to verify against the shared dialect |

## Recommendation

Keep the modular monolith. Group code by feature. Wire dependencies explicitly at startup. Keep rules pure and put SQL in feature-owned query functions or repositories. Let the application service for a use case own its write transaction. Simple reads may call a query function directly from an authorized route.

## Consequences

Use the [backend conventions](../backend-conventions.md) for new work. Existing routes can move incrementally when the relevant use case changes. Tests need both fast rule checks and real database coverage for queries and concurrency.

## Things to verify

Use the first multi-table registration write to test a forced retry, duplicate submission and two callers competing for the last place. Include representative runtime queries in the planned DSQL spike.

## Sources

- [Architecture §3](../architecture.md#3-logical-architecture) and [ADR-0003](0003-database.md)
- [Open API requirements §4.19](../requirements/4.19-open-api.md) and [Maintainability §7](../requirements/7-non-functional.md#maintainability)
