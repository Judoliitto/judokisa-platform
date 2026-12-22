// The queries of getRegistrationOptions (options.ts).
import type { Tx } from "@judokisa/db";
import type { CategoryRow, WeightClassRow } from "../competitions/categories.ts";
import type { RegistrationFacts } from "../competitions/calendar.ts";
import { publicCondition } from "../competitions/visibility-sql.ts";
import type { Database } from "../route.ts";
import { finnishOrderSql } from "../search.ts";
import { IN_CLUB_SCOPE } from "./access.ts";
import type { ContactDetails } from "./contact.ts";

/** A competition that is not a draft; null otherwise. */
export async function loadCompetition(db: Tx, competitionId: string) {
  const { rows } = await db.query<
    Pick<RegistrationFacts, keyof RegistrationFacts> & { startsOn: string }
  >(
    `SELECT c.status, c.registration_override AS "registrationOverride",
            c.registration_opens_at AS "opensAt", c.registration_closes_at AS "closesAt",
            c.max_entries AS "maxEntries", c.registered_count AS "registeredCount",
            c.starts_on::text AS "startsOn"
       FROM competitions c WHERE c.id = $1 AND ${publicCondition("c")}`,
    [competitionId],
  );
  return rows[0] ?? null;
}

export async function clubExists(db: Database, clubId: string): Promise<boolean> {
  const { rows } = await db.query("SELECT 1 FROM clubs WHERE id = $1", [clubId]);
  return rows.length > 0;
}

/** The individual categories in display order, and their weight classes. */
export async function loadIndividualCategories(db: Tx, competitionId: string) {
  // One at a time: a transaction has one connection.
  const categories = await db.query<CategoryRow>(
    `SELECT id, entry_type, code, name_fi, name_en, min_age, max_age, gender, max_entries,
            registered_count
       FROM categories
      WHERE competition_id = $1 AND entry_type = 'individual'
      ORDER BY position, id`,
    [competitionId],
  );
  const weightClasses = await db.query<WeightClassRow>(
    `SELECT w.category_id, w.label
       FROM category_weight_classes w JOIN categories c ON c.id = w.category_id
      WHERE c.competition_id = $1
      ORDER BY w.position`,
    [competitionId],
  );
  return { categories: categories.rows, weightClasses: weightClasses.rows };
}

export interface PersonRow {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  gender: string;
  updatedAt: Date | null;
  defaultCategoryCode: string | null;
  defaultWeightClass: string | null;
}

/** Which persons to list: these, or everyone in the club's scope (BR-AUTH-006). */
export type PersonSelection =
  { readonly personIds: readonly string[] } | { readonly clubId: string };

/**
 * The selected persons, the caller first, then by last and first name. One row more than the
 * limit tells that another page follows. `after` is the last person of the previous page; one
 * who is no longer selected gives no rows.
 */
export async function loadPersons(
  db: Database,
  selection: PersonSelection,
  page: { callerId: string; after: string | null; limit: number },
): Promise<PersonRow[]> {
  const [condition, selected] =
    "clubId" in selection
      ? [
          `EXISTS (SELECT 1 FROM club_memberships m
                    WHERE m.person_id = p.id AND m.club_id = $1 AND ${IN_CLUB_SCOPE})`,
          selection.clubId,
        ]
      : ["p.id = ANY($1::uuid[])", selection.personIds];
  const { rows } = await db.query<PersonRow>(
    `WITH selected AS (
       SELECT p.*, CASE WHEN p.id = $2 THEN 0 ELSE 1 END AS caller_order,
              ${finnishOrderSql("p.last_name")} AS last_order,
              ${finnishOrderSql("p.first_name")} AS first_order
         FROM persons p WHERE ${condition})
     SELECT s.id, s.first_name AS "firstName", s.last_name AS "lastName",
            s.date_of_birth::text AS "dateOfBirth", COALESCE(s.gender, 'unspecified') AS gender,
            s.updated_at AS "updatedAt", s.default_category_code AS "defaultCategoryCode",
            s.default_weight_class AS "defaultWeightClass"
       FROM selected s
      WHERE $3::uuid IS NULL OR (s.caller_order, s.last_order, s.first_order, s.id) >
            (SELECT a.caller_order, a.last_order, a.first_order, a.id FROM selected a WHERE a.id = $3)
      ORDER BY s.caller_order, s.last_order, s.first_order, s.id
      LIMIT $4`,
    [selected, page.callerId, page.after, page.limit + 1],
  );
  return rows;
}

export type ClubRef = {
  id: string;
  name: string;
};

export async function loadClubs(db: Database, clubIds: readonly string[]): Promise<ClubRef[]> {
  const { rows } = await db.query<ClubRef>(
    `SELECT id, display_name AS name FROM clubs WHERE id = ANY($1::uuid[])
      ORDER BY ${finnishOrderSql("display_name")}, id`,
    [clubIds],
  );
  return rows;
}

/** The clubs of the persons' memberships that are not ended (BR-REG-005). */
export async function loadMemberships(db: Tx, personIds: readonly string[]) {
  const { rows } = await db.query<ClubRef & { personId: string }>(
    `SELECT m.person_id AS "personId", c.id, c.display_name AS name
       FROM club_memberships m JOIN clubs c ON c.id = m.club_id
      WHERE m.person_id = ANY($1::uuid[]) AND m.status <> 'ended'
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
    [personIds],
  );
  return rows;
}

/** The persons' entries in the competition that are not withdrawn or removed (BR-REG-010). */
export async function loadExistingEntries(
  db: Tx,
  competitionId: string,
  personIds: readonly string[],
) {
  const { rows } = await db.query<{
    personId: string;
    entryId: string;
    categoryId: string;
    weightClass: string | null;
    status: string;
  }>(
    `SELECT p.person_id AS "personId", e.id AS "entryId", e.category_id AS "categoryId",
            e.weight_class AS "weightClass", e.status
       FROM entries e JOIN entry_participants p ON p.entry_id = e.id
      WHERE e.competition_id = $1 AND p.person_id = ANY($2::uuid[])
        AND e.status NOT IN ('withdrawn', 'removed')
      ORDER BY e.id`,
    [competitionId, personIds],
  );
  return rows;
}

/**
 * Active guardian links, oldest first. The table has no time of approval, so the time-ordered
 * ID stands in for it (Q119). A link of an adult is still active here until the expiry job runs.
 */
export async function loadGuardianLinks(db: Database, childIds: readonly string[]) {
  const { rows } = await db.query<{ childId: string; guardianId: string }>(
    `SELECT child_person_id AS "childId", guardian_person_id AS "guardianId"
       FROM guardian_delegations
      WHERE child_person_id = ANY($1::uuid[]) AND status = 'active'
      ORDER BY id`,
    [childIds],
  );
  return rows;
}

/**
 * The persons' own contact details: the account's email, or the one on a Person without an
 * account (domain-model.md §3). Ask only for persons whose details the caller may see.
 */
export async function loadContacts(
  db: Database,
  personIds: readonly string[],
): Promise<Map<string, ContactDetails>> {
  const { rows } = await db.query<ContactDetails & { id: string }>(
    `SELECT p.id, CASE WHEN a.id IS NULL THEN p.email ELSE i.email END AS email, p.phone
       FROM persons p
       LEFT JOIN accounts a ON a.person_id = p.id
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE p.id = ANY($1::uuid[])`,
    [personIds],
  );
  return new Map(rows.map(({ id, email, phone }) => [id, { email, phone }]));
}
