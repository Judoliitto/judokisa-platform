// `listDelegationRequestsToDecide`: the open guardian requests the caller may approve or reject,
// about themselves or about their children (BR-ID-033). An Administrator's role adds nothing here.
import { delegationActions, type AccountPrincipal } from "@judokisa/authz";
import { version } from "../competitions/version.ts";
import { finnishToday } from "../principal.ts";
import type { Database } from "../route.ts";
import { openGuardianRequest, openRequestsMadeAfter, requestExpiresAt } from "./open-requests.ts";

export async function listRequestsToDecide(db: Database, principal: AccountPrincipal, now: Date) {
  const { rows } = await db.query<{
    id: string;
    subjectId: string;
    subjectFirstName: string;
    subjectLastName: string;
    delegatePersonId: string;
    firstName: string;
    lastName: string;
    requestedByAccountId: string;
    requestedAt: Date;
    updatedAt: Date;
  }>(
    `SELECT d.id, c.id AS "subjectId", c.first_name AS "subjectFirstName",
            c.last_name AS "subjectLastName", d.delegate_person_id AS "delegatePersonId",
            p.first_name AS "firstName", p.last_name AS "lastName",
            d.requested_by_account_id AS "requestedByAccountId",
            d.requested_at AS "requestedAt", d.updated_at AS "updatedAt"
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       JOIN persons p ON p.id = d.delegate_person_id
      WHERE (d.subject_person_id = $1 OR d.subject_person_id = ANY($2::uuid[]))
        AND ${openGuardianRequest({ link: "d", subject: "c", today: "$3", notBefore: "$4" })}
      ORDER BY d.requested_at, d.id`,
    [
      principal.personId,
      principal.guardianFor ?? [],
      finnishToday(now),
      openRequestsMadeAfter(now),
    ],
  );
  return rows
    .filter((row) =>
      delegationActions(principal, {
        type: "guardian",
        status: "requested",
        subjectPersonId: row.subjectId,
        delegatePersonId: row.delegatePersonId,
        requestedByAccountId: row.requestedByAccountId,
      }).includes("approve"),
    )
    .map((row) => ({
      id: row.id,
      version: version(row.updatedAt),
      subject: {
        id: row.subjectId,
        firstName: row.subjectFirstName,
        lastName: row.subjectLastName,
      },
      isAboutMe: row.subjectId === principal.personId,
      requester: { firstName: row.firstName, lastName: row.lastName },
      requestedAt: row.requestedAt.toISOString(),
      expiresAt: requestExpiresAt(row.requestedAt).toISOString(),
    }));
}
