// Query parameters and cursors of paged lists (api/conventions.md §8). Anything malformed is a 400.
import { problem } from "./problem.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const CURSOR_LIFETIME_MS = 24 * 60 * 60 * 1000;

export const badRequest = () => problem(400, "malformed_request");

/** A parameter that may be given once, or null without it. */
export function singleParam(query: URLSearchParams, name: string): string | null {
  const values = query.getAll(name);
  if (values.length > 1) throw badRequest();
  return values[0] ?? null;
}

export function limitParam(query: URLSearchParams): number {
  const text = singleParam(query, "limit") ?? String(DEFAULT_LIMIT);
  const limit = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  if (limit < 1 || limit > MAX_LIMIT) throw badRequest();
  return limit;
}

/**
 * A cursor holds the list's filters and the sort key of the page's last item. `filters` always has
 * the same length for a list. IDs, dates and codes only: a cursor ends up in URLs.
 */
export function encodeCursor(
  filters: readonly (string | null)[],
  key: readonly string[],
  now: Date,
): string {
  const json = JSON.stringify([...filters, ...key, now.getTime()]);
  return Buffer.from(json, "utf8").toString("base64url");
}

/** The sort key in the `cursor` parameter, `keyLength` strings, or null on the first page. */
export function cursorParam(
  query: URLSearchParams,
  filters: readonly (string | null)[],
  keyLength: number,
  now: Date,
): string[] | null {
  const cursor = singleParam(query, "cursor");
  if (cursor === null) return null;
  if (cursor.length > 512) throw badRequest();
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw badRequest();
  }
  if (!Array.isArray(parsed) || parsed.length !== filters.length + keyLength + 1)
    throw badRequest();
  const values = parsed as unknown[];
  const key = values.slice(filters.length, -1);
  const issuedAt = values.at(-1);
  if (
    filters.some((filter, index) => values[index] !== filter) ||
    !key.every((part) => typeof part === "string") ||
    typeof issuedAt !== "number" ||
    issuedAt > now.getTime() ||
    now.getTime() - issuedAt > CURSOR_LIFETIME_MS
  )
    throw badRequest();
  return key;
}
