import { contestants } from "./matches.ts";
import type { CompetitionResults, ResultsWarning } from "./neutral.ts";
import { workOutStructure } from "./structure.ts";

/**
 * What the import does to any adapter's results before saving them: works out the structures
 * (BR-RES-014) and gives the warnings that the results alone tell (BR-RES-018). Those about
 * links, categories and earlier results need the database.
 */
export function prepareResults(results: CompetitionResults): {
  results: CompetitionResults;
  warnings: ResultsWarning[];
} {
  const warnings: ResultsWarning[] = [];
  const classes = results.classes.map((received) => {
    const { resultClass, placementsDisagree } = workOutStructure(received);
    const warn = (code: ResultsWarning["code"], count: number) => {
      if (count > 0) warnings.push({ code, classKey: received.key, count });
    };
    const fought = new Set(received.matches.flatMap(contestants));
    warn("placements_disagree", placementsDisagree ? 1 : 0);
    warn(
      "unknown_competitor",
      received.competitors.filter(
        (one) => one.firstName === null && one.lastName === null && fought.has(one.ref),
      ).length,
    );
    warn("unfinished_class", received.status === "finished" ? 0 : 1);
    return resultClass;
  });
  return { results: { ...results, classes }, warnings };
}
