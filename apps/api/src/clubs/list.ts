// The public club list (features/clubs.md §4 listClubs, BR-CLB-001): approved clubs, pending
// ones only when asked for, merged ones never. Search, paging and the query. It reads the clubs
// table only, so representatives and members can't reach the response.
import { fold, foldSql } from "../competitions/calendar.ts";
import { problem } from "../problem.ts";

export type ListedClubStatus = "approved" | "pending";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** Cursors expire after 24 hours (api/conventions.md §8). */
const CURSOR_LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface ClubQuery {
  /** Search text, already folded. */
  readonly q: string | null;
  /** ISO 3166-1 alpha-2 code. */
  readonly country: string | null;
  readonly includePending: boolean;
  readonly limit: number;
  readonly after: ClubCursorKey | null;
}

/** The sort key of the last club on the previous page. */
export interface ClubCursorKey {
  readonly sortName: string;
  readonly id: string;
}

// Finnish alphabetical order: å, ä, ö come after z. "{", "|" and "}" are the characters after
// "z", so comparing byte by byte ("C" collation, the only one Aurora DSQL has) gives it.
const SORT_SQL = `translate(lower(display_name), 'åäöÅÄÖ', '{|}{|}') COLLATE "C"`;

const badRequest = () => problem(400, "malformed_request");

export function encodeClubCursor(key: ClubCursorKey, now: Date): string {
  const json = JSON.stringify(["clubs", key.sortName, key.id, now.getTime()]);
  return Buffer.from(json, "utf8").toString("base64url");
}

function decodeClubCursor(cursor: string, now: Date): ClubCursorKey {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw badRequest();
  }
  if (!Array.isArray(parsed) || parsed.length !== 4) throw badRequest();
  const [list, sortName, id, issuedAt] = parsed as unknown[];
  if (
    list !== "clubs" ||
    typeof sortName !== "string" ||
    typeof id !== "string" ||
    !/^[0-9a-f-]{36}$/.test(id) ||
    typeof issuedAt !== "number" ||
    issuedAt > now.getTime() ||
    now.getTime() - issuedAt > CURSOR_LIFETIME_MS
  ) {
    throw badRequest();
  }
  return { sortName, id };
}

/** Reads and checks the query string; anything malformed is a 400. */
export function parseClubQuery(query: URLSearchParams, now: Date): ClubQuery {
  const single = (name: string): string | null => {
    const values = query.getAll(name);
    if (values.length > 1) throw badRequest();
    return values[0] ?? null;
  };

  const limitText = single("limit");
  let limit = DEFAULT_LIMIT;
  if (limitText !== null) {
    if (!/^\d{1,3}$/.test(limitText)) throw badRequest();
    limit = Number(limitText);
    if (limit < 1 || limit > MAX_LIMIT) throw badRequest();
  }

  const qText = single("q")?.trim() ?? "";
  if (qText.length > 100) throw badRequest();
  const country = single("country");
  if (country !== null && !/^[A-Z]{2}$/.test(country)) throw badRequest();
  const pending = single("includePending");
  if (pending !== null && pending !== "true" && pending !== "false") throw badRequest();
  const cursor = single("cursor");
  if (cursor !== null && cursor.length > 512) throw badRequest();

  return {
    q: qText === "" ? null : fold(qText),
    country,
    includePending: pending === "true",
    limit,
    after: cursor === null ? null : decodeClubCursor(cursor, now),
  };
}

/** The list's SQL: one row more than the limit, to tell whether another page follows. */
export function clubSql(query: ClubQuery): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const param = (value: unknown) => {
    params.push(value);
    return `$${String(params.length)}`;
  };

  const where = [
    query.includePending ? "status IN ('approved', 'pending')" : "status = 'approved'",
  ];
  if (query.country !== null) where.push(`country = ${param(query.country)}`);
  if (query.q !== null) where.push(`strpos(${foldSql("display_name")}, ${param(query.q)}) > 0`);
  if (query.after !== null) {
    const sortName = param(query.after.sortName);
    const id = param(query.after.id);
    where.push(`(${SORT_SQL} > ${sortName} OR (${SORT_SQL} = ${sortName} AND id > ${id}))`);
  }

  const sql = `SELECT id, display_name, country, status, ${SORT_SQL} AS sort_name
    FROM clubs
   WHERE ${where.join("\n     AND ")}
   ORDER BY ${SORT_SQL}, id
   LIMIT ${param(query.limit + 1)}`;
  return { sql, params };
}
