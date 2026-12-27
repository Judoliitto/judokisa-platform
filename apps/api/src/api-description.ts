// The API's own description (features/open-api.md): specs/api/openapi.yaml of the deployed code,
// cut down to what an outside app can use. Anything that packages the API must keep the YAML file
// at the same path relative to this one; without it the API doesn't start.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Route } from "./route.ts";

export const CONTRACT_FILE = fileURLToPath(
  new URL("../../../specs/api/openapi.yaml", import.meta.url),
);

type Json = Record<string, unknown>;

export interface Operation extends Json {
  operationId?: string;
  tags?: string[];
  "x-public-api"?: string;
}

/** The parts of an OpenAPI document that the description is made from. */
export interface Contract extends Json {
  openapi: string;
  info: Json;
  servers?: unknown[];
  tags?: { name: string; description?: string }[];
  paths: Record<string, Json>;
  components?: Record<string, Json | undefined>;
}

export interface DescriptionOptions {
  /** True where the API answers only callers with a key (BR-API-014). */
  readonly keyRequired?: boolean;
}

const METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

/** `x-public-api` values that offer an operation to outside apps (features/open-api.md §4). */
const OFFERED = new Set(["public-read", "app-key"]);

const APP_KEY = "appKey";

/** Where the description is. It is read without a key, also where the API is closed (BR-API-024). */
export const DESCRIPTION_PATH = "/openapi.json";

/** Where `info` has the text for outside apps. */
const APPS_TEXT = "x-description-for-apps";

/**
 * `node --watch` follows imported modules only. This is the message with which the process reports
 * a module to its watcher, so that the dev server also restarts when another file changes
 * (test/api-description-watch.test.ts). Without a watcher there is nobody to tell.
 */
export function watchInDev(file: string): void {
  process.send?.({ "watch:require": [file] });
}

export function readContract(file: string = CONTRACT_FILE): Contract {
  watchInDev(file);
  return parse(readFileSync(file, "utf8")) as Contract;
}

/**
 * The description lists the operations that are built (they have a route) and offered to outside
 * apps, and only the shared parts those use (BR-API-011).
 */
export function describeApi(
  contract: Contract,
  routes: readonly Pick<Route, "method" | "path">[],
  { keyRequired = false }: DescriptionOptions = {},
): Contract {
  const built = new Set(routes.map((route) => `${route.method} ${route.path}`));
  const paths: Record<string, Json> = {};
  const tags = new Set<string>();

  for (const [path, item] of Object.entries(contract.paths)) {
    const listed: Json = {};
    for (const [method, value] of Object.entries(item)) {
      if (!METHODS.has(method) || !built.has(`${method} ${path}`)) continue;
      const operation = value as Operation;
      const offer = operation["x-public-api"];
      if (offer === undefined || !OFFERED.has(offer)) continue;
      for (const tag of operation.tags ?? []) tags.add(tag);
      // An outside app sends a key or nothing: it can't sign a user in.
      const isDescription = method === "get" && path === DESCRIPTION_PATH;
      const required = (keyRequired && !isDescription) || offer === "app-key";
      listed[method] = {
        ...operation,
        security: required ? [{ [APP_KEY]: [] }] : [{}, { [APP_KEY]: [] }],
      };
    }
    if (Object.keys(listed).length === 0) continue;
    // What the operations of one path share, such as `parameters`.
    const shared = Object.entries(item).filter(([key]) => !METHODS.has(key));
    paths[path] = { ...Object.fromEntries(shared), ...listed };
  }

  const components = usedComponents(contract, paths);
  const appKey = contract.components?.["securitySchemes"]?.[APP_KEY] as Json | undefined;
  if (!appKey) throw new Error(`The contract has no security scheme ${APP_KEY}`);
  components["securitySchemes"] = {
    [APP_KEY]: {
      ...appKey,
      description:
        `Send the app's key in the \`${String(appKey["name"])}\` header, never in the address. ` +
        (keyRequired
          ? "Every request needs a key, except reading this description."
          : "A key is optional, except for an operation that requires one."),
    },
  };

  return {
    openapi: contract.openapi,
    info: infoForApps(contract),
    ...(contract.servers ? { servers: contract.servers } : {}),
    tags: (contract.tags ?? []).filter((tag) => tags.has(tag.name)),
    paths,
    components,
  };
}

/** The contract's `info` with the text for outside apps, who are offered only a part of the API. */
function infoForApps({ info }: Contract): Json {
  const { [APPS_TEXT]: description, ...rest } = info;
  if (typeof description !== "string") throw new Error(`The contract's info has no ${APPS_TEXT}`);
  return { ...rest, description };
}

/** The components that `paths` refers to, also through other components. */
function usedComponents(contract: Contract, paths: Json): Record<string, Json> {
  const used: Record<string, Json> = {};
  const follow = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    for (const [key, value] of Object.entries(node)) {
      if (key !== "$ref" || typeof value !== "string") {
        follow(value);
        continue;
      }
      const [, type, name] = /^#\/components\/([^/]+)\/([^/]+)$/.exec(value) ?? [];
      const target = type && name ? contract.components?.[type]?.[name] : undefined;
      if (!type || !name || target === undefined) {
        throw new Error(`The contract has a reference that leads nowhere: ${value}`);
      }
      const section = (used[type] ??= {});
      if (name in section) continue;
      section[name] = target;
      follow(target);
    }
  };
  follow(paths);
  return used;
}
