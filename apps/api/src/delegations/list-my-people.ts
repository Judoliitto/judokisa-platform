// `listMyPeople`: the caller, the persons they act for, and their own guardian requests
// (features/delegations.md §4). Only guardian links: coach and trusted helper links give
// nothing yet (Q135).
import {
  authorize,
  canViewContact,
  delegationActions,
  type AccountPrincipal,
} from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { version } from "../competitions/version.ts";
import { finnishToday } from "../principal.ts";
import type { Database } from "../route.ts";
import { finnishOrderSql } from "../search.ts";
import { loadPendingInvitations, type PendingInvitation } from "./claim-invitation.ts";
import { effectiveDelegation } from "./effective.ts";
import { loadFamilyPersons } from "./family-person.ts";
import { requestExpiresAt } from "./open-requests.ts";

/** How long a rejected or expired request stays in the requester's own list. */
const SHOWN_AFTER_END_MS = 30 * 24 * 60 * 60 * 1000;

export async function listMyPeople(db: Database, principal: AccountPrincipal, now: Date) {
  const me = await loadFamilyPersons(db, [principal.personId]);
  return {
    me: me.get(principal.personId),
    people: await loadPeople(db, principal, now),
    requests: await loadOwnRequests(db, principal, now),
    canAddChild: (principal.age ?? 0) >= 18,
  };
}

/**
 * The children whose effective guardian the caller is. With `onlyId`, the child of that link alone,
 * also when it was made after the caller's rights were loaded (`addChild`).
 */
export async function loadPeople(
  db: Tx,
  caller: AccountPrincipal,
  now: Date,
  onlyId: string | null = null,
) {
  const links = await db.query<{
    id: string;
    childId: string;
    requestedByAccountId: string;
    updatedAt: Date;
    accountId: string | null;
    accountEmail: string | null;
  }>(
    `SELECT d.id, c.id AS "childId", d.requested_by_account_id AS "requestedByAccountId",
            d.updated_at AS "updatedAt", a.id AS "accountId", i.email AS "accountEmail"
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       LEFT JOIN accounts a ON a.person_id = c.id
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE d.delegate_person_id = $1
        AND ${effectiveDelegation("guardian", { link: "d", subject: "c", today: "$2" })}
        AND ($3::uuid IS NULL OR d.id = $3)
      ORDER BY ${finnishOrderSql("c.last_name")}, ${finnishOrderSql("c.first_name")}, c.id`,
    [caller.personId, finnishToday(now), onlyId],
  );
  const childIds = links.rows.map(({ childId }) => childId);
  // The query above has just found these links effective.
  const principal = { ...caller, guardianFor: childIds };
  const persons = await loadFamilyPersons(db, childIds);
  const invitable = childIds.filter(
    (childId) => authorize(principal, "claim_invitation.create", { personIds: [childId] }).allowed,
  );
  const invitations = await loadPendingInvitations(db, invitable, now);

  return links.rows.map((link) => {
    const mayInvite = invitable.includes(link.childId);
    const invitation = invitations.get(link.childId);
    const actions: string[] = [
      ...delegationActions(principal, {
        type: "guardian",
        status: "active",
        subjectPersonId: link.childId,
        delegatePersonId: principal.personId,
        requestedByAccountId: link.requestedByAccountId,
      }),
    ];
    if (mayInvite && !link.accountId) actions.push("invite_to_own_login");
    if (invitation) actions.push("revoke_invitation");
    return {
      person: persons.get(link.childId),
      relationship: "guardian",
      delegationId: link.id,
      delegationVersion: version(link.updatedAt),
      hasAccount: link.accountId !== null,
      ...(canViewContact(principal, link.childId) ? { accountEmail: link.accountEmail } : {}),
      ...(mayInvite ? { claimInvitation: invitationBody(invitation) } : {}),
      actions,
    };
  });
}

function invitationBody(invitation: PendingInvitation | undefined) {
  if (!invitation) return null;
  const { id, email, createdAt, expiresAt } = invitation;
  return { id, email, createdAt: createdAt.toISOString(), expiresAt: expiresAt.toISOString() };
}

/**
 * The caller's pending requests, and those rejected or expired in the last 30 days, newest first.
 * Only what the caller typed and when: nothing of the matched person, and nobody who decides or
 * decided (BR-ID-031). A request that a newer one or an active link replaces is left out.
 */
export async function loadOwnRequests(db: Tx, principal: AccountPrincipal, now: Date) {
  const { rows } = await db.query<{
    id: string;
    status: "requested" | "rejected";
    endReason: string | null;
    firstName: string;
    lastName: string;
    requestedAt: Date;
    endedAt: Date | null;
    updatedAt: Date;
    adultAt: Date | null;
  }>(
    `SELECT d.id, d.status, d.end_reason AS "endReason",
            d.requested_first_name AS "firstName", d.requested_last_name AS "lastName",
            d.requested_at AS "requestedAt", d.ended_at AS "endedAt",
            d.updated_at AS "updatedAt",
            (c.date_of_birth + interval '18 years') AT TIME ZONE 'Europe/Helsinki' AS "adultAt"
       FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.delegate_person_id = $1 AND d.requested_by_account_id = $2
        AND d.type = 'guardian' AND d.status IN ('requested', 'rejected')
        AND d.requested_first_name IS NOT NULL AND d.requested_last_name IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM delegations n
           WHERE n.delegate_person_id = d.delegate_person_id
             AND n.subject_person_id = d.subject_person_id
             AND n.type = 'guardian' AND n.id <> d.id
             AND (n.status = 'active' OR n.requested_at > d.requested_at))
      ORDER BY d.requested_at DESC, d.id DESC`,
    [principal.personId, principal.accountId],
  );
  return rows.flatMap((row) => {
    const expiresAt = requestExpiresAt(row.requestedAt);
    // When nobody can decide it any more, whether or not a job has ended it.
    const lapsedAt = row.adultAt && row.adultAt < expiresAt ? row.adultAt : expiresAt;
    let state: "pending" | "rejected" | "expired" = "pending";
    let endedAt: Date | null = null;
    if (row.status === "rejected" && row.endReason === "rejected") {
      state = "rejected";
      endedAt = row.endedAt;
    } else if (row.status === "rejected" || lapsedAt <= now) {
      state = "expired";
      endedAt = row.endedAt && row.endedAt < lapsedAt ? row.endedAt : lapsedAt;
    }
    if (endedAt && now.getTime() - endedAt.getTime() >= SHOWN_AFTER_END_MS) return [];
    return [
      {
        id: row.id,
        version: version(row.updatedAt),
        firstName: row.firstName,
        lastName: row.lastName,
        state,
        requestedAt: row.requestedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        endedAt: endedAt?.toISOString() ?? null,
        canCancel: state === "pending",
      },
    ];
  });
}
