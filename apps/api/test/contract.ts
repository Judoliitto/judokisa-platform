// Compares the route table with the API contract (operations.md §6 "OpenAPI contract and
// x-permission"): every route must be an operation in specs/api/openapi.yaml with the same
// method, path, operationId, x-permission and, for GET, x-cache. A public read is open to other sites
// only when its x-public-api is public-read (api/conventions.md §12), and callers with an app key get
// exactly the operations that openapi.yaml offers to outside apps (BR-API-017).
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { isOfferedToApps, isOpenToOtherSites, type Route } from "../src/route.ts";

export interface OpenApiOperation {
  operationId?: string;
  "x-permission"?: string;
  "x-cache"?: string;
  "x-public-api"?: string;
}
export interface OpenApiDocument {
  paths?: Record<string, Partial<Record<string, OpenApiOperation>> | null> | null;
}

export function readContract(): OpenApiDocument {
  const file = new URL("../../../specs/api/openapi.yaml", import.meta.url);
  return parse(readFileSync(file, "utf8")) as OpenApiDocument;
}

/** The `x-public-api` values that a caller with an app key may use (BR-API-017). */
export const OFFERED_TO_APPS: ReadonlySet<string | undefined> = new Set(["public-read", "app-key"]);

/** One line per difference; empty when the routes match the contract. */
export function contractMismatches(routes: readonly Route[], contract: OpenApiDocument): string[] {
  const problems: string[] = [];
  for (const route of routes) {
    const where = `${route.method.toUpperCase()} ${route.path} (${route.operationId})`;
    const operation = contract.paths?.[route.path]?.[route.method];
    if (!operation) {
      problems.push(`${where} is not in specs/api/openapi.yaml`);
      continue;
    }
    if (operation.operationId !== route.operationId) {
      problems.push(`${where}: openapi.yaml has operationId ${String(operation.operationId)}`);
    }
    if (operation["x-permission"] !== route.permission) {
      problems.push(
        `${where}: permission ${route.permission}, openapi.yaml has x-permission ${String(operation["x-permission"])}`,
      );
    }
    if (route.method === "get" && operation["x-cache"] !== route.cache) {
      problems.push(
        `${where}: cache ${route.cache}, openapi.yaml has x-cache ${String(operation["x-cache"])}`,
      );
    }
    const publicApi = operation["x-public-api"];
    // Both ways: what openapi.yaml offers must also be served to a caller with a key.
    if (isOfferedToApps(route) !== OFFERED_TO_APPS.has(publicApi)) {
      problems.push(
        `${where} is ${isOfferedToApps(route) ? "" : "not "}offered to outside apps, but openapi.yaml has x-public-api ${String(publicApi)}`,
      );
    }
    if (isOpenToOtherSites(route) && publicApi !== "public-read") {
      problems.push(`${where} is open to other sites, but not public-read in openapi.yaml`);
    }
    if (route.publicApi && publicApi !== route.publicApi) {
      problems.push(`${where} is ${route.publicApi}, but not in openapi.yaml`);
    }
  }
  return problems;
}
