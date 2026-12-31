// What the notifications about guardian links and requests need to know (notifications/guardian-links.ts).
// Ended links are read here on purpose: a notice about an end finds its people from the ended
// link, also when it is sent later. Nobody gets any other right from them.
import {
  guardianApprovalMethod,
  type ApprovalMethod,
  type FederationRoleId,
} from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { ageOn } from "../principal.ts";
import { loadGuardianFamilyInvolvement } from "./administered-links.ts";
import { effectiveDelegation, loadGuardianLinks } from "./effective.ts";
import { requestExpiresAt } from "./open-requests.ts";
import { loadWaitingGuardianRequests } from "./waiting-guardian-requests.ts";

export interface GuardianLink {
  readonly id: string;
  readonly status: "requested" | "active" | "rejected" | "revoked" | "expired";
  readonly endReason: string | null;
  /** It has been a link, and not only a request. */
  readonly approved: boolean;
  /** It gives a guardian's rights today. */
  readonly effective: boolean;
  /** By the exact date of birth today. An unknown one counts as a minor. */
  readonly childIsMinor: boolean;
  readonly childId: string;
  readonly guardianId: string;
  readonly requestedByAccountId: string;
  readonly requestedAt: Date;
}

/** The guardian links and requests with these IDs, in any status. Other types are left out. */
export async function loadGuardianLinksById(
  tx: Tx,
  ids: readonly string[],
  today: string,
): Promise<GuardianLink[]> {
  const { rows } = await tx.query<
    Omit<GuardianLink, "childIsMinor"> & { birth: string | null } & Record<string, unknown>
  >(
    `SELECT d.id, d.status, d.end_reason AS "endReason", d.approved_at IS NOT NULL AS approved,
            ${effectiveDelegation("guardian", { link: "d", subject: "c", today: "$2" })} AS effective,
            c.date_of_birth::text AS birth, d.subject_person_id AS "childId",
            d.delegate_person_id AS "guardianId",
            d.requested_by_account_id AS "requestedByAccountId", d.requested_at AS "requestedAt"
       FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.id = ANY($1::uuid[]) AND d.type = 'guardian'
      ORDER BY d.id`,
    [ids, today],
  );
  return rows.map(({ birth, ...link }) => ({
    ...link,
    childIsMinor: (ageOn(birth, today) ?? 0) < 18,
  }));
}

/**
 * Who is told of an open request: family members who may approve it, or Administrators
 * who may approve it when it waits for one (BR-NTF-014).
 */
export async function loadApprovers(
  tx: Tx,
  request: GuardianLink,
  today: string,
  now: Date,
): Promise<{ accountId: string; method: ApprovalMethod }[]> {
  const { childId, guardianId, requestedByAccountId } = request;
  if (
    request.status !== "requested" ||
    !request.childIsMinor ||
    requestExpiresAt(request.requestedAt).getTime() <= now.getTime()
  )
    return [];

  const waits = (await loadWaitingGuardianRequests(tx, now, request.id)).length > 0;
  const guardianIds = (await loadGuardianLinks(tx, [childId], today)).map(
    (link) => link.guardianId,
  );
  const { rows } = await tx.query<{
    account_id: string;
    person_id: string;
    birth: string | null;
    administrator: boolean;
  }>(
    `SELECT a.id AS account_id, a.person_id, p.date_of_birth::text AS birth,
            EXISTS (SELECT 1 FROM federation_roles f
                     WHERE f.account_id = a.id AND f.role = 'administrator') AS administrator
       FROM accounts a JOIN persons p ON p.id = a.person_id
      WHERE a.status = 'active'
        AND (a.person_id = ANY($1::uuid[])
             OR ($2 AND a.id IN (SELECT account_id FROM federation_roles WHERE role = 'administrator')))
      ORDER BY a.id`,
    [[childId, ...guardianIds], waits],
  );
  const involved = new Set(
    (
      await loadGuardianFamilyInvolvement(
        tx,
        waits
          ? rows.filter(({ administrator }) => administrator).map(({ person_id }) => person_id)
          : [],
        [childId],
        now,
      )
    ).map(({ delegatePersonId }) => delegatePersonId),
  );
  return rows.flatMap((row) => {
    const federationRoles: FederationRoleId[] = row.administrator ? ["administrator"] : [];
    const method = guardianApprovalMethod(
      {
        kind: "account",
        accountId: row.account_id,
        personId: row.person_id,
        age: ageOn(row.birth, today),
        referee: false,
        federationRoles,
        competitionRoles: [],
        clubRoles: [],
        guardianFor: guardianIds.includes(row.person_id) ? [childId] : [],
      },
      {
        type: "guardian",
        subjectPersonId: childId,
        delegatePersonId: guardianId,
        requestedByAccountId,
      },
      waits ? involved.has(row.person_id) : undefined,
    );
    return method ? [{ accountId: row.account_id, method }] : [];
  });
}

export interface GuardianLinkNames {
  readonly status: GuardianLink["status"];
  readonly endReason: string | null;
  readonly guardian: string;
  readonly child: { readonly first: string; readonly full: string };
  /** What the requester typed. Null once it has been cleared (BR-ID-031). */
  readonly typedName: string | null;
}

/** The names for the texts. A text for the requester uses only `typedName` (BR-ID-031). */
export async function loadGuardianLinkNames(tx: Tx, id: string | undefined) {
  const {
    rows: [row],
  } = await tx.query<{
    status: GuardianLink["status"];
    end_reason: string | null;
    guardian: string;
    first: string;
    full: string;
    typed: string | null;
  }>(
    `SELECT d.status, d.end_reason, g.first_name || ' ' || g.last_name AS guardian,
            c.first_name AS first, c.first_name || ' ' || c.last_name AS "full",
            d.requested_first_name || ' ' || d.requested_last_name AS typed
       FROM delegations d
       JOIN persons c ON c.id = d.subject_person_id
       JOIN persons g ON g.id = d.delegate_person_id
      WHERE d.id = $1 AND d.type = 'guardian'`,
    [id],
  );
  if (!row) throw new Error("Guardian link not found");
  const names: GuardianLinkNames = {
    status: row.status,
    endReason: row.end_reason,
    guardian: row.guardian,
    child: { first: row.first, full: row.full },
    typedName: row.typed,
  };
  return names;
}

/**
 * Whether the address is that of an account of somebody who is or has been the person's guardian
 * (BR-ID-043).
 */
export async function belongsToFormerGuardian(tx: Tx, personId: string, address: string) {
  const { rows } = await tx.query(
    `SELECT 1 FROM delegations d
       JOIN accounts a ON a.person_id = d.delegate_person_id
       JOIN local_identities i ON i.id = a.local_subject
      WHERE d.subject_person_id = $1 AND d.type = 'guardian' AND d.approved_at IS NOT NULL
        AND lower(i.email) = lower($2)
      LIMIT 1`,
    [personId, address],
  );
  return rows.length > 0;
}
