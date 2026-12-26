// What the class page says around the results (features/results-interface.md §5): its title,
// the line under it and the classes beside it. Pure functions.
import type { components } from "@judokisa/api-client";
import { displayWeightClass } from "@judokisa/format";
import { pointsFor } from "@judokisa/results/scoring";
import type { ResultsMatch } from "@judokisa/ui";

export type ClassAnswer = components["schemas"]["ClassResults"];
type ClassIdentity = Pick<ClassAnswer, "name" | "category" | "weightClass">;

/** The address of one class, below the competition's results. */
export const classSubpage = (classKey: string) => `/tulokset/${encodeURIComponent(classKey)}`;

/**
 * "T18 −57 kg". A class that matches no category is shown by the name received; the minus is a
 * true one either way.
 */
export function className(
  { name, category, weightClass }: ClassIdentity,
  texts: { openWeight: string; weight: (weight: string) => string },
): string {
  if (!category) return name.replace(/(^|\s)-(?=\d)/g, "$1\u2212");
  if (weightClass === null) return category.code;
  const weight =
    weightClass === "open" ? texts.openWeight : texts.weight(displayWeightClass(weightClass));
  return `${category.code} ${weight}`;
}

/** How the class was drawn; null when that isn't known or there was nothing to draw. */
export function drawSystem({ kind, repechage }: ClassAnswer["structure"]) {
  if (kind === "unknown") return null;
  return kind === "knockout" && repechage?.length ? "repechage" : kind;
}

/** Matches to be fought, byes not counted, and how many of them have a result. */
export function matchCounts(matches: ClassAnswer["matches"]) {
  const played = matches.filter((match) => !match.isBye);
  return {
    count: played.length,
    done: played.filter((match) => match.status === "finished").length,
  };
}

/** The classes before and after one, in the order of the competition's results. */
export function neighbours<T extends { key: string }>(classes: readonly T[], key: string) {
  const index = classes.findIndex((one) => one.key === key);
  return {
    previous: index > 0 ? (classes[index - 1] ?? null) : null,
    next: index === -1 ? null : (classes[index + 1] ?? null),
  };
}

/** BR-RES-034, from the one place that has the values. */
export const standingsPoints = (match: ResultsMatch) =>
  pointsFor(match.winningScore, match.otherReason);
