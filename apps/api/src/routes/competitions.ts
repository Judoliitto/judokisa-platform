// Module `competitions` (features/competitions.md §4). Walking skeleton (issue #8): the
// calendar list. Slice 1 adds the rest of BR-CMP-001–BR-CMP-003 (cancelled and completed
// competitions, the upcoming and past lists, filters and paging).
import { defineRoute } from "../route.ts";

interface CompetitionRow {
  id: string;
  slug: string;
  name: string;
  starts_on: string;
  ends_on: string;
}

export const competitionRoutes = [
  defineRoute({
    operationId: "listCompetitions",
    method: "get",
    path: "/competitions",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ services }) => {
      // Dates as text (YYYY-MM-DD): a calendar day has no time zone to shift it.
      const { rows } = await services.db.query<CompetitionRow>(
        `SELECT id, slug, name, to_char(starts_on, 'YYYY-MM-DD') AS starts_on,
                to_char(ends_on, 'YYYY-MM-DD') AS ends_on
           FROM competitions
          WHERE status = 'published'
          ORDER BY starts_on, name, id`,
      );
      const items = rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
      }));
      return { body: { items, nextCursor: null } };
    },
  }),
];
