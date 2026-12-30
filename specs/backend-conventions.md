# Backend conventions

| | |
|---|---|
| **Status** | Draft |
| **Requirements** | [§4.19 Open API](requirements/4.19-open-api.md), [§7 Maintainability](requirements/7-non-functional.md#maintainability) |
| **Rationale** | [ADR-0010](adr/0010-backend-architecture.md) (Proposed) |
| **Last updated** | 23.12.2026 |

Use the sections relevant to the operation you are changing. The [API conventions](api/conventions.md) describe what clients see. This guide describes how to implement that contract inside the API. Apply it incrementally within the issue's scope.

## 1. Module boundaries

Keep one deployable backend. Group code by feature under `apps/api/src`. A feature owns writes to its tables. When a use case spans features, call their exported operations with the same transaction. Move shared utilities such as search folding into a neutral module when a second feature needs them.

| Responsibility | Where it belongs |
|---|---|
| HTTP parsing, validation, status codes and response shape | Route |
| Coordinating several steps or owning a write transaction | Application service for the use case |
| Decisions from facts, such as whether registration is open | Pure function in the feature |
| SQL, database row types and mapping to feature types | Feature query function or repository |

A simple authorized GET can call a query function directly. Add a service when it has work to coordinate. These are responsibilities, so a small feature can keep several functions in one file.

## 2. Dependency injection

Wire real dependencies in [main.ts](../apps/api/src/main.ts). Pass each use case only the functions, clock and transaction runner it uses. Keep environment reads, connection pools and provider setup at startup. Plain functions and TypeScript types suffice.

### Identity

[ADR-0004](adr/0004-identity-service.md) assigns authentication to Cognito and authorization to Judokisa. Use Judokisa account IDs throughout the application. Never use a Cognito user ID or email address as an account ID. Link sign-in methods only when their verified email addresses match.

Keep token verification behind a provider interface. Share session expiry and revocation logic across providers. Load account and relationship facts separately from the authorization decision.

## 3. HTTP and authorization

Register operations through [the route table](../apps/api/src/routes/index.ts). Declare the OpenAPI permission and cache policy. Keep scope loading read-only and limited to the facts needed by the [shared authorization layer](authorization.md#11-implementation-rules). The router authorizes before calling the handler.

Validate transport inputs at the boundary. Pass typed values to the feature. Keep HTTP objects and SQL out of business rules, and SQL out of handlers. Apply the same visibility rules to lists and single reads.

## 4. Business rules

Pass facts and the relevant instant explicitly. Read time from the injected clock. Use Europe/Helsinki for local dates. Share one rule between all callers, as the calendar and overview share [registrationState](../apps/api/src/competitions/calendar.ts). Recheck mutable business conditions inside each write attempt.

## 5. SQL

Use named functions for meaningful queries. Bind values as parameters and select dynamic column names or sort directions from fixed choices. Select explicit columns. Let SQL filter, join, aggregate and paginate. Avoid a query per item, and a subquery that reads a table again for each row: on Aurora DSQL both are slow.

Apply [ADR-0003](adr/0003-database.md) to queries, writes and migrations.

- Use the shared PostgreSQL and Aurora DSQL subset. No stored procedures, triggers, extensions or sequences.
- Use time-ordered UUIDs for record IDs.
- Make writes idempotent and run them through the [transaction retry wrapper](#6-transactions-and-idempotency).
- Outside a transaction, only read, and use `services.db`: it [tries a read again](../packages/db/src/reads.ts) that Aurora DSQL refuses with a conflict.
- Keep each transaction within 3,000 changed rows (indexes don't count). Bound the input so that one user action fits one transaction; batch larger jobs.
- Use one DDL statement per migration step, separate from data changes.

`pnpm sql-lint` refuses [what Aurora DSQL refuses](../packages/db/src/sql-lint.ts) in migrations and in the SQL written in application code. It can't see SQL built from variables or what a transaction does as a whole, and PostgreSQL accepts most of what DSQL refuses. Exercise runtime SQL against PostgreSQL. The same integration tests can run on Aurora DSQL ([developer-experience.md §6.1](developer-experience.md#61-tests-on-aurora-dsql)).

## 6. Transactions and idempotency

The application service calls [TransactionRunner.write](../packages/db/src/transaction.ts) once for an atomic change. Pass its `Tx` to every participating read and write. Never open nested transactions or use a pool connection inside the callback.

A retry reruns the whole callback. Re-read state on each attempt. For a capacity limit, make competing writers update the same capacity record so a conflict forces a fresh decision. Counting entries then inserting independent rows can let both callers take the last place.

Of the overlapping writers to one row, one commits at a time and the others run again. The runner therefore retries for a limited time (10 s), not a number of attempts, and waits without a connection. The last of n simultaneous writers waits for about n transactions, so keep a transaction that updates a shared row short. At the limit the request answers 503 and nothing is saved.

A repeated HTTP request is a separate concern. Follow [API conventions §7](api/conventions.md#7-concurrency-and-idempotency). Persist the idempotency result atomically with the change where required. When the request holds personal data, store a hash of it and a result of IDs, statuses and codes only, as `createEntries` does.

## 7. External effects

Keep email, HTTP calls and other irreversible effects outside the retry callback. For reliable delivery, write an outbox record in the same transaction and let a separate step deliver it after commit ([ADR-0012](adr/0012-email-outbox-and-secret-links.md) for messages). Make delivery safe to repeat. Write required audit records in the transaction.

Send notifications only through `notifications.notify(tx, event)` ([notifications.md](features/notifications.md)).

Write scheduled jobs by the rules in [ADR-0011](adr/0011-scheduled-jobs.md#rules-for-every-job): find what is due from the data, check it again inside each transaction, and make a second run harmless. [Adding a scheduled job](../apps/api/README.md#adding-a-scheduled-job) shows the shared helpers.

## 8. Errors and logging

Return domain outcomes from the feature. Map them to [Problem Details](../apps/api/src/problem.ts) at the HTTP boundary. Use the shared logger with identifiers and codes only. Keep personal data, tokens, SQL parameters and raw provider errors out of logs and responses.

## 9. Testing

| Question | Test |
|---|---|
| Does the rule handle boundary dates and states? | Pure function with fixed facts and time |
| Does the use case coordinate the right changes? | Inject small fakes and assert outcomes |
| Does SQL return the right rows and types? | Real PostgreSQL with [sample data](sample-data.md) |
| Does the operation enforce the contract? | Router, OpenAPI and generated authorization tests plus real handler integration tests |
| Can a retry or race duplicate a change? | Forced rollback, repeated request and separate concurrent database connections |
| Can a user complete the flow? | E2E test through the real API |

Name acceptance tests after their ACs. Prefer observable results over SQL text or mock call order. See [developer experience §6](developer-experience.md#6-tests-where-each-runs) for test environments.

## 10. Example boundaries

### Reference read — public competition calendar

Follow `listCompetitions` through the [route](../apps/api/src/routes/competitions.ts). One query supplies the page, so the handler can call it directly. It reads the injected clock once for cursor expiry, the Finnish calendar date and registration decisions.

- [HTTP parsing](../apps/api/src/competitions/calendar-http.ts) validates filters and translates opaque cursors to and from typed keys.
- [The calendar query](../apps/api/src/competitions/calendar-repository.ts) takes the database explicitly, applies the shared public visibility predicate and maps rows to feature types.
- [Pure calendar rules](../apps/api/src/competitions/calendar.ts) use the extra record to detect another page and return the last visible key. Only public card fields leave the feature.

Compare the [unit tests](../apps/api/test/competitions-calendar.test.ts) for page boundaries with the [PostgreSQL tests](../apps/api/test/integration/competitions.test.ts) for visibility, filters and response shape.

### Reference write — competition creation

Follow the creation operations in the [route table](../apps/api/src/routes/competitions.ts). The [HTTP handler](../apps/api/src/competitions/creation-http.ts) validates the request and delegates to [createDraft](../apps/api/src/competitions/creation.ts).

The service owns one transaction per attempt. It reads the saved idempotency result, creates the draft and its default categories and pages where applicable, appends the audit event, loads the management response and saves that response before commit. The [creation repository](../apps/api/src/competitions/creation-repository.ts) receives the same transaction for every operation. The [audit writer](../apps/api/src/audit.ts) participates in that transaction as well. A failed audit or result write rolls back the draft and its defaults.

Keys are scoped to the actor and operation. Within the 24-hour window, the same request replays the saved response and a different request returns a key-reuse outcome. Concurrent attempts rely on the unique key and transaction retry to resolve the winner. Replays do not append another audit event.

The [PostgreSQL creation tests](../apps/api/test/integration/competition-creation.test.ts) cover AC-CMP-005, AC-CMP-006 and AC-PRV-006, including defaults, rollback and repeated requests.
