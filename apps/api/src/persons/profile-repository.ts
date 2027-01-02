// SQL of a person's profile, and the scope facts of a Person (authorization.md §5.1).
import {
  authorize,
  isFederationRole,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
} from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { isEffectiveGuardian } from "../delegations/effective.ts";
import { ageOn } from "../principal.ts";
import { loadRegistrants } from "../registration/access.ts";
import { finnishOrderSql } from "../search.ts";
import { avatarOf, pictureKeyOf } from "./avatar.ts";
import {
  PERSON_FIELDS,
  type PersonClub,
  type PersonField,
  type PersonPatch,
  type PersonProfile,
} from "./profile.ts";

const COLUMNS: Record<PersonField, string> = {
  firstName: "first_name",
  lastName: "last_name",
  dateOfBirth: "date_of_birth",
  gender: "gender",
  nationality: "nationality",
  judoGrade: "judo_grade",
  phone: "phone",
  email: "email",
  defaultCategoryCode: "default_category_code",
  defaultWeightClass: "default_weight_class",
  avatar: "profile_picture_key",
  publicPageVisible: "public_page_visible",
};

/**
 * What the authorization layer needs to know about a person, or null when there is none. The
 * competition is one where the caller's role covers persons and the person has an entry that is
 * not withdrawn or removed.
 */
export async function loadPersonResource(
  db: Tx,
  principal: Principal,
  personId: string,
): Promise<ResourceFacts | null> {
  const person = (await loadRegistrants(db, [personId])).get(personId);
  if (!person) return null;
  const facts = { personIds: [personId], clubIds: person.clubIds };
  const competitionIds =
    principal.kind === "account"
      ? principal.competitionRoles
          .map(({ competitionId }) => competitionId)
          .filter((competitionId) => authorize(principal, "person.view", { competitionId }).allowed)
      : [];
  if (competitionIds.length === 0) return facts;
  const { rows } = await db.query<{ competitionId: string }>(
    `SELECT e.competition_id AS "competitionId"
       FROM entries e JOIN entry_participants p ON p.entry_id = e.id
      WHERE p.person_id = $1 AND e.competition_id = ANY($2::uuid[])
        AND e.status NOT IN ('withdrawn', 'removed')
      LIMIT 1`,
    [personId, competitionIds],
  );
  return { ...facts, ...rows[0] };
}

export async function loadProfile(db: Tx, personId: string): Promise<PersonProfile | null> {
  type Row = Omit<PersonProfile, "avatar"> & { readonly pictureKey: string | null };
  const { rows } = await db.query<{ [Key in keyof Row]: Row[Key] }>(
    `SELECT p.id, p.updated_at AS "updatedAt", p.first_name AS "firstName",
            p.last_name AS "lastName", p.date_of_birth::text AS "dateOfBirth",
            COALESCE(p.gender, 'unspecified') AS gender,
            COALESCE(p.nationality, 'FIN') AS nationality, p.judo_grade AS "judoGrade", p.phone,
            CASE WHEN a.id IS NULL THEN p.email ELSE i.email END AS email,
            p.default_category_code AS "defaultCategoryCode",
            p.default_weight_class AS "defaultWeightClass",
            p.profile_picture_key AS "pictureKey",
            COALESCE(p.public_page_visible, true) AS "publicPageVisible",
            a.id IS NOT NULL AS "hasAccount"
       FROM persons p
       LEFT JOIN accounts a ON a.person_id = p.id
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE p.id = $1`,
    [personId],
  );
  if (!rows[0]) return null;
  const { pictureKey, ...person } = rows[0];
  return { ...person, avatar: avatarOf(pictureKey) };
}

/** The person's memberships that have not ended, by the club's name. */
export async function loadPersonClubs(db: Tx, personId: string): Promise<PersonClub[]> {
  const { rows } = await db.query<{ id: string; name: string; status: string }>(
    `SELECT c.id, c.display_name AS name, m.status
       FROM club_memberships m JOIN clubs c ON c.id = m.club_id
      WHERE m.person_id = $1 AND m.status <> 'ended'
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
    [personId],
  );
  return rows;
}

/**
 * The caller with what decides their rights over this person read again: their age, federation
 * roles and guardianship. For a write transaction, before and after the change.
 */
export async function reloadCaller(
  tx: Tx,
  principal: AccountPrincipal,
  personId: string,
  today: string,
): Promise<AccountPrincipal> {
  const { rows: caller } = await tx.query<{ birth: string | null }>(
    "SELECT date_of_birth::text AS birth FROM persons WHERE id = $1",
    [principal.personId],
  );
  const { rows: roles } = await tx.query<{ role: string }>(
    "SELECT role FROM federation_roles WHERE account_id = $1",
    [principal.accountId],
  );
  const guardian = await isEffectiveGuardian(tx, principal.personId, personId, today);
  return {
    ...principal,
    age: ageOn(caller[0]?.birth ?? null, today),
    federationRoles: roles.map(({ role }) => role).filter(isFederationRole),
    guardianFor: guardian ? [personId] : [],
  };
}

export async function saveProfile(
  tx: Tx,
  personId: string,
  changes: PersonPatch,
  updatedAt: Date,
): Promise<void> {
  const fields = PERSON_FIELDS.filter((field) => field in changes);
  const columns = fields.map((field, index) => `${COLUMNS[field]} = $${String(index + 3)}`);
  await tx.query(`UPDATE persons SET ${["updated_at = $2", ...columns].join(", ")} WHERE id = $1`, [
    personId,
    updatedAt,
    ...fields.map((field) =>
      field === "avatar" ? pictureKeyOf(changes.avatar ?? null) : changes[field],
    ),
  ]);
}
