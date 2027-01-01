// How an operation is declared. Every route names its OpenAPI operationId and its
// x-permission; the router (app.ts) authorizes it before the handler runs, and the contract
// test (contract.test.ts) fails if it is missing from specs/api/openapi.yaml or differs there.
import type { ActionId, ListFilter, Principal, ResourceFacts, Scope } from "@judokisa/authz";
import type { Clock, Reader, TransactionRunner } from "@judokisa/db";
import type { Logger } from "@judokisa/log";
import type { ApiAccess } from "./config.ts";

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/** `x-cache` (conventions §10). */
export type CacheClass = "public-slow" | "public-live" | "private";

/**
 * Read queries; writes go through the transaction runner (ADR-0003). The router and the jobs wrap
 * it in `retryingReads`, so a read that conflicts is tried again.
 */
export type Database = Reader;

/** What handlers and scope loaders may use. Extend this interface when a service is added. */
export interface Services {
  readonly identity?: import("./local-identity.ts").LocalIdentity;
  readonly clock: Clock;
  readonly db: Database;
  /** Write transactions with retry (ADR-0003). */
  readonly transactions: TransactionRunner;
  /** The only way a feature sends a notification (features/notifications.md, BR-NTF-002). */
  readonly notifications: import("./notifications/service.ts").Notifications;
  /** Private files. Missing where there is no storage yet: what must keep a file then answers 503. */
  readonly files?: import("./storage/storage.ts").FileStorage;
}

/** The body of an `upload` route, which the router leaves unread. */
export interface UploadBody {
  /** The `Content-Type` header. */
  readonly contentType: string | undefined;
  /** The whole body, or null as soon as it is known to be longer than this. Can be read once. */
  read(maxBytes: number): Promise<Uint8Array | null>;
}

export interface RequestContext {
  /** Who is calling, resolved from the credential (authorization.md §3). */
  readonly principal: Principal;
  /** Who this environment's API answers (BR-API-024). The same for every caller. */
  readonly access: ApiAccess;
  /** Path parameters by their OpenAPI names. */
  readonly params: Readonly<Record<string, string>>;
  readonly query: URLSearchParams;
  /** The `If-Match` header (conventions §7); the handler answers 400 when it needs one. */
  readonly ifMatch?: string | undefined;
  readonly idempotencyKey?: string | undefined;
  /** The parsed JSON body; undefined when the request has none. Validate before use. */
  readonly body: unknown;
  /** On an `upload` route: files instead of a JSON body. */
  readonly upload?: UploadBody;
  readonly sessionCookie?: string;
  /** On a list route: the records the caller's grants cover. Filter the query by it (BR-AUTH-016). */
  readonly listFilter?: ListFilter;
  /** Logs IDs and codes only (@judokisa/log). */
  readonly log: Logger;
  readonly services: Services;
}

export interface ApiResult {
  readonly status?: 200 | 201 | 202 | 204 | 308;
  readonly body?: unknown;
  /** A file to download, answered as it is instead of a JSON body. */
  readonly file?: { readonly type: string; readonly content: string };
  readonly headers?: Readonly<Record<string, string>>;
}

interface RouteBase {
  /** As in openapi.yaml: camelCase verb + noun. */
  readonly operationId: string;
  /** The OpenAPI path under /api/v1, with `{name}` parameters: `/competitions/{competitionId}`. */
  readonly path: `/${string}`;
  /** The `x-permission` action from permissions.yaml. Checked before the handler runs. */
  readonly permission: ActionId;
  /**
   * Answer to a signed-in caller who is denied: 404 (default) when they may not even see the
   * resource, 403 when they can see it but not do this (authorization.md §10).
   */
  readonly deniedStatus?: 403 | 404;
  /**
   * With the default `deniedStatus`, for a record that only some may see: the action that lets a
   * caller see it. A denied caller whom it covers for this record gets 403 instead of 404; for
   * anyone else the record looks like a missing one (authorization.md §10). Needs `scope`.
   */
  readonly viewPermission?: ActionId;
  /**
   * Loads the scope facts of the resource (authorization.md §5.1) before the check. Return
   * null when the resource does not exist: the answer is then the same as for a resource the
   * caller is not covered for, and 404 for a caller who is covered for every resource. Not
   * called for an anonymous caller of an action that needs sign-in (401). Leave out for actions
   * granted `all` that are not about one resource. Must not change anything.
   */
  readonly scope?: (context: RequestContext) => Promise<ResourceFacts | null>;
  /**
   * A list of records filtered in the query by the caller's grants (authorization.md §10):
   * the layer decides which records the caller covers, without a scope loader, and the handler
   * gets them as `listFilter`. A caller who covers none is denied. Not with `scope`, and never
   * publicly cached: the answer depends on the caller. Scopes instead of `true`: only grants
   * with these scopes count, for a list narrower than what the caller may open one by one.
   */
  readonly list?: true | readonly Scope[];
  /**
   * Served to a signed-in caller whose Person has no date of birth yet. Every other route
   * answers them 409 `date_of_birth_required` until it is entered (BR-ID-023, AC-ID-011).
   * Only for signing out, reading one's own account and entering the date.
   */
  readonly beforeDateOfBirth?: true;
  /**
   * Takes files instead of a JSON body (conventions §13). The handler reads them from the context's
   * `upload`, so nothing is read from a caller who is not allowed.
   */
  readonly upload?: true;
  /**
   * A search that could list every competitor. A caller with an app key may do only a few of these
   * (BR-API-022, src/app-keys/limits.ts).
   */
  readonly competitorSearch?: true;
  /**
   * `x-public-api` of an operation that is not simply `public-read` (conventions §14). `app-key`:
   * offered to outside apps with a key only. `first-party`, on a public read: not offered at all.
   * Neither can be read by pages of other sites (conventions §12). A public read without this is
   * `public-read`; anything else without it isn't offered.
   */
  readonly publicApi?: "app-key" | "first-party";
  /**
   * Writes no log line for a 200. For an operation that a machine calls every few seconds, whose
   * lines would hide the others.
   */
  readonly logOnlyFailures?: true;
  /** Runs only after the authorization layer allowed the request. */
  readonly handler: (context: RequestContext) => Promise<ApiResult>;
}

export type Route =
  | (RouteBase & {
      readonly method: "get";
      readonly cache: CacheClass;
    })
  | (RouteBase & {
      readonly method: Exclude<HttpMethod, "get">;
      readonly cache?: never;
    });

/** A GET whose response CloudFront may cache and give to anyone (conventions §10). */
export function isPublicRead(route: Route): boolean {
  return route.method === "get" && route.cache !== "private";
}

/** A public read that pages of any origin may call: `x-public-api: public-read` (conventions §12). */
export function isOpenToOtherSites(route: Route): boolean {
  return isPublicRead(route) && route.publicApi === undefined;
}

/** What a caller with an app key may use (features/open-api.md §4, BR-API-017). */
export function isOfferedToApps(route: Route): boolean {
  return isOpenToOtherSites(route) || route.publicApi === "app-key";
}

/** Declares a route with its types checked. */
export function defineRoute<const R extends Route>(route: R): R {
  return route;
}
