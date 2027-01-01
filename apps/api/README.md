# @judokisa/api

The Judokisa API at `/api/v1` (ADR-0005), a plain Node HTTP server on [Hono](https://hono.dev/).

- `pnpm dev` (root) starts it with `.env.local` on port 3000, debugger on 9230.
- `pnpm --filter @judokisa/api test` runs its tests.

[PILOT-GUIDE.md](PILOT-GUIDE.md) is for the developer of an outside app that uses the API with a key.

## How a request is handled

`src/app.ts` is the only place routes are registered. For every request it resolves the
principal, refuses a caller with an app key if the operation isn't offered to outside apps
(`isOfferedToApps` in `src/route.ts`), reads the JSON body, loads the route's scope facts (not for
an anonymous caller of an action that needs sign-in), asks `@judokisa/authz` about the route's `x-permission`, and only then runs the handler (hard rule 1). Errors are Problem
Details built in `src/problem.ts`, which accepts only codes, IDs and literal values
(BR-API-002).

`Cache-Control` comes from the route's `cache` (conventions §10). On a public read (`public-slow`
or `public-live`) the handler and `scope` always see a visitor, whoever calls, and `Set-Cookie`
and `Vary` are removed, so one cached response serves everyone (BR-API-007). A public `cache` on
an action that visitors may not do stops start-up. Anything that depends on the caller is a
`private` operation.

## Open and closed mode

`JUDOKISA_API_ACCESS` is `open` or `closed` (BR-API-024, BR-API-025). In closed mode every request
without a valid app key gets the same 401, before the router looks at its address, method or body. The one request answered without a key is
`GET /api/v1/openapi.json`, the API's description (`needsNoKey` in `src/principal.ts`).
The API doesn't start with an unknown value, or without the setting in staging and production.
Local and preview are open by default.

To try closed mode locally, make a key and start the stack with the setting:

```bash
pnpm app-key make tester-1 <last day, at most 90 days from now>
JUDOKISA_API_ACCESS=closed pnpm dev
```

Send the key in the `Judokisa-App-Key` header. The local website doesn't work in closed mode, because
its visitors have no key.

An answer to a request with a key is `private` instead of `public` in both modes (BR-API-026).

## Mock sign-in

Until Cognito is built, `src/local-identity.ts` signs people in without a code and issues the tokens
(developer-experience.md §5.4). It is always on locally, where each start makes a new key. On staging
it needs two settings: `JUDOKISA_MOCK_SIGN_IN=on`, and `JUDOKISA_MOCK_SIGN_IN_KEY`, the name of the
parameter in AWS Parameter Store that has the key. The API doesn't start with either in production.

## Limits of an app key

`src/app-keys/limits.ts` counts every request with a valid key in `app_requests`: at most 600 in 5
minutes, of which 30 competitor searches (BR-API-022). Over a limit the answer is 429 with
`Retry-After`. An operation that could list every competitor sets `competitorSearch: true` in its
route.

## Adding an operation

See [Backend conventions](../../specs/backend-conventions.md) for where to put queries, business rules and tests.

1. Add the operation to `specs/api/openapi.yaml` with `operationId`, `x-permission`,
   `x-public-api` and, for GET, `x-cache` (conventions §14).
2. Write the route in a domain module, e.g. `src/routes/competitions.ts`:

   ```ts
   export const competitionRoutes = [
     defineRoute({
       operationId: "listCompetitions",
       method: "get",
       path: "/competitions", // OpenAPI path under /api/v1
       permission: "competition.view_public", // the x-permission; a typo fails the type check
       cache: "public-slow", // the x-cache; required on GET
       handler: async ({ query, services }) => ({ body: { items: [], nextCursor: null } }),
     }),
   ];
   ```

   For an operation about one resource, add `scope` to load its facts (competition, clubs,
   persons) before the check, and return `null` when it does not exist: the router answers that
   exactly like a record the caller is not covered for, so IDs cannot be probed.
3. List the module in `src/routes/index.ts`.
4. `pnpm test` runs the contract test (the route must match openapi.yaml) and the generated
   authorization tests for the new route.

An operation that takes files instead of JSON sets `upload: true`. The router then leaves the body
unread, and the handler reads it from the context's `upload` with a size limit, after the caller is
authorized (`uploadResults`).

Files are kept through `services.files` (`src/storage/`), never in a public place. Locally they are in
`local-files/` in the checkout, which git ignores. To start over, delete the folder.

## The API description

`GET /api/v1/openapi.json` is made from `specs/api/openapi.yaml` by `src/api-description.ts`: the
operations that have a route and are `public-read` or `app-key`, with the shared parts they use.
`src/contract-source.ts` reads the YAML at start-up, and `pnpm dev` restarts when it changes. The
Lambda package has the same content as JSON and no YAML parser, for a shorter cold start: in it,
`bundle/contract-source.ts` takes that module's place.

## On Lambda

`src/lambda.ts` starts the same app as `src/main.ts`, through Hono's Lambda adapter
([ADR-0007](../../specs/adr/0007-language-and-frontend.md)). `bundle/lambda-package.ts` builds its
files. `pnpm infra:package` starts them in AWS's container image against the local database.

## Adding a scheduled job

[ADR-0011](../../specs/adr/0011-scheduled-jobs.md) has the rules. The runner in `src/jobs/` applies
the shared ones, and `src/jobs/job.ts` describes everything a job gets.

1. Write the job in its own file, e.g. `src/jobs/close-items.ts`. Keep the business rule and its
   SQL in the feature's folder:

   ```ts
   export const closeItems: Job = {
     name: "close-items",
     run: async (run) => {
       await run.eachDue({
         name: "close_items.close", // the transaction, and `step` in the log
         find: findDueItems, // (db, now) => the IDs that are due
         lockDue: lockDueItems, // (tx, ids, now) => rows still due: same conditions, FOR UPDATE
         change: async (tx, rows, now) => {
           await closeItemRows(tx, rows, now); // after this they are no longer due
           await run.audit(tx, rows.map((row) => closedEntry(row, now)));
           for (const row of rows) await run.notifications.notify(tx, itemClosed(row));
         },
       });
     },
   };
   ```

2. Add it to the list in `src/jobs/index.ts`, in the order the nightly run needs.
3. Test it with `runJobs` and a test clock, as `test/integration/jobs.test.ts` does: running twice, a
   missed night, two runs at once and one bad record.

- **One ID per transaction.** The ID can be a person whose rows are several links: `lockDue` may
  return many rows for it, and `change` then sends one notice. For erasing in bulk, set `batchSize`.
- **A record that fails** is logged by ID and code and skipped, and the run fails at the end. Don't
  catch errors in the job.
- **Never import `src/jobs/` from the API.** A test fails if a route can reach a job (hard rule 1).
- **Logs** have the run ID as `requestId`.

## Checking HTTP code for SQL

Run `node tools/sql-http/check.mjs` from the repository root for an advisory
check of route modules and feature files ending in `-http.ts`. Run
`node --test tools/sql-http/check.test.mjs` for its focused tests. Findings
include the file and line and produce a nonzero exit status.

The legacy file allows a fixed count of existing query calls per file and
fingerprint. Moving or editing a call can require moving it to a repository
or updating its allowance after review. Remove allowances when calls are
removed. Unused allowances are reported as stale and produce a nonzero exit status. The check recognizes `.db.query` and `db.query` calls and query
calls with SQL literals beginning with common statements. It does not resolve
aliases, inspect dynamically assembled SQL or follow calls into other files.
