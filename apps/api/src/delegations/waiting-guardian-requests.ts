// BR-ADM-019/021/022: derive waiting requests from the current family and account state.
import { guardianApprovalMethod, type AccountPrincipal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { version } from "../competitions/version.ts";
import { finnishToday } from "../principal.ts";
import type { Database } from "../route.ts";
import { loadGuardianFamilyInvolvement } from "./administered-links.ts";
import { effectiveDelegation } from "./effective.ts";
import { openGuardianRequest, openRequestsMadeAfter, requestExpiresAt } from "./open-requests.ts";

interface WaitingRequestRow {
  id: string;
  subjectPersonId: string;
  delegatePersonId: string;
  requestedByAccountId: string;
  requestedAt: Date;
  turns18At: Date | null;
  updatedAt: Date;
  under13: boolean;
  hasGuardian: boolean;
}

/** Requests only an Administrator could approve now. The delivery path can check a single ID. */
export async function loadWaitingGuardianRequests(
  db: Tx,
  now: Date,
  requestId: string | null = null,
) {
  const { rows } = await db.query<WaitingRequestRow & Record<string, unknown>>(
    `WITH open_requests AS (
       SELECT d.id, d.subject_person_id, d.delegate_person_id, d.requested_by_account_id,
              d.requested_at, d.updated_at,
              (c.date_of_birth IS NULL OR c.date_of_birth + interval '13 years' > $1::date) AS under13,
              (c.date_of_birth + interval '18 years') AT TIME ZONE 'Europe/Helsinki' AS turns_18_at
         FROM delegations d JOIN persons c ON c.id = d.subject_person_id
        WHERE ${openGuardianRequest({ link: "d", subject: "c", today: "$1", notBefore: "$2" })}
          AND ($3::uuid IS NULL OR d.id = $3)
     ), guardians AS (
       SELECT g.subject_person_id, bool_or(a.id IS NOT NULL) AS has_active_guardian
         FROM delegations g
         JOIN (SELECT DISTINCT subject_person_id FROM open_requests) r
           ON r.subject_person_id = g.subject_person_id
         JOIN persons c ON c.id = g.subject_person_id
         LEFT JOIN accounts a ON a.person_id = g.delegate_person_id AND a.status = 'active'
        WHERE ${effectiveDelegation("guardian", { link: "g", subject: "c", today: "$1" })}
        GROUP BY g.subject_person_id
     )
     SELECT r.id, r.subject_person_id AS "subjectPersonId", r.delegate_person_id AS "delegatePersonId",
            r.requested_by_account_id AS "requestedByAccountId", r.requested_at AS "requestedAt",
            r.turns_18_at AS "turns18At", r.updated_at AS "updatedAt", r.under13,
            (g.subject_person_id IS NOT NULL) AS "hasGuardian"
       FROM open_requests r
       LEFT JOIN accounts a ON a.person_id = r.subject_person_id AND a.status = 'active'
       LEFT JOIN guardians g ON g.subject_person_id = r.subject_person_id
      WHERE (r.under13 OR a.id IS NULL) AND NOT COALESCE(g.has_active_guardian, false)`,
    [finnishToday(now), openRequestsMadeAfter(now), requestId],
  );
  return rows;
}

async function requestsFor(db: Database, principal: AccountPrincipal, now: Date) {
  const requests = await loadWaitingGuardianRequests(db, now);
  const involvement = await loadGuardianFamilyInvolvement(
    db,
    [principal.personId],
    [...new Set(requests.map(({ subjectPersonId }) => subjectPersonId))],
    now,
  );
  const involved = new Set(involvement.map(({ subjectPersonId }) => subjectPersonId));
  return requests.filter(
    (row) =>
      guardianApprovalMethod(
        principal,
        { ...row, type: "guardian" },
        involved.has(row.subjectPersonId),
      ) === "administrator",
  );
}

export async function getAdminTasks(db: Database, principal: AccountPrincipal, now: Date) {
  const count = (await requestsFor(db, principal, now)).length;
  return { items: count ? [{ kind: "guardian_request" as const, count }] : [] };
}

interface PersonName {
  id: string;
  firstName: string;
  lastName: string;
}

interface RequestPeople {
  subject: PersonName & { birthYear: number | null; clubName: string | null };
  requester: PersonName;
}

async function loadRequestPeople(db: Database, requestIds: string[]) {
  if (requestIds.length === 0) return new Map<string, RequestPeople>();
  const { rows } = await db.query<{
    id: string;
    subjectId: string;
    subjectFirstName: string;
    subjectLastName: string;
    requesterId: string;
    requesterFirstName: string;
    requesterLastName: string;
    birthYear: number | null;
    clubName: string | null;
  }>(
    `SELECT d.id, c.id AS "subjectId", c.first_name AS "subjectFirstName",
            c.last_name AS "subjectLastName", p.id AS "requesterId",
            p.first_name AS "requesterFirstName", p.last_name AS "requesterLastName",
            EXTRACT(YEAR FROM c.date_of_birth)::integer AS "birthYear", min(cl.display_name) AS "clubName"
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       JOIN persons p ON p.id = d.delegate_person_id
       LEFT JOIN club_memberships m ON m.person_id = c.id AND m.status = 'confirmed'
       LEFT JOIN clubs cl ON cl.id = m.club_id
      WHERE d.id = ANY($1::uuid[])
      GROUP BY d.id, c.id, p.id`,
    [requestIds],
  );
  return new Map<string, RequestPeople>(
    rows.map((row) => [
      row.id,
      {
        subject: {
          id: row.subjectId,
          firstName: row.subjectFirstName,
          lastName: row.subjectLastName,
          birthYear: row.birthYear,
          clubName: row.clubName,
        },
        requester: {
          id: row.requesterId,
          firstName: row.requesterFirstName,
          lastName: row.requesterLastName,
        },
      },
    ]),
  );
}

export interface GuardianRequestKey {
  readonly expiresAt: string;
  readonly id: string;
}

const PAGE_SIZE = 50;

function compare(left: GuardianRequestKey, right: GuardianRequestKey) {
  return left.expiresAt.localeCompare(right.expiresAt) || left.id.localeCompare(right.id);
}

export async function listAdminGuardianRequests(
  db: Database,
  principal: AccountPrincipal,
  now: Date,
  after: GuardianRequestKey | null,
) {
  const requests = (await requestsFor(db, principal, now))
    .map((row) => {
      const after30Days = requestExpiresAt(row.requestedAt);
      const expiresAt =
        row.turns18At !== null && row.turns18At < after30Days ? row.turns18At : after30Days;
      return { ...row, expiresAt: expiresAt.toISOString() };
    })
    .filter((row) => after === null || compare(row, after) > 0)
    .sort(compare)
    .slice(0, PAGE_SIZE + 1);
  const page = requests.slice(0, PAGE_SIZE);
  const people = await loadRequestPeople(
    db,
    page.map(({ id }) => id),
  );
  const items = page.flatMap((row) => {
    const names = people.get(row.id);
    return names
      ? [
          {
            id: row.id,
            version: version(row.updatedAt),
            ...names,
            requestedAt: row.requestedAt.toISOString(),
            expiresAt: row.expiresAt,
            reason: {
              child: row.under13 ? ("under_13" as const) : ("no_active_account" as const),
              guardian: row.hasGuardian
                ? ("no_active_guardian" as const)
                : ("no_guardian" as const),
            },
          },
        ]
      : [];
  });
  const last = requests.length > PAGE_SIZE ? page.at(-1) : undefined;
  return { items, next: last === undefined ? null : { expiresAt: last.expiresAt, id: last.id } };
}
