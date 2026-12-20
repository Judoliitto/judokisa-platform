// Module `competitions` (features/competitions.md §4): the public calendar list.
import {
  calendarSql,
  encodeCursor,
  finnishDate,
  parseCalendarQuery,
  registrationState,
  type PublicStatus,
} from "../competitions/calendar.ts";
import { defineRoute } from "../route.ts";

interface CompetitionRow {
  id: string;
  slug: string;
  name: string;
  status: PublicStatus;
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

export const competitionRoutes = [
  defineRoute({
    operationId: "listCompetitions",
    method: "get",
    path: "/competitions",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ query, services }) => {
      const now = services.clock.now();
      const calendar = parseCalendarQuery(query, now);
      const { sql, params } = calendarSql(calendar, finnishDate(now));
      const { rows } = await services.db.query<CompetitionRow>(sql, params);

      // One row more than the limit tells whether another page follows.
      const page = rows.slice(0, calendar.limit);
      const last = page.at(-1);
      const nextCursor =
        rows.length > calendar.limit && last
          ? encodeCursor(
              calendar.when,
              { startsOn: last.starts_on, name: last.name, id: last.id },
              now,
            )
          : null;

      const items = page.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        status: row.status,
        level: row.level,
        area: row.area,
        city: row.city,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        registrationState: registrationState(
          {
            status: row.status,
            registrationOverride: row.registration_override,
            opensAt: row.registration_opens_at,
            closesAt: row.registration_closes_at,
            maxEntries: row.max_entries,
            registeredCount: row.registered_count,
          },
          now,
        ),
        registrationOpensAt: row.registration_opens_at?.toISOString() ?? null,
        registrationClosesAt: row.registration_closes_at?.toISOString() ?? null,
      }));
      return { body: { items, nextCursor } };
    },
  }),
];
