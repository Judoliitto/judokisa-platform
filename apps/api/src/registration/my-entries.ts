// listMyEntries (features/registration.md BR-REG-022, BR-REG-023): the entries that the caller sees
// as the registrant side, in any status, each exactly as getEntry returns it.
import type { ListFilter } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { finnishDate, type When } from "../competitions/calendar.ts";
import { problem } from "../problem.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { IN_CLUB_SCOPE } from "./access.ts";
import { loadEntryViews } from "./entry-view.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** Cursors expire after 24 hours (api/conventions.md §8). */
const CURSOR_LIFETIME_MS = 24 * 60 * 60 * 1000;

const badRequest = () => problem(400, "malformed_request");

/** An entry's place in the list. */
interface EntryKey extends Record<string, unknown> {
  readonly startsOn: string;
  readonly id: string;
}

interface MyEntriesQuery {
  readonly when: When;
  readonly limit: number;
  /** The last entry of the previous page. */
  readonly after: EntryKey | null;
}

function encodeCursor(when: When, { startsOn, id }: EntryKey, now: Date): string {
  const json = JSON.stringify([when, startsOn, id, now.getTime()]);
  return Buffer.from(json, "utf8").toString("base64url");
}

function decodeCursor(cursor: string, when: When, now: Date): EntryKey {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw badRequest();
  }
  if (!Array.isArray(parsed) || parsed.length !== 4) throw badRequest();
  const [cursorWhen, startsOn, id, issuedAt] = parsed as unknown[];
  if (
    cursorWhen !== when ||
    typeof startsOn !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(startsOn) ||
    typeof id !== "string" ||
    !isUuidV7(id) ||
    typeof issuedAt !== "number" ||
    issuedAt > now.getTime() ||
    now.getTime() - issuedAt > CURSOR_LIFETIME_MS
  ) {
    throw badRequest();
  }
  return { startsOn, id };
}

function parseQuery(query: URLSearchParams, now: Date): MyEntriesQuery {
  const single = (name: string) => {
    const values = query.getAll(name);
    if (values.length > 1) throw badRequest();
    return values[0] ?? null;
  };
  const when = single("when") ?? "upcoming";
  if (when !== "upcoming" && when !== "past") throw badRequest();
  const limitText = single("limit") ?? String(DEFAULT_LIMIT);
  const limit = /^\d{1,3}$/.test(limitText) ? Number(limitText) : 0;
  if (limit < 1 || limit > MAX_LIMIT) throw badRequest();
  const cursor = single("cursor");
  if (cursor !== null && cursor.length > 512) throw badRequest();
  return { when, limit, after: cursor === null ? null : decodeCursor(cursor, when, now) };
}

/**
 * One page of the entries that the filter covers, plus one more when another page follows. The
 * conditions are those of `authorize` on an entry (authorization.md §5.1): every participant is
 * one of the persons, or some participant is in the scope of one of the clubs.
 */
async function loadPage(
  db: Database,
  { personIds, clubIds }: Extract<ListFilter, { all: false }>,
  { when, limit, after }: MyEntriesQuery,
  today: string,
): Promise<EntryKey[]> {
  const upcoming = when === "upcoming";
  const { rows } = await db.query<EntryKey>(
    `SELECT e.id, c.starts_on::text AS "startsOn"
       FROM entries e JOIN competitions c ON c.id = e.competition_id
      WHERE c.ends_on ${upcoming ? ">=" : "<"} $1::date
        AND ((e.id IN (SELECT p.entry_id FROM entry_participants p
                        WHERE p.person_id = ANY($2::uuid[]))
              AND NOT EXISTS (SELECT 1 FROM entry_participants p
                               WHERE p.entry_id = e.id AND p.person_id <> ALL($2::uuid[])))
             OR e.id IN (SELECT p.entry_id
                           FROM entry_participants p
                           JOIN club_memberships m ON m.person_id = p.person_id
                          WHERE m.club_id = ANY($3::uuid[]) AND ${IN_CLUB_SCOPE}))
        AND ($4::date IS NULL OR c.starts_on ${upcoming ? ">" : "<"} $4::date
             OR (c.starts_on = $4::date AND e.id > $5::uuid))
      ORDER BY c.starts_on ${upcoming ? "" : "DESC"}, e.id
      LIMIT $6`,
    [today, personIds, clubIds, after?.startsOn ?? null, after?.id ?? null, limit + 1],
  );
  return rows;
}

export async function listMyEntries({
  principal,
  query,
  listFilter,
  services: { db, clock },
}: RequestContext): Promise<ApiResult> {
  // The route lists by `own` and `club` grants only, so the filter is never "everything".
  if (principal.kind !== "account" || !listFilter || listFilter.all)
    throw problem(404, "not_found");
  const now = clock.now();
  const page = parseQuery(query, now);
  const rows = await loadPage(db, listFilter, page, finnishDate(now));
  const keys = rows.slice(0, page.limit);
  const last = rows.length > page.limit ? keys.at(-1) : undefined;
  const items = await loadEntryViews(
    db,
    principal,
    keys.map(({ id }) => id),
    now,
  );
  return { body: { items, nextCursor: last ? encodeCursor(page.when, last, now) : null } };
}
