// Whether a person with this name and date of birth is already in Judokisa
// (features/identity-accounts.md BR-ID-013). One rule for everything that may create a Person:
// "Add child" now, identity claims and new club members later. The result is for the backend only:
// no answer may show whom, or how many, it found (BR-ID-014, BR-ID-031, BR-ID-049).
import type { Tx } from "@judokisa/db";

/** Letters that Unicode doesn't take apart into a base letter and an accent. */
const LETTERS: Readonly<Record<string, string>> = {
  æ: "ae",
  œ: "oe",
  ø: "o",
  ß: "ss",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

/**
 * The name as it is compared: without case, accents, apostrophes and extra spaces. A hyphen counts
 * as a space, so "Anna-Liisa" is "Anna Liisa". Nothing is left out: "Anna" is another name (Q140).
 */
export function normalizedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’‘ʼ`´\p{Cf}]/gu, "")
    .replace(/[æœøßłđðþı]/g, (letter) => LETTERS[letter] ?? letter)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[\s\p{Pd}]+/gu, " ")
    .trim();
}

export interface NamedPerson {
  readonly firstName: string;
  readonly lastName: string;
}

/** First and last names are compared on their own. */
export function sameName(a: NamedPerson, b: NamedPerson): boolean {
  return (
    normalizedName(a.firstName) === normalizedName(b.firstName) &&
    normalizedName(a.lastName) === normalizedName(b.lastName)
  );
}

/**
 * Of several matches, those in the given club. A club that none of them is in says nothing: it
 * never turns a match into "no match" (BR-ID-049).
 */
export function narrowByClub(
  matches: readonly string[],
  clubMembers: ReadonlySet<string>,
): readonly string[] {
  const members = matches.filter((id) => clubMembers.has(id));
  return members.length ? members : matches;
}

/**
 * Makes everyone who matches this date of birth in a write transaction wait for each other. Call it
 * before `findMatches` when no match leads to a new Person. Otherwise two callers with the same
 * new person could both find nothing, and create two.
 */
export async function lockMatching(tx: Tx, dateOfBirth: string, now: Date): Promise<void> {
  // Someone else's change after this transaction's snapshot raises a conflict, and the runner
  // starts again with what they saved.
  await tx.query(
    `INSERT INTO person_match_locks (date_of_birth, created_at, updated_at) VALUES ($1, $2, $2)
     ON CONFLICT (date_of_birth) DO UPDATE SET updated_at = EXCLUDED.updated_at`,
    [dateOfBirth, now],
  );
}

/**
 * The IDs of the persons with this name and exact date of birth, narrowed by the club. The names
 * are compared here and not in SQL, where Aurora DSQL has no way to remove accents in general:
 * only a few persons share a date of birth.
 */
export async function findMatches(
  tx: Tx,
  person: NamedPerson & { readonly dateOfBirth: string; readonly clubId: string | null },
): Promise<readonly string[]> {
  const { rows } = await tx.query<{ id: string; firstName: string; lastName: string }>(
    `SELECT id, first_name AS "firstName", last_name AS "lastName"
       FROM persons WHERE date_of_birth = $1 ORDER BY id`,
    [person.dateOfBirth],
  );
  const matches = rows.filter((row) => sameName(row, person)).map(({ id }) => id);
  if (matches.length < 2 || person.clubId === null) return matches;
  const members = await tx.query<{ id: string }>(
    `SELECT person_id AS id FROM club_memberships
      WHERE club_id = $1 AND person_id = ANY($2::uuid[]) AND status <> 'ended'`,
    [person.clubId, matches],
  );
  return narrowByClub(matches, new Set(members.rows.map(({ id }) => id)));
}
