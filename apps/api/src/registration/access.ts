// Who may register whom (features/registration.md BR-REG-001). This file loads the facts of the
// persons to register; the authorization layer decides (hard rule 1).
import { authorize, type ActionId, type Principal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";

/**
 * SQL condition: the membership `m` puts its person in the club's scope, i.e. it is confirmed
 * and the person has not blocked that club's representatives (BR-AUTH-006).
 */
export const IN_CLUB_SCOPE = `m.status = 'confirmed' AND NOT EXISTS (
  SELECT 1 FROM person_club_blocks b WHERE b.person_id = m.person_id AND b.club_id = m.club_id)`;

/** A person as the authorization layer sees them when registered. */
export interface RegistrantFacts {
  readonly personId: string;
  /** The clubs whose representatives may act for them. */
  readonly clubIds: readonly string[];
}

/** The facts of the persons that exist, by person ID. Reads only: a pool works as `db` too. */
export async function loadRegistrants(
  db: Tx,
  personIds: readonly string[],
): Promise<Map<string, RegistrantFacts>> {
  const { rows } = await db.query<{ personId: string; clubId: string | null }>(
    `SELECT p.id AS "personId", m.club_id AS "clubId"
       FROM persons p
       LEFT JOIN club_memberships m ON m.person_id = p.id AND ${IN_CLUB_SCOPE}
      WHERE p.id = ANY($1::uuid[])`,
    [personIds],
  );
  const byPerson = Map.groupBy(rows, ({ personId }) => personId);
  return new Map(
    [...byPerson].map(([personId, memberships]) => [
      personId,
      { personId, clubIds: memberships.flatMap(({ clubId }) => (clubId ? [clubId] : [])) },
    ]),
  );
}

/** `registeredBy.via`. Coaches and trusted helpers get values once their links give rights (Q135). */
export type RegisteredVia = "self" | "guardian" | "club_representative" | "staff";

/**
 * How the caller may register the person in the competition (or, with `registration.edit`, change
 * their entry there), or null when they may not. The most
 * personal relationship wins when several apply (Q117).
 */
export function registeredVia(
  principal: Principal,
  competitionId: string,
  { personId, clubIds }: RegistrantFacts,
  action: Extract<ActionId, "registration.create" | "registration.edit"> = "registration.create",
): RegisteredVia | null {
  const facts = { competitionId, personIds: [personId], clubIds };
  if (principal.kind !== "account" || !authorize(principal, action, facts).allowed) return null;
  if (personId === principal.personId) return "self";
  if (principal.guardianFor?.includes(personId)) return "guardian";
  if (principal.clubRoles.some(({ clubId }) => clubIds.includes(clubId)))
    return "club_representative";
  return "staff";
}
