// The persons on the cards of My people (`FamilyPerson` in the contract). Only for persons whose
// basic details the caller may see: themselves and the children they act for (authorization.md §8).
import type { Tx } from "@judokisa/db";
import { finnishOrderSql } from "../search.ts";

export interface FamilyPerson {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly dateOfBirth: string | null;
  readonly judoGrade: string | null;
  readonly clubs: readonly { id: string; name: string; status: "requested" | "confirmed" }[];
}

export async function loadFamilyPersons(
  db: Tx,
  personIds: readonly string[],
): Promise<Map<string, FamilyPerson>> {
  const persons = await db.query<Omit<FamilyPerson, "clubs">>(
    `SELECT id, first_name AS "firstName", last_name AS "lastName",
            date_of_birth::text AS "dateOfBirth", judo_grade AS "judoGrade"
       FROM persons WHERE id = ANY($1::uuid[])`,
    [personIds],
  );
  const memberships = await db.query<FamilyPerson["clubs"][number] & { personId: string }>(
    `SELECT m.person_id AS "personId", c.id, c.display_name AS name, m.status
       FROM club_memberships m JOIN clubs c ON c.id = m.club_id
      WHERE m.person_id = ANY($1::uuid[]) AND m.status IN ('requested', 'confirmed')
      ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
    [personIds],
  );
  return new Map(
    persons.rows.map((person) => [
      person.id,
      {
        ...person,
        clubs: memberships.rows
          .filter(({ personId }) => personId === person.id)
          .map(({ id, name, status }) => ({ id, name, status })),
      },
    ]),
  );
}
