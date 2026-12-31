// A person's links and open guardian requests in both directions, for Administrators
// (features/admin.md §4 getUser), and which delegations their change history covers (BR-ADM-014).
import { delegationActions, type AccountPrincipal, type DelegationType } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { version } from "../competitions/version.ts";
import { ageOn, finnishToday } from "../principal.ts";
import { finnishOrderSql } from "../search.ts";
import { effectiveDelegation } from "./effective.ts";
import { openGuardianRequest, openRequestsMadeAfter, requestExpiresAt } from "./open-requests.ts";

/** BR-ADM-025 facts for one or more caller and child pairs, loaded without reading names. */
export async function loadGuardianFamilyInvolvement(
  db: Tx,
  delegatePersonIds: readonly string[],
  subjectPersonIds: readonly string[],
  now: Date,
) {
  if (delegatePersonIds.length === 0 || subjectPersonIds.length === 0) return [];
  const { rows } = await db.query<{ delegatePersonId: string; subjectPersonId: string }>(
    `SELECT DISTINCT d.delegate_person_id AS "delegatePersonId",
                     d.subject_person_id AS "subjectPersonId"
       FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.delegate_person_id = ANY($1::uuid[]) AND d.subject_person_id = ANY($2::uuid[])
        AND d.type = 'guardian'
        AND (d.status = 'active' OR d.approved_at IS NOT NULL
             OR ${openGuardianRequest({ link: "d", subject: "c", today: "$3", notBefore: "$4" })})`,
    [delegatePersonIds, subjectPersonIds, finnishToday(now), openRequestsMadeAfter(now)],
  );
  return rows;
}

export interface AdministeredLink {
  readonly id: string;
  readonly type: DelegationType;
  /** `requested` gives no access (BR-ID-034). */
  readonly status: "requested" | "active";
  /** The other one: the delegate, or the one they act for. */
  readonly person: { readonly id: string; readonly firstName: string; readonly lastName: string };
  readonly requestedAt: string;
  /** The first day without access: a guardian's child turns 18. Null when nothing ends it. */
  readonly endsOn: string | null;
  /** Guardian links and open guardian requests only. */
  readonly version?: string;
  readonly canRemove?: boolean;
  readonly leavesChildWithoutSupport?: boolean;
  readonly pendingRequest?: {
    readonly approver: "administrator" | "child" | "guardian" | "child_or_guardian";
    readonly expiresAt: string;
  };
}

/** What counts now, whatever a job has or hasn't ended yet. */
export async function loadAdministeredLinks(
  db: Tx,
  principal: AccountPrincipal,
  personId: string,
  now: Date,
) {
  const today = finnishToday(now);
  const names = { link: "d", subject: "c", today: "$2" } as const;
  const { rows } = await db.query<{
    id: string;
    type: DelegationType;
    status: "requested" | "active";
    isSubject: boolean;
    otherId: string;
    firstName: string;
    lastName: string;
    requestedAt: Date;
    endsOn: string | null;
    updatedAt: Date;
    subjectPersonId: string;
    delegatePersonId: string;
    requestedByAccountId: string;
    birth: string | null;
    childAccountId: string | null;
    turns18At: Date | null;
    anotherGuardianCanSignIn: boolean;
  }>(
    `SELECT d.id, d.type, d.status, d.subject_person_id = $1 AS "isSubject",
            o.id AS "otherId", o.first_name AS "firstName", o.last_name AS "lastName",
            d.requested_at AS "requestedAt", d.updated_at AS "updatedAt",
            d.subject_person_id AS "subjectPersonId", d.delegate_person_id AS "delegatePersonId",
            d.requested_by_account_id AS "requestedByAccountId", c.date_of_birth::text AS birth,
            a.id AS "childAccountId",
            (c.date_of_birth + interval '18 years') AT TIME ZONE 'Europe/Helsinki' AS "turns18At",
            CASE WHEN d.type = 'guardian' THEN EXISTS (
              SELECT 1 FROM delegations g
              JOIN accounts ga ON ga.person_id = g.delegate_person_id AND ga.status = 'active'
              WHERE g.subject_person_id = d.subject_person_id AND g.id <> d.id
                AND (d.status <> 'requested' OR ga.id <> d.requested_by_account_id)
                AND ${effectiveDelegation("guardian", { ...names, link: "g" })}
            ) ELSE FALSE END AS "anotherGuardianCanSignIn",
            CASE WHEN d.type = 'guardian' AND d.status = 'active'
                 THEN (c.date_of_birth + interval '18 years')::date::text END AS "endsOn"
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       LEFT JOIN accounts a ON a.person_id = c.id AND a.status = 'active'
       JOIN persons o ON o.id = CASE WHEN d.subject_person_id = $1
                                     THEN d.delegate_person_id ELSE d.subject_person_id END
      WHERE (d.subject_person_id = $1 OR d.delegate_person_id = $1)
        AND (${effectiveDelegation("guardian", names)} OR ${effectiveDelegation("coach", names)}
             OR ${effectiveDelegation("trusted_helper", names)}
             OR ${openGuardianRequest({ ...names, notBefore: "$3" })})
      ORDER BY CASE d.status WHEN 'active' THEN 1 ELSE 2 END,
               CASE d.type WHEN 'guardian' THEN 1 WHEN 'coach' THEN 2 ELSE 3 END,
               ${finnishOrderSql("o.last_name")}, ${finnishOrderSql("o.first_name")}, d.id`,
    [personId, today, openRequestsMadeAfter(now)],
  );
  const childIds = rows
    .filter(({ type, status }) => type === "guardian" && status === "active")
    .map(({ subjectPersonId }) => subjectPersonId);
  const involved = new Set(
    (await loadGuardianFamilyInvolvement(db, [principal.personId], childIds, now)).map(
      ({ subjectPersonId }) => subjectPersonId,
    ),
  );
  const links = (isSubject: boolean): AdministeredLink[] =>
    rows
      .filter((row) => row.isSubject === isSubject)
      .map((row) => {
        const under13 = (ageOn(row.birth, today) ?? 0) < 13;
        const { childAccountId, requestedByAccountId, anotherGuardianCanSignIn } = row;
        const childDecides =
          !under13 && childAccountId !== null && childAccountId !== requestedByAccountId;
        const expiry = requestExpiresAt(row.requestedAt);
        return {
          id: row.id,
          type: row.type,
          status: row.status,
          person: { id: row.otherId, firstName: row.firstName, lastName: row.lastName },
          requestedAt: row.requestedAt.toISOString(),
          endsOn: row.endsOn,
          ...(row.type === "guardian"
            ? {
                version: version(row.updatedAt),
                canRemove:
                  row.status === "active" &&
                  delegationActions(principal, row, involved.has(row.subjectPersonId)).includes(
                    "revoke",
                  ),
                leavesChildWithoutSupport:
                  row.status === "active" &&
                  (under13 || childAccountId === null) &&
                  !anotherGuardianCanSignIn,
                ...(row.status === "requested" && {
                  pendingRequest: {
                    approver: childDecides
                      ? anotherGuardianCanSignIn
                        ? "child_or_guardian"
                        : "child"
                      : anotherGuardianCanSignIn
                        ? "guardian"
                        : "administrator",
                    expiresAt: (row.turns18At && row.turns18At < expiry
                      ? row.turns18At
                      : expiry
                    ).toISOString(),
                  },
                }),
              }
            : {}),
        };
      });
  return { delegates: links(true), actsFor: links(false) };
}

/** Every delegation in which the person is the subject, also the ended ones, with its delegate. */
export async function loadDelegationsAbout(db: Tx, personId: string) {
  const { rows } = await db.query<{
    id: string;
    type: DelegationType;
    delegateId: string;
    firstName: string;
    lastName: string;
  }>(
    `SELECT d.id, d.type, p.id AS "delegateId", p.first_name AS "firstName",
            p.last_name AS "lastName"
       FROM delegations d JOIN persons p ON p.id = d.delegate_person_id
      WHERE d.subject_person_id = $1`,
    [personId],
  );
  return rows.map(({ id, type, delegateId, firstName, lastName }) => ({
    id,
    type,
    delegate: { id: delegateId, firstName, lastName },
  }));
}
