import type { Database } from "../route.ts";
import { foldSql } from "../search.ts";
import type { ListFilter } from "@judokisa/authz";
import type { CalendarEntry, CalendarQuery, CompetitionStatus } from "./calendar.ts";
import { publicCondition } from "./visibility-sql.ts";

interface CompetitionRow {
  id: string;
  slug: string;
  name: string;
  status: CompetitionStatus;
  level: string;
  area: string | null;
  city: string | null;
  starts_on: string;
  ends_on: string;
  registration_opens_at: Date | null;
  registration_closes_at: Date | null;
  registration_override: string;
  max_entries: number | null;
  registered_count: number;
}

/**
 * Which competitions a list may hold: the public ones (BR-CMP-001: published or completed, or
 * cancelled after having been published), or those the caller manages, drafts included, as the
 * authorization layer's list filter gives them (BR-AUTH-016), optionally of one status.
 */
export type CalendarVisibility =
  | { readonly kind: "public" }
  | {
      readonly kind: "managed";
      readonly filter: ListFilter;
      readonly status: CompetitionStatus | null;
      /** Narrows the list to these competitions, those of the caller's staff roles; null: no narrowing. */
      readonly staffOf: readonly string[] | null;
    };

/**
 * Load one page plus one extra record to detect a following page, of the competitions the
 * visibility allows.
 * Upcoming: ends today or later, by start date then name; past: the others, newest first
 * (BR-CMP-002). The ID breaks ties, so paging never skips or repeats a competition.
 */
export async function loadCalendar(
  db: Database,
  query: CalendarQuery,
  today: string,
  visibility: CalendarVisibility = { kind: "public" },
): Promise<CalendarEntry[]> {
  const params: unknown[] = [];
  const param = (value: unknown) => {
    params.push(value);
    return `$${String(params.length)}`;
  };

  const where = [
    visibility.kind === "public"
      ? publicCondition("c")
      : visibility.filter.all
        ? "TRUE"
        : `c.id = ANY(${param(visibility.filter.competitionIds)}::uuid[])`,
    query.when === "upcoming" ? `ends_on >= ${param(today)}` : `ends_on < ${param(today)}`,
  ];
  if (visibility.kind === "managed" && visibility.status !== null) {
    where.push(`status = ${param(visibility.status)}`);
  }
  if (visibility.kind === "managed" && visibility.staffOf !== null) {
    where.push(`c.id = ANY(${param(visibility.staffOf)}::uuid[])`);
  }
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
    FROM competitions c
   WHERE ${where.join("\n     AND ")}
   ORDER BY ${order}
   LIMIT ${param(query.limit + 1)}`;
  const { rows } = await db.query<CompetitionRow>(sql, params);
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    status: row.status,
    level: row.level,
    area: row.area,
    city: row.city,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    registrationOverride: row.registration_override,
    opensAt: row.registration_opens_at,
    closesAt: row.registration_closes_at,
    maxEntries: row.max_entries,
    registeredCount: row.registered_count,
  }));
}
