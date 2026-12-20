// The public competition calendar (features/competitions.md §4 listCompetitions, BR-CMP-001–003):
// which competitions are public, the upcoming and past lists, filters, paging, and the
// registration state each card shows. Pure functions; the route runs the query.
import { problem } from "../problem.ts";

export const AREAS = ["southwest", "west", "north", "east", "southeast", "south"] as const;
export const LEVELS = [
  "SM",
  "NSM",
  "SC",
  "FJO",
  "KV",
  "StarttiCup",
  "Kata",
  "Team",
  "Muu",
] as const;

export type When = "upcoming" | "past";
export type PublicStatus = "published" | "cancelled" | "completed";
export type RegistrationState = "not_open_yet" | "open" | "full" | "closed";

/** Finnish time: "today" for the lists and every date the UI shows (ux-brief.md §3). */
export const TIME_ZONE = "Europe/Helsinki";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** Cursors expire after 24 hours (api/conventions.md §8). */
const CURSOR_LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface CalendarQuery {
  readonly when: When;
  readonly area: string | null;
  readonly level: string | null;
  /** First and last day of the month filter, inclusive. */
  readonly month: { readonly first: string; readonly last: string } | null;
  /** Search text, already folded (see `fold`). */
  readonly q: string | null;
  readonly limit: number;
  readonly after: CursorKey | null;
}

/** The sort key of the last item on the previous page. */
export interface CursorKey {
  readonly startsOn: string;
  readonly name: string;
  readonly id: string;
}

const badRequest = () => problem(400, "malformed_request");

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  if (value === null) return null;
  if (!(allowed as readonly string[]).includes(value)) throw badRequest();
  return value as T;
}

/** The calendar day of `at` in Finnish time, as YYYY-MM-DD. */
export function finnishDate(at: Date): string {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(at);
}

function monthRange(value: string): { first: string; last: string } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!match) throw badRequest();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { first: `${value}-01`, last: `${value}-${String(lastDay).padStart(2, "0")}` };
}

// Search ignores case and accents (BR-CMP-003). Both the text and the column go through the
// same fold; in SQL with lower() and translate(), which PostgreSQL and Aurora DSQL both have
// (ADR-0003: no unaccent extension). Upper-case letters are listed too, so the result does not
// depend on the database's character classification.
const FOLD_FROM = "äöåáàâãéèêëíìîïóòôõúùûüýÿñçšžÄÖÅÁÀÂÃÉÈÊËÍÌÎÏÓÒÔÕÚÙÛÜÝŸÑÇŠŽ";
const FOLD_TO = "aoaaaaaeeeeiiiioooouuuuyyncszaoaaaaaeeeeiiiioooouuuuyyncsz";

export function fold(text: string): string {
  let folded = "";
  for (const char of text.toLowerCase()) {
    const at = FOLD_FROM.indexOf(char);
    folded += at === -1 ? char : FOLD_TO.charAt(at);
  }
  return folded;
}

/** The SQL that folds a text column like `fold()` does. */
export function foldSql(column: string): string {
  return `translate(lower(${column}), '${FOLD_FROM}', '${FOLD_TO}')`;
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
    typeof startsOn !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) ||
    typeof name !== "string" ||
    typeof id !== "string" ||
    !/^[0-9a-f-]{36}$/.test(id) ||
    typeof issuedAt !== "number" ||
    issuedAt > now.getTime() ||
    now.getTime() - issuedAt > CURSOR_LIFETIME_MS
  ) {
    throw badRequest();
  }
  return { startsOn, name, id };
}

/** Reads and checks the query string; anything malformed is a 400. */
export function parseCalendarQuery(query: URLSearchParams, now: Date): CalendarQuery {
  const single = (name: string): string | null => {
    const values = query.getAll(name);
    if (values.length > 1) throw badRequest();
    return values[0] ?? null;
  };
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
  if (qText.length > 100) throw badRequest();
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

/**
 * The WHERE and ORDER BY of the list, with its parameters. Public competitions only
 * (BR-CMP-001): published or completed, or cancelled after having been published.
 * Upcoming: ends today or later, by start date then name; past: the others, newest first
 * (BR-CMP-002). The ID breaks ties, so paging never skips or repeats a competition.
 */
export function calendarSql(
  query: CalendarQuery,
  today: string,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const param = (value: unknown) => {
    params.push(value);
    return `$${String(params.length)}`;
  };

  const where = [
    "(status IN ('published', 'completed') OR (status = 'cancelled' AND published_at IS NOT NULL))",
    query.when === "upcoming" ? `ends_on >= ${param(today)}` : `ends_on < ${param(today)}`,
  ];
  if (query.area !== null) where.push(`area = ${param(query.area)}`);
  if (query.level !== null) where.push(`level = ${param(query.level)}`);
  if (query.month !== null) {
    // The competition's dates overlap the month.
    where.push(`starts_on <= ${param(query.month.last)}`, `ends_on >= ${param(query.month.first)}`);
  }
  if (query.q !== null) {
    const q = param(query.q);
    where.push(
      `(strpos(${foldSql("name")}, ${q}) > 0 OR strpos(${foldSql("coalesce(city, '')")}, ${q}) > 0)`,
    );
  }
  if (query.after !== null) {
    const startsOn = param(query.after.startsOn);
    const name = param(query.after.name);
    const id = param(query.after.id);
    const dateAfter = query.when === "upcoming" ? ">" : "<";
    where.push(
      `(starts_on ${dateAfter} ${startsOn} OR (starts_on = ${startsOn} AND (name > ${name} OR (name = ${name} AND id > ${id}))))`,
    );
  }

  const order = query.when === "upcoming" ? "starts_on, name, id" : "starts_on DESC, name, id";
  const sql = `SELECT id, slug, name, status, level, area, city,
         to_char(starts_on, 'YYYY-MM-DD') AS starts_on,
         to_char(ends_on, 'YYYY-MM-DD') AS ends_on,
         registration_opens_at, registration_closes_at, registration_override,
         max_entries, registered_count
    FROM competitions
   WHERE ${where.join("\n     AND ")}
   ORDER BY ${order}
   LIMIT ${param(query.limit + 1)}`;
  return { sql, params };
}

export interface RegistrationFacts {
  readonly status: string;
  readonly registrationOverride: string;
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
  readonly maxEntries: number | null;
  readonly registeredCount: number;
}

/**
 * features/competitions.md §3 "registration state", from domain-model.md §4
 * `registration_open(now)`. A missing opening time counts as already open, and a missing
 * closing time as not open; published competitions always have both (BR-CMP-020), so this
 * only matters for seeded and migrated data (open-questions.md Q95).
 */
export function registrationState(facts: RegistrationFacts, now: Date): RegistrationState {
  if (facts.status !== "published" || facts.registrationOverride === "closed") return "closed";
  const time = now.getTime();
  const notYet =
    facts.registrationOverride === "none" &&
    facts.opensAt !== null &&
    time < facts.opensAt.getTime();
  if (notYet) return "not_open_yet";
  const open =
    facts.registrationOverride === "open" ||
    (facts.registrationOverride === "none" &&
      facts.closesAt !== null &&
      time < facts.closesAt.getTime());
  if (!open) return "closed";
  return facts.maxEntries !== null && facts.registeredCount >= facts.maxEntries ? "full" : "open";
}
