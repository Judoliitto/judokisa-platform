// Entries (features/registration.md §4). Reading one entry is `registration.view`: the caller
// covers it through a participant (`own`, `club`), its competition (`competition`) or `all`
// (authorization.md §5.1). Everyone else gets the same 404 as for an ID that does not exist.
import { problem } from "../problem.ts";
import { createEntries, createEntriesScope } from "../registration/create-entries.ts";
import { entryScope } from "../registration/entry-access.ts";
import { registrationOptions, registrationOptionsScope } from "../registration/options.ts";
import { updateEntry } from "../registration/update-entry.ts";
import { withdrawEntry } from "../registration/withdraw-entry.ts";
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
    scope: entryScope,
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
  defineRoute({
    operationId: "updateEntry",
    method: "patch",
    path: "/entries/{entryId}",
    permission: "registration.edit",
    scope: entryScope,
    handler: updateEntry,
  }),
  defineRoute({
    operationId: "withdrawEntry",
    method: "post",
    path: "/entries/{entryId}/withdraw",
    permission: "registration.edit",
    scope: entryScope,
    handler: withdrawEntry,
  }),
];
