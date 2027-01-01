// The API router: one place where every operation is authorized (AGENTS.md hard rule 1,
// specs/authorization.md §11). For each request, in this order:
//   0. in closed mode, refuse with the same 401 every request without a valid app key, whatever its
//      address, method or body (BR-API-024), except reading the API description (`needsNoKey`).
//      This is before the route is known;
//   1. resolve the principal from the credential, and refuse with 403 `operation_not_offered` a
//      caller with an app key when the operation isn't offered to outside apps (BR-API-017);
//      Before that refusal, count the request for the key, and answer 429 over its limit (BR-API-022);
//   2. read the JSON body, if any (conventions §13); an `upload` route's handler reads its own;
//   3. refuse with 409 `date_of_birth_required` a signed-in caller whose Person has no date of
//      birth, except on the routes marked `beforeDateOfBirth` (BR-ID-023, AC-ID-011);
//   4. load the resource's scope facts (the route's `scope`), unless the caller is anonymous and
//      the action needs sign-in: no record can change that answer, so none is looked up;
//   5. authorize the route's `x-permission` action through @judokisa/authz; a list route
//      (`list`) instead learns which records the caller covers, and filters its query by them;
//   6. only then run the handler.
// A record that does not exist is answered exactly like one the caller is not covered for, so
// IDs cannot be probed (BR-AUTH-015, authorization.md §10).
// A public read (a GET whose `x-cache` is public) is cached and shared, so its scope loader and
// handler see a visitor whoever calls: the response cannot vary by caller (BR-API-007).
// The answer to a caller with an app key is `private`: the key is checked every time (BR-API-026).
// Routes are registered only here, from the route table; there is no other way to add one.
import {
  authorize,
  authorizeList,
  authorizeOperation,
  isPublicAction,
  type Decision,
  type ListDecision,
  type Principal,
  type ResourceFacts,
} from "@judokisa/authz";
import { ReadConflictError, retryingReads, TransactionConflictError } from "@judokisa/db";
import { code, createLogger, errorFields, logId, type Logger } from "@judokisa/log";
import { getCookie } from "hono/cookie";
import { Hono, type Context, type Next } from "hono";
import { requestCounter, type RequestCounter } from "./app-keys/limits.ts";
import type { ApiAccess } from "./config.ts";
import { credentialResolver, needsNoKey, type PrincipalResolver } from "./principal.ts";
import { ApiProblem, problem, problemBody } from "./problem.ts";
import {
  isOfferedToApps,
  isOpenToOtherSites,
  isPublicRead,
  type ApiResult,
  type CacheClass,
  type RequestContext,
  type Route,
  type Services,
  type UploadBody,
} from "./route.ts";

export const API_BASE = "/api/v1";

/** Request bodies over this are refused with 413 (conventions §13). */
export const MAX_BODY_BYTES = 1024 * 1024;

const CACHE_CONTROL: Record<CacheClass, string> = {
  "public-slow": "public, max-age=60, stale-while-revalidate=300",
  "public-live": "public, max-age=5",
  private: "private, no-store",
};

/** What a public read's scope loader and handler are told about the caller, whoever it is. */
const EVERY_CALLER: Principal = { kind: "visitor" };

/** Headers that would make a shared, cached response belong to one caller. */
const CALLER_HEADERS = ["set-cookie", "vary"] as const;

export interface AppOptions {
  readonly routes: readonly Route[];
  readonly services: Services;
  /** `closed`: only callers with a valid app key are answered (BR-API-024). Default `open`. */
  readonly access?: ApiAccess;
  /** How credentials become principals. Tests pass their own; the server uses the default. */
  readonly resolvePrincipal?: PrincipalResolver;
  /** Counts the requests of each app key. Tests without a database pass their own. */
  readonly countAppRequest?: RequestCounter;
  /** Where log lines go. Default: standard output. */
  readonly logSink?: (line: string) => void;
  /** Called with every authorization decision, before the handler would run. For metrics and tests. */
  readonly onDecision?: (route: Route, principal: Principal, decision: Decision) => void;
}

/** `/competitions/{competitionId}` → `/competitions/:competitionId`. */
export function honoPath(path: string): string {
  return API_BASE + path.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, ":$1");
}

export function createApp(options: AppOptions): Hono {
  const { routes, logSink, onDecision, access = "open" } = options;
  checkRequiredDependencies(options.services);
  // The one place where every read of a request gets its retry on conflicts.
  const services: Services = { ...options.services, db: retryingReads(options.services.db) };
  const resolve = options.resolvePrincipal ?? credentialResolver(services, access);
  const countAppRequest = options.countAppRequest ?? requestCounter(services);
  const app = new Hono();
  const loggers = new WeakMap<Request, Logger>();
  const matchedRoutes = new WeakMap<Request, Route>();
  const loggerFor = (c: Context): Logger => {
    let log = loggers.get(c.req.raw);
    if (!log) {
      log = createLogger({ requestId: c.req.header("x-request-id"), sink: logSink });
      loggers.set(c.req.raw, log);
    }
    return log;
  };

  checkRouteTable(routes);

  /** Resolved once for each request. From then on its log lines name the caller. */
  const principals = new WeakMap<Request, Principal>();
  const principalOf = async (c: Context): Promise<Principal> => {
    const known = principals.get(c.req.raw);
    if (known) return known;
    const principal = await resolve(c.req.raw);
    principals.set(c.req.raw, principal);
    loggers.set(c.req.raw, callerLogger(loggerFor(c), principal));
    return principal;
  };

  /** Called once for each request with a valid key, whatever its answer, before any other work. */
  const enforceLimits = async (c: Context, principal: Principal, isCompetitorSearch: boolean) => {
    if (principal.kind !== "public_read_app") return;
    const { credentialId } = principal;
    let decision;
    try {
      decision = await countAppRequest({ credentialId, isCompetitorSearch });
    } catch (error) {
      // Without a count there would be no limit, so the request is refused (BR-API-022).
      loggerFor(c).error("app_key.count_failed", errorFields(error));
      throw problem(503, "service_unavailable", { headers: { "retry-after": "5" } });
    }
    if (decision.allowed) return;
    loggerFor(c).info("app_key.rate_limited", { competitorSearch: isCompetitorSearch });
    throw problem(429, "rate_limited", {
      headers: { "retry-after": String(decision.retryAfter) },
    });
  };

  if (access === "closed") {
    // On every address, also those that aren't there. The health check, which isn't built yet, will
    // be the one exception: exempt that exact address and method, never a prefix.
    app.use("*", async (c: Context, next: Next) => {
      const principal = await principalOf(c);
      if (principal.kind !== "public_read_app" && !needsNoKey(c.req.raw)) {
        throw problem(401, "unauthenticated");
      }
      await next();
    });
  }

  for (const route of routes) {
    app.on(route.method.toUpperCase(), honoPath(route.path), async (c) => {
      matchedRoutes.set(c.req.raw, route);
      const principal = await principalOf(c);
      const log = loggerFor(c);
      const usesCookie = route.operationId === "refreshSession" || route.operationId === "signOut";
      const sessionCookie = usesCookie ? getCookie(c, "__Secure-judokisa") : undefined;
      if (sessionCookie && principal.kind !== "visitor") throw problem(400, "multiple_credentials");
      const refuse = (decision: Extract<Decision, { allowed: false }>, answer: ApiProblem) => {
        log.info("authz.denied", {
          action: code(route.permission),
          principalKind: code(principal.kind),
          reason: code(decision.reason),
        });
        return answer;
      };
      const offeredToApps = isOfferedToApps(route);
      await enforceLimits(c, principal, offeredToApps && route.competitorSearch === true);
      const offered = authorizeOperation(principal, { offeredToApps });
      if (!offered.allowed) {
        onDecision?.(route, principal, offered);
        throw refuse(offered, problem(403, "operation_not_offered"));
      }
      const body = route.upload ? undefined : await readJsonBody(c.req.raw);
      const context: RequestContext = {
        ...(sessionCookie ? { sessionCookie } : {}),
        principal: isPublicRead(route) ? EVERY_CALLER : principal,
        access,
        params: c.req.param(),
        // CloudFront marks a compressed answer's ETag as weak (conventions §7).
        ifMatch: c.req.header("if-match")?.replace(/^W\//, ""),
        idempotencyKey: c.req.header("idempotency-key"),
        query: new URL(c.req.url).searchParams,
        body,
        ...(route.upload ? { upload: uploadBody(c.req.raw) } : {}),
        log,
        services,
      };

      // An unknown age is a missing date of birth: asked before anything else (BR-ID-023). The
      // same answer on every route, before any record is looked up, so it reveals nothing.
      if (principal.kind === "account" && principal.age === null && !route.beforeDateOfBirth) {
        throw problem(409, "date_of_birth_required");
      }
      const signInNeeded = isAnonymous(principal) && !isPublicAction(route.permission);
      const facts = route.scope && !signInNeeded ? await route.scope(context) : {};

      const listed = route.list
        ? authorizeList(principal, route.permission, route.list === true ? undefined : route.list)
        : undefined;
      // A missing record (null) has no facts, so no scoped grant covers it.
      const decision = listed
        ? listDecision(listed)
        : authorize(principal, route.permission, facts ?? {});
      onDecision?.(route, principal, decision);
      if (!decision.allowed) throw refuse(decision, deniedProblem(route, principal, facts));
      // Only a caller allowed without any facts (scope `all`) learns that the record is missing.
      if (facts === null) throw problem(404, "not_found");

      const result = await route.handler(
        listed?.allowed ? { ...context, listFilter: listed.filter } : context,
      );
      return respond(route, result, log, principal);
    });
  }

  app.notFound(async (c) => {
    // A key that doesn't work gets 401 on any address (BR-API-016).
    if (c.req.header("judokisa-app-key") !== undefined) {
      await enforceLimits(c, await principalOf(c), false);
    }
    throw problem(404, "not_found");
  });

  app.onError((error, c) => {
    const log = loggerFor(c);
    const answer = errorProblem(error, log);
    const headers = new Headers(answer.options.headers);
    const route = matchedRoutes.get(c.req.raw);
    if (route && isOpenToOtherSites(route)) headers.set("access-control-allow-origin", "*");
    headers.set("content-type", "application/problem+json");
    headers.set("cache-control", CACHE_CONTROL.private);
    headers.set("x-request-id", log.requestId);
    log.info("api.response", { status: answer.status });
    return new Response(JSON.stringify(problemBody(answer, log.requestId)), {
      status: answer.status,
      headers,
    });
  });

  return app;
}

/**
 * Every later line of the request names a signed-in account (BR-DEV-006) or an app's key (BR-API-020)
 * by its ID only.
 */
function callerLogger(log: Logger, principal: Principal): Logger {
  if (principal.kind === "account") return log.child({ accountId: logId(principal.accountId) });
  if (principal.kind === "public_read_app") {
    return log.child({ appCredentialId: logId(principal.credentialId) });
  }
  return log;
}

/** Fail at startup if a runtime caller supplies incomplete wiring. */
function checkRequiredDependencies(services: Partial<Services>): void {
  if (typeof services.transactions?.write !== "function") {
    throw new Error("Missing API dependency: transactions.write");
  }
  if (typeof services.notifications?.notify !== "function") {
    throw new Error("Missing API dependency: notifications.notify");
  }
}

function errorProblem(error: Error, log: Logger): ApiProblem {
  if (error instanceof ApiProblem) return error;
  if (error instanceof TransactionConflictError || error instanceof ReadConflictError) {
    return problem(503, "service_unavailable");
  }
  log.error("api.unhandled_error", errorFields(error));
  return problem(500, "internal_error");
}

/** A list decision as the scope it was allowed with, for `onDecision`. */
function listDecision(listed: ListDecision): Decision {
  if (!listed.allowed) return listed;
  const { filter } = listed;
  if (filter.all) return { allowed: true, scope: "all" };
  const scope = filter.competitionIds.length
    ? "competition"
    : filter.personIds.length
      ? "own"
      : "club";
  return { allowed: true, scope };
}

/** No account behind the request: signing in could still change the answer. */
function isAnonymous(principal: Principal): boolean {
  return (
    principal.kind === "visitor" ||
    principal.kind === "public_read_app" ||
    principal.kind === "new_identity"
  );
}

/** 401 before any operation-specific denial, otherwise default to 404 (authorization.md §10). */
function deniedProblem(
  route: Route,
  principal: Principal,
  facts: ResourceFacts | null,
): ApiProblem {
  if (isAnonymous(principal) && !isPublicAction(route.permission)) {
    return problem(401, "unauthenticated");
  }
  const seesRecord =
    route.viewPermission !== undefined &&
    facts !== null &&
    authorize(principal, route.viewPermission, facts).allowed;
  return route.deniedStatus === 403 || seesRecord
    ? problem(403, "forbidden")
    : problem(404, "not_found");
}

/** What the response says about caching. Only an answer to a caller without a key may be shared. */
function cacheControl(route: Route, principal: Principal): string {
  if (route.method !== "get") return CACHE_CONTROL.private;
  const value = CACHE_CONTROL[route.cache];
  return principal.kind === "public_read_app" ? value.replace(/^public\b/, "private") : value;
}

function respond(route: Route, result: ApiResult, log: Logger, principal: Principal): Response {
  const status = result.status ?? 200;
  const headers = new Headers(result.headers);
  headers.set("cache-control", cacheControl(route, principal));
  if (isPublicRead(route)) {
    for (const name of CALLER_HEADERS) headers.delete(name);
  }
  if (isOpenToOtherSites(route)) headers.set("access-control-allow-origin", "*");
  headers.set("x-request-id", log.requestId);
  log.info("api.response", { status });
  if (result.file) {
    headers.set("content-type", result.file.type);
    return new Response(result.file.content, { status, headers });
  }
  if (status === 204 || result.body === undefined) return new Response(null, { status, headers });
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify(result.body), { status, headers });
}

async function readJsonBody(request: Request): Promise<unknown> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const bytes = await readLimited(request, MAX_BODY_BYTES);
  if (bytes === null) throw problem(413, "payload_too_large");
  if (bytes.byteLength === 0) return undefined;
  const type = (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") throw problem(415, "unsupported_media_type");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw problem(400, "malformed_request");
  }
}

const uploadBody = (request: Request): UploadBody => ({
  contentType: request.headers.get("content-type") ?? undefined,
  read: (maxBytes) => readLimited(request, maxBytes),
});

/**
 * The body, read chunk by chunk and given up as soon as it passes the limit: a body sent without
 * Content-Length (chunked) is never held in memory beyond it. Null when it is too long.
 */
async function readLimited(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) return null;
  if (!request.body) return new Uint8Array();
  const reader = (request.body as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > maxBytes) {
      // Not awaited: the answer must not wait for the rest of the upload.
      reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
}

/**
 * Programming errors that stop start-up: two routes with the same operationId or the same method
 * and path, a publicly cached read of an action that visitors may not do, and a list route with a
 * scope loader or a public cache.
 */
function checkRouteTable(routes: readonly Route[]): void {
  const ids = new Set<string>();
  const addresses = new Set<string>();
  for (const route of routes) {
    const address = `${route.method} ${route.path}`;
    if (ids.has(route.operationId)) throw new Error(`Duplicate operationId ${route.operationId}`);
    if (addresses.has(address)) throw new Error(`Duplicate route ${address}`);
    if (route.viewPermission && !route.scope) {
      throw new Error(`${route.operationId} has a view permission but no scope loader`);
    }
    if (route.list && (route.scope || isPublicRead(route))) {
      throw new Error(`List ${route.operationId} has a scope loader or a public cache`);
    }
    if (isPublicRead(route) && !isPublicAction(route.permission)) {
      throw new Error(
        `Public cache on ${route.operationId}, but ${route.permission} is not public`,
      );
    }
    ids.add(route.operationId);
    addresses.add(address);
  }
}
