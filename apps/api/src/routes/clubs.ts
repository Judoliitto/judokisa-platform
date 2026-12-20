// Module `clubs` (features/clubs.md §4): the public club list.
import { clubSql, encodeClubCursor, parseClubQuery, type ListedClubStatus } from "../clubs/list.ts";
import { defineRoute } from "../route.ts";

interface ClubRow {
  id: string;
  display_name: string;
  country: string;
  status: ListedClubStatus;
  sort_name: string;
}

export const clubRoutes = [
  defineRoute({
    operationId: "listClubs",
    method: "get",
    path: "/clubs",
    permission: "club.view",
    cache: "public-slow",
    handler: async ({ query, services }) => {
      const now = services.clock.now();
      const clubs = parseClubQuery(query, now);
      const { sql, params } = clubSql(clubs);
      const { rows } = await services.db.query<ClubRow>(sql, params);

      const page = rows.slice(0, clubs.limit);
      const last = page.at(-1);
      const nextCursor =
        rows.length > clubs.limit && last
          ? encodeClubCursor({ sortName: last.sort_name, id: last.id }, now)
          : null;

      const items = page.map((row) => ({
        id: row.id,
        name: row.display_name,
        country: row.country,
        status: row.status,
      }));
      return { body: { items, nextCursor } };
    },
  }),
];
