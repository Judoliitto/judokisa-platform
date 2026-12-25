// Competitor search in Haku (features/competitor-record.md §4, BR-REC-011). The search text is a
// person's name: it arrives in the body, goes only into query parameters, and is never logged.
import { avatarOf, type AvatarName } from "../persons/avatar.ts";
import { beltOf, type BeltColour } from "../persons/belt.ts";
import type { Database } from "../route.ts";
import { finnishOrderSql, fold, foldSql } from "../search.ts";
import { publicPageCondition } from "./competitor.ts";

export const COMPETITOR_LIMIT = 20;
/** Of the words of a search together. */
export const MIN_LETTERS = 3;

/** The words of a search; a hyphen separates them as it separates the parts of a name. */
export function searchWords(text: string): string[] {
  return text
    .normalize("NFC")
    .split(/[\s-]+/)
    .filter(Boolean);
}

export interface FoundCompetitor {
  readonly personId: string;
  readonly firstName: string;
  readonly lastName: string;
  /** The ready-made picture's name, or null for initials. */
  readonly avatar: AvatarName | null;
  /** The belt of the current grade; null without an avatar (BR-REC-022). */
  readonly avatarBelt: BeltColour | null;
  /** Those with a confirmed membership, in alphabetical order. */
  readonly clubs: readonly { readonly id: string; readonly name: string }[];
}

/**
 * The persons with a public page (BR-REC-003) whose names have a part starting with every one of
 * the words, ignoring case and accents, in alphabetical order. At most COMPETITOR_LIMIT, and
 * whether there were more.
 */
export async function findCompetitors(
  db: Database,
  words: readonly string[],
): Promise<{ items: FoundCompetitor[]; hasMore: boolean }> {
  // A space before the name and before each part of it, so that " word" finds the start of a part.
  const name = `' ' || translate(${foldSql("p.first_name || ' ' || p.last_name")}, '-', ' ')`;
  const matches = words.map((_, index) => `strpos(${name}, $${String(index + 1)}) > 0`);
  const { rows } = await db.query<{
    id: string;
    first_name: string;
    last_name: string;
    picture_key: string | null;
    judo_grade: string | null;
  }>(
    `SELECT p.id, p.first_name, p.last_name, p.profile_picture_key AS picture_key, p.judo_grade
       FROM persons p
      WHERE ${[...matches, publicPageCondition("p")].join(" AND ")}
      ORDER BY ${finnishOrderSql("p.last_name")}, ${finnishOrderSql("p.first_name")}, p.id
      LIMIT ${String(COMPETITOR_LIMIT + 1)}`,
    words.map((word) => ` ${fold(word)}`),
  );
  const persons = rows.slice(0, COMPETITOR_LIMIT);
  const { rows: clubs } = persons.length
    ? await db.query<{ person_id: string; id: string; name: string }>(
        `SELECT m.person_id, c.id, c.display_name AS name
           FROM club_memberships m JOIN clubs c ON c.id = m.club_id
          WHERE m.person_id = ANY($1::uuid[]) AND m.status = 'confirmed'
          ORDER BY ${finnishOrderSql("c.display_name")}, c.id`,
        [persons.map((person) => person.id)],
      )
    : { rows: [] };
  return {
    items: persons.map((person) => {
      const avatar = avatarOf(person.picture_key);
      return {
        personId: person.id,
        firstName: person.first_name,
        lastName: person.last_name,
        avatar,
        // Without an avatar there is no belt to draw, and it would tell of the grade.
        avatarBelt: avatar && beltOf(person.judo_grade),
        clubs: clubs
          .filter((club) => club.person_id === person.id)
          .map(({ id, name: clubName }) => ({ id, name: clubName })),
      };
    }),
    hasMore: rows.length > COMPETITOR_LIMIT,
  };
}
