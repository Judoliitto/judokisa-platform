// getUser (features/admin.md §4): everything an Administrator's page of one person shows. Who
// opened it is recorded by the route (BR-ADM-004).
import type { AccountPrincipal, FederationRoleId } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { invitationState, loadClaimInvitation } from "../accounts/claim-invitation-repository.ts";
import type { AccountStatus } from "../accounts/status.ts";
import { STAFF_ROLES, type StaffRole } from "../competitions/staff-types.ts";
import { loadAdministeredLinks } from "../delegations/administered-links.ts";
import { loadGuardedChildren, loadGuardianLinks } from "../delegations/effective.ts";
import { viewPerson } from "../persons/update-person.ts";
import { finnishToday } from "../principal.ts";
import { IN_CLUB_SCOPE } from "../registration/access.ts";
import type { Database } from "../route.ts";
import { finnishOrderSql } from "../search.ts";
import { FEDERATION_ROLES } from "./administer-account.ts";

interface PersonName {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
}

const time = (at: Date | null) => at?.toISOString() ?? null;

/** Only show an invitation the person can still use (BR-ADM-027). */
async function loadCurrentInvitation(db: Tx, personId: string, now: Date) {
  const invitation = await loadClaimInvitation(db, { pendingFor: personId });
  if (!invitation || (await invitationState(db, invitation, now)) !== "usable") return null;
  return invitation;
}

async function loadAccount(db: Tx, personId: string) {
  const { rows } = await db.query<{
    id: string;
    status: AccountStatus;
    lastSignInAt: Date | null;
    deactivatedAt: Date | null;
    blacklistedAt: Date | null;
    blacklistReason: string | null;
  }>(
    `SELECT id, status, last_sign_in_at AS "lastSignInAt", deactivated_at AS "deactivatedAt",
            blacklisted_at AS "blacklistedAt", blacklist_reason AS "blacklistReason"
       FROM accounts WHERE person_id = $1`,
    [personId],
  );
  const account = rows[0];
  return account
    ? {
        ...account,
        lastSignInAt: time(account.lastSignInAt),
        deactivatedAt: time(account.deactivatedAt),
        blacklistedAt: time(account.blacklistedAt),
      }
    : null;
}

/**
 * In the order of FEDERATION_ROLES, each with who gave it and when, if that is known. A stored role
 * that isn't one of them any more is left out, as it gives no rights.
 */
async function loadFederationRoles(db: Tx, accountId: string) {
  const { rows } = await db.query<{
    role: FederationRoleId;
    grantedAt: Date | null;
    giverId: string | null;
    firstName: string;
    lastName: string;
  }>(
    `SELECT f.role, f.created_at AS "grantedAt", p.id AS "giverId",
            p.first_name AS "firstName", p.last_name AS "lastName"
       FROM federation_roles f
       LEFT JOIN accounts a ON a.id = f.granted_by_account_id
       LEFT JOIN persons p ON p.id = a.person_id
      WHERE f.account_id = $1`,
    [accountId],
  );
  return rows
    .filter(({ role }) => FEDERATION_ROLES.includes(role))
    .sort((a, b) => FEDERATION_ROLES.indexOf(a.role) - FEDERATION_ROLES.indexOf(b.role))
    .map(({ role, grantedAt, giverId, firstName, lastName }) => ({
      role,
      grantedAt: time(grantedAt),
      grantedBy: giverId === null ? null : { id: giverId, firstName, lastName },
    }));
}

/**
 * The roles held now, the latest competition first. Drafts too: the caller sees every one. A stored
 * role that isn't one of STAFF_ROLES any more is left out, as it gives no rights.
 */
async function loadCompetitionRoles(db: Tx, accountId: string) {
  const { rows } = await db.query<{
    role: StaffRole;
    id: string;
    slug: string;
    name: string;
    status: string;
    startsOn: string;
  }>(
    `SELECT s.role, c.id, c.slug, c.name, c.status, c.starts_on::text AS "startsOn"
       FROM competition_staff s JOIN competitions c ON c.id = s.competition_id
      WHERE s.account_id = $1 AND s.removed_at IS NULL
      ORDER BY c.starts_on DESC, c.id`,
    [accountId],
  );
  const known = rows.filter(({ role }) => STAFF_ROLES.includes(role));
  return Array.from(Map.groupBy(known, ({ id }) => id).values()).flatMap((held) =>
    held
      .sort((a, b) => STAFF_ROLES.indexOf(a.role) - STAFF_ROLES.indexOf(b.role))
      .map(({ role, ...competition }) => ({ role, competition })),
  );
}

/** The clubs that the person represents. */
async function loadRepresentedClubs(db: Tx, personId: string) {
  const { rows } = await db.query<{ id: string; name: string }>(
    `SELECT c.id, c.display_name AS name
       FROM club_memberships m JOIN clubs c ON c.id = m.club_id
      WHERE m.person_id = $1 AND m.representative AND m.status = 'confirmed'
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
    [personId],
  );
  return rows;
}

/** The others who may act for the person as their club's representative (BR-AUTH-006). */
async function loadRepresentatives(db: Tx, personId: string) {
  const { rows } = await db.query<
    PersonName & Record<string, unknown> & { clubId: string; clubName: string }
  >(
    `SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
            c.id AS "clubId", c.display_name AS "clubName"
       FROM club_memberships m
       JOIN clubs c ON c.id = m.club_id
       JOIN club_memberships r
         ON r.club_id = c.id AND r.representative AND r.status = 'confirmed'
       JOIN persons p ON p.id = r.person_id
      WHERE m.person_id = $1 AND r.person_id <> $1 AND ${IN_CLUB_SCOPE}
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id,
               ${finnishOrderSql("p.last_name")}, ${finnishOrderSql("p.first_name")}, p.id`,
    [personId],
  );
  return rows.map(({ id, firstName, lastName, clubId, clubName }) => ({
    person: { id, firstName, lastName },
    club: { id: clubId, name: clubName },
  }));
}

/**
 * BR-ADM-016: the children for whom nobody could sign in if this person's account were shut out.
 * The child has no active account, and no other guardian of theirs has one.
 */
async function loadChildrenLeftAlone(
  db: Tx,
  personId: string,
  today: string,
): Promise<PersonName[]> {
  const children = await loadGuardedChildren(db, personId, today);
  if (children.length === 0) return [];
  const guardians = (await loadGuardianLinks(db, children, today)).filter(
    ({ guardianId }) => guardianId !== personId,
  );
  const active = await db.query<{ personId: string }>(
    `SELECT person_id AS "personId" FROM accounts
      WHERE status = 'active' AND person_id = ANY($1::uuid[])`,
    [[...children, ...guardians.map(({ guardianId }) => guardianId)]],
  );
  const canSignIn = new Set(active.rows.map((row) => row.personId));
  const alone = children.filter(
    (child) =>
      !canSignIn.has(child) &&
      !guardians.some(({ childId, guardianId }) => childId === child && canSignIn.has(guardianId)),
  );
  const { rows } = await db.query<PersonName & Record<string, unknown>>(
    `SELECT id, first_name AS "firstName", last_name AS "lastName" FROM persons
      WHERE id = ANY($1::uuid[])
      ORDER BY ${finnishOrderSql("last_name")}, ${finnishOrderSql("first_name")}, id`,
    [alone],
  );
  return rows;
}

async function loadErasedAt(db: Tx, personId: string) {
  const { rows } = await db.query<{ erasedAt: Date | null }>(
    `SELECT erased_at AS "erasedAt" FROM persons WHERE id = $1`,
    [personId],
  );
  return time(rows[0]?.erasedAt ?? null);
}

/** Null when there is no such person. */
export async function loadPersonPage(
  db: Database,
  principal: AccountPrincipal,
  personId: string,
  now: Date,
) {
  const person = await viewPerson(db, principal, personId);
  if (!person) return null;
  const account = await loadAccount(db, personId);
  const invitation = account ? null : await loadCurrentInvitation(db, personId, now);
  const { delegates, actsFor } = await loadAdministeredLinks(db, principal, personId, now);
  return {
    person,
    isMe: principal.personId === personId,
    erasedAt: await loadErasedAt(db, personId),
    account,
    claimInvitation: invitation && {
      id: invitation.id,
      createdAt: invitation.createdAt.toISOString(),
      expiresAt: invitation.expiresAt.toISOString(),
    },
    federationRoles: account ? await loadFederationRoles(db, account.id) : [],
    competitionRoles: account ? await loadCompetitionRoles(db, account.id) : [],
    representedClubs: await loadRepresentedClubs(db, personId),
    delegates: delegates.map((link) =>
      link.type === "guardian" &&
      link.status === "active" &&
      invitation?.kind === "guardian_invite" &&
      invitation.inviterPersonId === link.person.id
        ? { ...link, invalidatesClaimInvitation: true }
        : link,
    ),
    actsFor,
    clubRepresentatives: await loadRepresentatives(db, personId),
    childrenLeftAlone: account ? await loadChildrenLeftAlone(db, personId, finnishToday(now)) : [],
  };
}
