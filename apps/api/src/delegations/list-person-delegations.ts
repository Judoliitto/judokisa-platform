// `listPersonDelegations`: "Who can act for me" (features/delegations.md BR-ID-047). Names only:
// no contact details, birth dates, or person or account IDs of the others (BR-ID-048). What the
// caller may do to each row comes from the authorization layer.
import {
  authorize,
  delegationActions,
  isAdministratorOver,
  type AccountPrincipal,
} from "@judokisa/authz";
import type { DelegationType } from "@judokisa/authz";
import { version } from "../competitions/version.ts";
import { finnishToday } from "../principal.ts";
import { problem } from "../problem.ts";
import { IN_CLUB_SCOPE } from "../registration/access.ts";
import type { Database } from "../route.ts";
import { finnishOrderSql } from "../search.ts";
import { loadGuardianFamilyInvolvement } from "./administered-links.ts";
import { loadPendingInvitations } from "./claim-invitation.ts";
import { effectiveDelegation } from "./effective.ts";
import { openGuardianRequest, openRequestsMadeAfter, requestExpiresAt } from "./open-requests.ts";

interface LinkRow {
  readonly id: string;
  readonly type: DelegationType;
  readonly delegatePersonId: string;
  readonly requestedByAccountId: string;
  readonly requestedAt: Date;
  readonly updatedAt: Date;
  readonly firstName: string;
  readonly lastName: string;
}

const LINK_COLUMNS = `d.id, d.type, d.delegate_person_id AS "delegatePersonId",
  d.requested_by_account_id AS "requestedByAccountId", d.requested_at AS "requestedAt",
  d.updated_at AS "updatedAt", p.first_name AS "firstName", p.last_name AS "lastName"`;

const byName = (alias: string) =>
  `${finnishOrderSql(`${alias}.last_name`)}, ${finnishOrderSql(`${alias}.first_name`)}`;

export async function listPersonDelegations(
  db: Database,
  principal: AccountPrincipal,
  personId: string,
  now: Date,
) {
  const today = finnishToday(now);
  const {
    rows: [person],
  } = await db.query<{ id: string; firstName: string; lastName: string }>(
    `SELECT id, first_name AS "firstName", last_name AS "lastName" FROM persons WHERE id = $1`,
    [personId],
  );
  if (!person) throw problem(404, "not_found");

  const names = { link: "d", subject: "c", today: "$2" } as const;
  const links = await db.query<LinkRow>(
    `SELECT ${LINK_COLUMNS}
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       JOIN persons p ON p.id = d.delegate_person_id
      WHERE d.subject_person_id = $1
        AND (${effectiveDelegation("guardian", names)} OR ${effectiveDelegation("coach", names)}
             OR ${effectiveDelegation("trusted_helper", names)})
      ORDER BY CASE d.type WHEN 'guardian' THEN 1 WHEN 'coach' THEN 2 ELSE 3 END,
               ${byName("p")}, d.id`,
    [personId, today],
  );
  const requests = await db.query<LinkRow>(
    `SELECT ${LINK_COLUMNS}
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       JOIN persons p ON p.id = d.delegate_person_id
      WHERE d.subject_person_id = $1
        AND ${openGuardianRequest({ ...names, notBefore: "$3" })}
      ORDER BY d.requested_at, d.id`,
    [personId, today, openRequestsMadeAfter(now)],
  );
  const familyInvolved = isAdministratorOver(principal, personId)
    ? (await loadGuardianFamilyInvolvement(db, [principal.personId], [personId], now)).length > 0
    : undefined;
  const actionsOn = (row: LinkRow, status: "requested" | "active") =>
    delegationActions(principal, { ...row, status, subjectPersonId: personId }, familyInvolved);

  const isMe = principal.personId === personId;
  const invitation = (await loadPendingInvitations(db, [personId], now)).get(personId);
  const mayInvite = authorize(principal, "claim_invitation.create", {
    personIds: [personId],
  }).allowed;

  return {
    person,
    isMe,
    managedByGuardian: isMe && (principal.age ?? 0) < 13,
    delegates: links.rows.map((row) => {
      const own = row.delegatePersonId === principal.personId;
      const actions = actionsOn(row, "active");
      return {
        id: row.id,
        version: version(row.updatedAt),
        type: row.type,
        name: { firstName: row.firstName, lastName: row.lastName },
        isMe: own,
        actions,
        noActionReason:
          row.type === "guardian" && !own && actions.length === 0 ? "administrator_only" : null,
      };
    }),
    ...(await loadClubs(db, personId)),
    requests: requests.rows.map((row) => ({
      id: row.id,
      version: version(row.updatedAt),
      type: row.type,
      requester: { firstName: row.firstName, lastName: row.lastName },
      requestedAt: row.requestedAt.toISOString(),
      expiresAt: requestExpiresAt(row.requestedAt).toISOString(),
      // The requester cancels in their own list; this operation offers no such action.
      actions: actionsOn(row, "requested").filter((action) => action !== "cancel"),
    })),
    claimInvitation: invitation
      ? {
          id: invitation.id,
          expiresAt: invitation.expiresAt.toISOString(),
          actions: mayInvite ? ["revoke"] : [],
        }
      : null,
  };
}

/** The clubs whose representatives can act for the person, and the blocked ones. */
async function loadClubs(db: Database, personId: string) {
  const members = await db.query<{
    id: string;
    name: string;
    firstName: string | null;
    lastName: string | null;
  }>(
    `SELECT c.id, c.display_name AS name, p.first_name AS "firstName", p.last_name AS "lastName"
       FROM club_memberships m
       JOIN clubs c ON c.id = m.club_id
       LEFT JOIN club_memberships r
         ON r.club_id = c.id AND r.representative AND r.status = 'confirmed'
       LEFT JOIN persons p ON p.id = r.person_id
      WHERE m.person_id = $1 AND ${IN_CLUB_SCOPE}
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id, ${byName("p")}, p.id`,
    [personId],
  );
  const blocked = await db.query<{ id: string; name: string }>(
    `SELECT c.id, c.display_name AS name
       FROM person_club_blocks b JOIN clubs c ON c.id = b.club_id
      WHERE b.person_id = $1
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
    [personId],
  );
  return {
    clubs: [...Map.groupBy(members.rows, ({ id }) => id)].map(([id, rows]) => ({
      club: { id, name: rows[0]?.name },
      representatives: rows.flatMap(({ firstName, lastName }) =>
        firstName === null || lastName === null ? [] : [{ firstName, lastName }],
      ),
    })),
    blockedClubs: blocked.rows,
  };
}
