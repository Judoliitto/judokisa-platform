// Typed client for the Judokisa API, generated from specs/api/openapi.yaml.
// The same client is used by the rendering server and by the browser (ADR-0007).
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema.ts";

export type { components, operations, paths } from "./schema.ts";

/** Path prefix of the API on the site's own origin (servers[0] in the contract). */
export const API_BASE_PATH = "/api/v1";

export type ApiClient = Client<paths>;

export interface ApiClientOptions {
  /**
   * Origin the API is reached at, e.g. "http://localhost:3000". Leave out in the
   * browser: requests then go to the page's own origin, so `/api` stays same-origin.
   */
  origin?: string;
  /** Override for tests or for server-side request forwarding. */
  fetch?: typeof globalThis.fetch;
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  return createClient<paths>({
    baseUrl: `${options.origin ?? ""}${API_BASE_PATH}`,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
}
