import { isUuidV7 } from "@judokisa/db";
import { logId } from "@judokisa/log";
import { dateOfBirthIssue } from "../accounts/signup.ts";
import { enterDateOfBirth } from "../persons/date-of-birth.ts";
import { finnishToday } from "../principal.ts";
import { problem, problemCode } from "../problem.ts";
import { defineRoute } from "../route.ts";

export const personRoutes = [
  defineRoute({
    operationId: "updatePerson",
    method: "patch",
    path: "/persons/{personId}",
    permission: "profile.edit",
    // A 409 here would leave a person without a date of birth no way to enter it (BR-ID-023).
    beforeDateOfBirth: true,
    scope: async ({ params, services }) => {
      const personId = params["personId"] ?? "";
      if (!isUuidV7(personId)) return null;
      const { rows } = await services.db.query("SELECT 1 FROM persons WHERE id=$1", [personId]);
      return rows.length ? { personIds: [personId] } : null;
    },
    handler: async ({ params, body, ifMatch, services, log }) => {
      const { transactions, clock } = services;
      if (!transactions) throw problem(404, "not_found");
      if (!ifMatch) throw problem(400, "if_match_required");
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw problem(422, "validation_failed", {
          errors: [{ pointer: "", code: problemCode("required") }],
        });
      }
      // Only an empty date of birth can be entered yet; the other fields come with F6.
      const unknown = Object.keys(body).filter((key) => key !== "dateOfBirth");
      if (unknown.length > 0) {
        throw problem(422, "unknown_field", {
          errors: unknown.map((key) => ({
            pointer: "/" + key,
            code: problemCode("unknown_field"),
          })),
        });
      }
      const now = clock.now();
      const dateOfBirth = (body as { dateOfBirth?: unknown }).dateOfBirth;
      const issue = dateOfBirthIssue(dateOfBirth, finnishToday(now));
      if (issue) throw problem(422, "validation_failed", { errors: [issue] });
      const personId = params["personId"] ?? "";
      const written = await transactions.write("person.enter_date_of_birth", (tx) =>
        enterDateOfBirth(tx, personId, dateOfBirth as string, ifMatch, now),
      );
      switch (written.outcome) {
        case "not_found":
          throw problem(404, "not_found");
        case "version_mismatch":
          throw problem(412, "version_mismatch", { headers: { etag: written.etag } });
        case "already_set":
          // Changing a set date of birth is F6 profile editing (BR-ID-022, BR-ID-025).
          throw problem(403, "forbidden");
        case "saved":
          log.info("person.date_of_birth_entered", { personId: logId(personId) });
          return { status: 204, headers: { etag: written.etag } };
      }
    },
  }),
];
