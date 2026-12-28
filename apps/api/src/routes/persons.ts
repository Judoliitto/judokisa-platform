import type { ResourceFacts } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { logId } from "@judokisa/log";
import { recordPersonViewed, seesAsAdministrator } from "../persons/person-viewed.ts";
import { parsePersonPatch } from "../persons/profile-input.ts";
import { loadPersonResource } from "../persons/profile-repository.ts";
import { updatePerson, viewPerson } from "../persons/update-person.ts";
import { finnishToday } from "../principal.ts";
import { problem } from "../problem.ts";
import { defineRoute, type RequestContext } from "../route.ts";

/** The person ID in the path as the database spells it; a UUID may be sent in upper case. */
const personIdOf = ({ params }: Pick<RequestContext, "params">): string =>
  params["personId"]?.toLowerCase() ?? "";

async function personScope(context: RequestContext): Promise<ResourceFacts | null> {
  const personId = personIdOf(context);
  return isUuidV7(personId)
    ? loadPersonResource(context.services.db, context.principal, personId)
    : null;
}

export const personRoutes = [
  defineRoute({
    operationId: "getPerson",
    method: "get",
    path: "/persons/{personId}",
    permission: "person.view",
    cache: "private",
    scope: personScope,
    handler: async (context) => {
      const { principal, services } = context;
      const personId = personIdOf(context);
      const person = await viewPerson(services.db, principal, personId);
      if (!person) throw problem(404, "not_found");
      if (seesAsAdministrator(principal, personId))
        await recordPersonViewed(services, principal, personId);
      return { body: person, headers: { etag: person.version } };
    },
  }),
  defineRoute({
    operationId: "updatePerson",
    method: "patch",
    path: "/persons/{personId}",
    permission: "profile.edit",
    viewPermission: "person.view",
    // A 409 here would leave a person without a date of birth no way to enter it (BR-ID-023).
    beforeDateOfBirth: true,
    scope: personScope,
    handler: async (context) => {
      const { principal, body, ifMatch, services, log } = context;
      if (principal.kind !== "account") throw problem(403, "forbidden");
      if (!ifMatch) throw problem(400, "if_match_required");
      const patch = parsePersonPatch(body, finnishToday(services.clock.now()));
      const personId = personIdOf(context);
      const result = await updatePerson(services, { principal, personId, ifMatch, patch });
      switch (result.outcome) {
        case "not_found":
          throw problem(404, "not_found");
        case "forbidden":
          throw problem(403, "forbidden", result.errors.length ? { errors: result.errors } : {});
        case "admin_required":
          throw problem(403, "admin_required");
        case "version_mismatch":
          throw problem(412, "version_mismatch", { headers: { etag: result.etag } });
        case "saved": {
          log.info("person.updated", { personId: logId(personId) });
          const { person } = result;
          return person ? { body: person, headers: { etag: person.version } } : { status: 204 };
        }
      }
    },
  }),
];
