// The public answers about results, built field by field from the facts: no ID other than the
// `publicPageId` of someone with a public page, nothing of the source, and nothing that tells why a
// name has no link (features/results-interface.md BR-RES-002 to BR-RES-006). Pure functions.
import {
  describeStructure,
  otherReason,
  winningScore,
  type ClassStructure,
  type MatchPlace,
  type ResultClass,
  type ResultMatch,
} from "@judokisa/results";
import { ltext } from "../competitions/overview.ts";
import { sameName } from "./plan.ts";
import type {
  CategoryFact,
  ClassResultsFacts,
  CompetitionResultsFacts,
  CompetitorFact,
} from "./public-repository.ts";

/**
 * Whose classes show placements only: nobody's, everyone's, or those of categories whose oldest are
 * younger than an age.
 */
export type MatchesHidden = "none" | "all" | { readonly under: number };

/** BR-RES-003, Q159: the one place that decides it. To limit the matches, change this value. */
export const MATCHES_HIDDEN: MatchesHidden = "none";

/** With an age limit, a class that matches no category is hidden too: its age isn't known. */
export function areMatchesPublic(
  category: Pick<CategoryFact, "maxAge"> | null,
  hidden: MatchesHidden,
): boolean {
  if (typeof hidden === "string") return hidden === "none";
  return category !== null && (category.maxAge === null || category.maxAge >= hidden.under);
}

/** BR-RES-006: one part of a name, as received and as in the entry of who the name links to. */
export function readableName(received: string | null, entered: string | null): string | null {
  if (received === null) return null;
  if (entered !== null && sameName(received, entered)) return entered;
  const isInCapitals = /\p{Lu}/u.test(received) && !/\p{Ll}/u.test(received);
  return isInCapitals
    ? received.replace(
        /(\p{L})([\p{L}\p{M}]*)/gu,
        (_, first: string, rest: string) => first + rest.toLowerCase(),
      )
    : received;
}

/** `ref` is one of this answer, never the source's. */
function competitor(one: CompetitorFact, ref: string, linked: ReadonlySet<string>) {
  const personId = one.personId !== null && linked.has(one.personId) ? one.personId : null;
  // The entry's spelling would tell that a hidden person's name is linked (BR-RES-005).
  const name = [
    readableName(one.firstName, personId === null ? null : one.enteredFirstName),
    readableName(one.lastName, personId === null ? null : one.enteredLastName),
  ]
    .filter((part) => part !== null)
    .join(" ");
  return {
    ref,
    name: name === "" ? null : name,
    club: one.club,
    // Left out, never null, for someone without a page: nothing tells why (BR-RES-005).
    ...(name !== "" && personId !== null ? { publicPageId: personId } : {}),
  };
}

const refAt = (index: number) => `c${String(index + 1)}`;

const categoryOf = (category: CategoryFact | null) =>
  category && { code: category.code, name: ltext(category.nameFi, category.nameEn) };

/** `linked`: the persons whose names link to their public page. */
export function competitionResults(facts: CompetitionResultsFacts, linked: ReadonlySet<string>) {
  const inClass = Map.groupBy(facts.competitors, (one) => one.classId);
  return {
    publishedAt: facts.publishedAt.toISOString(),
    classes: facts.classes.map((one) => {
      const own = inClass.get(one.id) ?? [];
      // Once each, however many places. No match or who withdrew: only that they took part.
      const people = [...new Map(own.map((person) => [person.ref, person])).values()];
      const refs = new Map(people.map((person, index) => [person.ref, refAt(index)]));
      return {
        key: one.key,
        name: one.name,
        category: categoryOf(one.category),
        weightClass: one.weightClass,
        status: one.status,
        competitorCount: one.competitorCount,
        competitors: people.map((person, index) => competitor(person, refAt(index), linked)),
        placements: own.flatMap(({ position, ref }) => {
          const made = refs.get(ref);
          return position === null || made === undefined ? [] : [{ position, ref: made }];
        }),
      };
    }),
  };
}

function placeOf({ phase, pool, round, slot }: ClassResultsFacts["matches"][number]["place"]) {
  return phase === null ? null : ({ phase, pool, round, slot } satisfies MatchPlace);
}

const matchAnswer = (match: ResultMatch) => ({
  number: match.number,
  status: match.status,
  blue: match.blue,
  white: match.white,
  isBye: match.isBye,
  winner: match.winner,
  winningScore: winningScore(match),
  otherReason: otherReason(match),
  goldenScore: match.goldenScore,
  durationSeconds: match.durationSeconds,
  score: match.score,
});

/** The document that the class page draws (results-interface.md §3.2). */
export function classResults(
  facts: ClassResultsFacts,
  linked: ReadonlySet<string>,
  hidden: MatchesHidden = MATCHES_HIDDEN,
) {
  const refs = new Map(facts.competitors.map((one, index) => [one.ref, refAt(index)]));
  const refOf = (ref: string | null) => (ref === null ? null : (refs.get(ref) ?? null));
  const placements = facts.placements.flatMap(({ position, ref }) => {
    const own = refOf(ref);
    return own === null ? [] : [{ position, ref: own }];
  });

  let matches: ResultMatch[] = [];
  let structure: ClassStructure = { kind: "unknown" };
  if (areMatchesPublic(facts.category, hidden)) {
    matches = facts.matches.map((match) => ({
      ...match,
      key: String(match.number),
      blue: refOf(match.blue),
      white: refOf(match.white),
      place: placeOf(match.place),
    }));
    structure = describeStructure({
      key: facts.key,
      name: facts.name,
      status: facts.status,
      structure: facts.structure,
      competitors: facts.competitors.map((one, index) => ({
        ref: refAt(index),
        firstName: one.firstName,
        lastName: one.lastName,
        club: one.club,
        entryId: null,
        withdrawn: one.withdrawn,
      })),
      placements,
      matches,
    } satisfies ResultClass);
  }

  return {
    key: facts.key,
    name: facts.name,
    category: categoryOf(facts.category),
    weightClass: facts.weightClass,
    status: facts.status,
    updatedAt: facts.updatedAt.toISOString(),
    competitors: facts.competitors.map((one, index) => competitor(one, refAt(index), linked)),
    placements,
    matches: matches.map(matchAnswer),
    structure,
  };
}
