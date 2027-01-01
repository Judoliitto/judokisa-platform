// BR-ADM-019/021/022/029: group open requests using the current family and account state.
import { guardianApprovalMethod, type AccountPrincipal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { version } from "../competitions/version.ts";
import { ageOn, finnishToday } from "../principal.ts";
import type { Database } from "../route.ts";
import { loadGuardianFamilyInvolvement } from "./administered-links.ts";
import { effectiveDelegation } from "./effective.ts";
import { openGuardianRequest, openRequestsMadeAfter, requestExpiresAt } from "./open-requests.ts";

interface RequestFacts {
  id: string;
  subjectPersonId: string;
  delegatePersonId: string;
  requestedByAccountId: string;
  requestedAt: Date;
  turns18At: Date | null;
  updatedAt: Date;
}

interface RequestFamilyRow extends RequestFacts {
  birth: string | null;
  childAccountId: string | null;
  guardianId: string | null;
  guardianAccountId: string | null;
}

interface OpenRequest extends RequestFacts {
  under13: boolean;
  hasGuardian: boolean;
  approverIds: Set<string>;
}

export type GuardianRequestGroup = "administrator" | "family";

async function loadOpenRequests(db: Tx, now: Date, requestId: string | null = null) {
  const today = finnishToday(now);
  const { rows } = await db.query<RequestFamilyRow & Record<string, unknown>>(
    `WITH open_requests AS (
       SELECT d.id, d.subject_person_id, d.delegate_person_id, d.requested_by_account_id,
              d.requested_at, d.updated_at, c.date_of_birth,
              (c.date_of_birth + interval '18 years') AT TIME ZONE 'Europe/Helsinki' AS turns_18_at
         FROM delegations d JOIN persons c ON c.id = d.subject_person_id
        WHERE ${openGuardianRequest({ link: "d", subject: "c", today: "$1", notBefore: "$2" })}
          AND ($3::uuid IS NULL OR d.id = $3)
     ), guardians AS (
       SELECT g.subject_person_id, g.delegate_person_id, a.id AS account_id
         FROM delegations g
         JOIN (SELECT DISTINCT subject_person_id FROM open_requests) r
           ON r.subject_person_id = g.subject_person_id
         JOIN persons c ON c.id = g.subject_person_id
         LEFT JOIN accounts a ON a.person_id = g.delegate_person_id AND a.status = 'active'
        WHERE ${effectiveDelegation("guardian", { link: "g", subject: "c", today: "$1" })}
     )
     SELECT r.id, r.subject_person_id AS "subjectPersonId", r.delegate_person_id AS "delegatePersonId",
            r.requested_by_account_id AS "requestedByAccountId", r.requested_at AS "requestedAt",
            r.turns_18_at AS "turns18At", r.updated_at AS "updatedAt", r.date_of_birth::text AS birth,
            a.id AS "childAccountId", g.delegate_person_id AS "guardianId",
            g.account_id AS "guardianAccountId"
       FROM open_requests r
       LEFT JOIN accounts a ON a.person_id = r.subject_person_id AND a.status = 'active'
       LEFT JOIN guardians g ON g.subject_person_id = r.subject_person_id`,
    [today, openRequestsMadeAfter(now), requestId],
  );
  const requests = new Map<string, OpenRequest>();
  for (const { birth, childAccountId, guardianId, guardianAccountId, ...facts } of rows) {
    const age = ageOn(birth, today);
    let request = requests.get(facts.id);
    if (!request) {
      request = { ...facts, under13: (age ?? 0) < 13, hasGuardian: false, approverIds: new Set() };
      requests.set(facts.id, request);
      if (
        childAccountId &&
        mayApproveAsFamily(childAccountId, facts.subjectPersonId, age, [], facts)
      )
        request.approverIds.add(facts.subjectPersonId);
    }
    if (guardianId) {
      request.hasGuardian = true;
      if (
        guardianAccountId &&
        mayApproveAsFamily(guardianAccountId, guardianId, null, [facts.subjectPersonId], facts)
      )
        request.approverIds.add(guardianId);
    }
  }
  return [...requests.values()];
}

function mayApproveAsFamily(
  accountId: string,
  personId: string,
  age: number | null,
  guardianFor: string[],
  request: RequestFacts,
) {
  return (
    guardianApprovalMethod(
      {
        kind: "account",
        accountId,
        personId,
        age,
        guardianFor,
        referee: false,
        federationRoles: [],
        competitionRoles: [],
        clubRoles: [],
      },
      { ...request, type: "guardian" },
    ) !== null
  );
}

function waitsFor(row: OpenRequest): GuardianRequestGroup {
  return row.approverIds.size ? "family" : "administrator";
}

/** Requests only an Administrator could approve now. The delivery path can check a single ID. */
export async function loadWaitingGuardianRequests(
  db: Tx,
  now: Date,
  requestId: string | null = null,
) {
  return (await loadOpenRequests(db, now, requestId)).filter(
    (row) => waitsFor(row) === "administrator",
  );
}

async function requestsFor(
  db: Database,
  principal: AccountPrincipal,
  now: Date,
  group: GuardianRequestGroup,
) {
  const requests = (await loadOpenRequests(db, now)).filter((row) => waitsFor(row) === group);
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
  const count = (await requestsFor(db, principal, now, "administrator")).length;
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

async function loadApproverNames(db: Database, personIds: string[]) {
  if (personIds.length === 0) return new Map<string, Omit<PersonName, "id">>();
  const { rows } = await db.query<PersonName & Record<string, unknown>>(
    `SELECT id, first_name AS "firstName", last_name AS "lastName"
       FROM persons WHERE id = ANY($1::uuid[])`,
    [personIds],
  );
  return new Map(rows.map(({ id, ...name }) => [id, name]));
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
  group: GuardianRequestGroup,
) {
  const requests = (await requestsFor(db, principal, now, group))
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
  const approverNames = await loadApproverNames(db, [
    ...new Set(page.flatMap((row) => [...row.approverIds])),
  ]);
  const items = page
    .map((row) => {
      const names = people.get(row.id);
      if (!names) return null;
      const details = {
        id: row.id,
        version: version(row.updatedAt),
        ...names,
        requestedAt: row.requestedAt.toISOString(),
        expiresAt: row.expiresAt,
      };
      if (group === "family") {
        const familyApprovers = [...row.approverIds].sort().flatMap((id) => {
          const name = approverNames.get(id);
          return name ? [name] : [];
        });
        return familyApprovers.length ? { ...details, familyApprovers } : null;
      }
      return {
        ...details,
        reason: {
          child: row.under13 ? ("under_13" as const) : ("no_active_account" as const),
          guardian: row.hasGuardian ? ("no_active_guardian" as const) : ("no_guardian" as const),
        },
      };
    })
    .filter((row) => row !== null);
  const last = requests.length > PAGE_SIZE ? page.at(-1) : undefined;
  return { items, next: last === undefined ? null : { expiresAt: last.expiresAt, id: last.id } };
}
