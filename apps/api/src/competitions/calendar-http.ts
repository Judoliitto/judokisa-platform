// HTTP filters and opaque cursors for GET /competitions and GET /manage/competitions.
import { isUuidV7 } from "@judokisa/db";
import { problem } from "../problem.ts";
import { fold, isStorableText } from "../search.ts";
import {
  COMPETITION_STATUSES,
  LEVELS,
  type CalendarQuery,
  type CompetitionStatus,
  type CursorKey,
  type When,
} from "./calendar.ts";
import { isDate } from "./creation-http.ts";

export const AREAS = ["southwest", "west", "north", "east", "southeast", "south"] as const;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** Cursors expire after 24 hours (api/conventions.md §8). */
const CURSOR_LIFETIME_MS = 24 * 60 * 60 * 1000;

const badRequest = () => problem(400, "malformed_request");

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  if (value === null) return null;
  if (!(allowed as readonly string[]).includes(value)) throw badRequest();
  return value as T;
}

function monthRange(value: string): { first: string; last: string } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!match) throw badRequest();
  const year = Number(match[1]);
  // PostgreSQL has no year 0.
  if (year === 0) throw badRequest();
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { first: `${value}-01`, last: `${value}-${String(lastDay).padStart(2, "0")}` };
}

export function encodeCursor(when: When, key: CursorKey, now: Date): string {
  const json = JSON.stringify([when, key.startsOn, key.name, key.id, now.getTime()]);
  return Buffer.from(json, "utf8").toString("base64url");
}

function decodeCursor(cursor: string, when: When, now: Date): CursorKey {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw badRequest();
  }
  if (!Array.isArray(parsed) || parsed.length !== 5) throw badRequest();
  const [cursorWhen, startsOn, name, id, issuedAt] = parsed as unknown[];
  if (
    cursorWhen !== when ||
    !isDate(startsOn) ||
    typeof name !== "string" ||
    !isStorableText(name) ||
    typeof id !== "string" ||
    !isUuidV7(id) ||
    typeof issuedAt !== "number" ||
    issuedAt > now.getTime() ||
    now.getTime() - issuedAt > CURSOR_LIFETIME_MS
  ) {
    throw badRequest();
  }
  return { startsOn, name, id };
}

/** One query parameter at most once; a repeated one is a 400. */
function singleParam(query: URLSearchParams, name: string): string | null {
  const values = query.getAll(name);
  if (values.length > 1) throw badRequest();
  return values[0] ?? null;
}

/** The `status` filter of the managed list, if given. */
export function parseStatusFilter(query: URLSearchParams): CompetitionStatus | null {
  return oneOf(singleParam(query, "status"), COMPETITION_STATUSES);
}

/** Whether the managed list is narrowed to the caller's own staff roles (`staff=me`). */
export function parseStaffFilter(query: URLSearchParams): boolean {
  return oneOf(singleParam(query, "staff"), ["me"] as const) === "me";
}

/** Reads and checks the query string; anything malformed is a 400. */
export function parseCalendarQuery(query: URLSearchParams, now: Date): CalendarQuery {
  const single = (name: string) => singleParam(query, name);
  const when = oneOf(single("when"), ["upcoming", "past"] as const) ?? "upcoming";

  const limitText = single("limit");
  let limit = DEFAULT_LIMIT;
  if (limitText !== null) {
    if (!/^\d{1,3}$/.test(limitText)) throw badRequest();
    limit = Number(limitText);
    if (limit < 1 || limit > MAX_LIMIT) throw badRequest();
  }

  const monthText = single("month");
  const qText = single("q")?.trim() ?? "";
  if (qText.length > 100 || !isStorableText(qText)) throw badRequest();
  const cursor = single("cursor");
  if (cursor !== null && cursor.length > 512) throw badRequest();

  return {
    when,
    area: oneOf(single("area"), AREAS),
    level: oneOf(single("level"), LEVELS),
    month: monthText === null ? null : monthRange(monthText),
    q: qText === "" ? null : fold(qText),
    limit,
    after: cursor === null ? null : decodeCursor(cursor, when, now),
  };
}
