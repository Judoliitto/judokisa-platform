# @judokisa/api

The Judokisa API at `/api/v1` (ADR-0005), a plain Node HTTP server on [Hono](https://hono.dev/).

- `pnpm dev` (root) starts it with `.env.local` on port 3000, debugger on 9230.
- `pnpm --filter @judokisa/api test` runs its tests.

## How a request is handled

`src/app.ts` is the only place routes are registered. For every request it resolves the
principal, reads the JSON body, loads the route's scope facts (not for an anonymous caller of
an action that needs sign-in), asks `@judokisa/authz` about
the route's `x-permission`, and only then runs the handler (hard rule 1). Errors are Problem
Details built in `src/problem.ts`, which accepts only codes, IDs and literal values
(BR-API-002).

`Cache-Control` comes from the route's `cache` (conventions §10). On a public read (`public-slow`
or `public-live`) the handler and `scope` always see a visitor, whoever calls, and `Set-Cookie`
and `Vary` are removed, so one cached response serves everyone (BR-API-007). A public `cache` on
an action that visitors may not do stops start-up. Anything that depends on the caller is a
`private` operation.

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
