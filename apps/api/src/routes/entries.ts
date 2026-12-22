// Entries (features/registration.md §4). Reading one entry is `registration.view`: the caller
// covers it through a participant (`own`, `club`), its competition (`competition`) or `all`
// (authorization.md §5.1). Everyone else gets the same 404 as for an ID that does not exist.
import { isUuidV7 } from "@judokisa/db";
import { problem } from "../problem.ts";
import { IN_CLUB_SCOPE } from "../registration/access.ts";
import { createEntries, createEntriesScope } from "../registration/create-entries.ts";
import { registrationOptions, registrationOptionsScope } from "../registration/options.ts";
import { defineRoute } from "../route.ts";

interface EntryRow {
  id: string;
  competitionId: string;
  categoryId: string;
  weightClass: string | null;
  status: string;
  clubId: string | null;
}

interface ParticipantRow {
  personId: string;
  position: number;
  clubId: string | null;
  firstName: string;
  lastName: string;
}

export const entryRoutes = [
  defineRoute({
    operationId: "getRegistrationOptions",
    method: "get",
    path: "/competitions/{competitionId}/registration-options",
    permission: "registration.create",
    cache: "private",
    scope: registrationOptionsScope,
    handler: registrationOptions,
  }),
  defineRoute({
    operationId: "createEntries",
    method: "post",
    path: "/competitions/{competitionId}/entries",
    permission: "registration.create",
    scope: createEntriesScope,
    handler: createEntries,
  }),
  defineRoute({
    operationId: "getEntry",
    method: "get",
    path: "/entries/{entryId}",
    permission: "registration.view",
    cache: "private",
    scope: async ({ params, services }) => {
      const entryId = params["entryId"] ?? "";
      if (!isUuidV7(entryId)) return null;
      const { rows } = await services.db.query<{
        competitionId: string;
        personId: string | null;
        clubId: string | null;
      }>(
        `SELECT e.competition_id AS "competitionId", p.person_id AS "personId", m.club_id AS "clubId"
          FROM entries e
          LEFT JOIN entry_participants p ON p.entry_id = e.id
          LEFT JOIN club_memberships m ON m.person_id = p.person_id AND ${IN_CLUB_SCOPE}
          WHERE e.id = $1`,
        [entryId],
      );
      const first = rows[0];
      if (!first) return null;
      const ids = (key: "personId" | "clubId") => [
        ...new Set(rows.flatMap((row) => (row[key] ? [row[key]] : []))),
      ];
      return {
        competitionId: first.competitionId,
        personIds: ids("personId"),
        clubIds: ids("clubId"),
      };
    },
    handler: async ({ params, services }) => {
      const entryId = params["entryId"] ?? "";
      const {
        rows: [entry],
      } = await services.db.query<EntryRow>(
        `SELECT id, competition_id AS "competitionId", category_id AS "categoryId",
            weight_class AS "weightClass", status, club_id AS "clubId"
          FROM entries WHERE id = $1`,
        [entryId],
      );
      if (!entry) throw problem(404, "not_found");
      const { rows: participants } = await services.db.query<ParticipantRow>(
        `SELECT p.person_id AS "personId", p.position, p.club_id_snapshot AS "clubId",
            s.first_name AS "firstName", s.last_name AS "lastName"
          FROM entry_participants p JOIN persons s ON s.id = p.person_id
          WHERE p.entry_id = $1 ORDER BY p.position`,
        [entryId],
      );
      // Public fields only (authorization.md §8). The entry's contact details and the
      // participants' basic fields come with the registration views that need them (slice 4).
      return { body: { ...entry, participants } };
    },
  }),
];
