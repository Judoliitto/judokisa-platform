import type { ResultsLabels } from "./labels.ts";
import type { ResultsCompetitor } from "./types.ts";

/** What every part of the results needs to draw names. */
export interface ResultsView {
  competitors: readonly ResultsCompetitor[];
  labels: ResultsLabels;
  /** The address of a competitor's public page. */
  competitorHref: (publicPageId: string) => string;
}

export function findCompetitor(view: ResultsView, ref: string): ResultsCompetitor | undefined {
  return view.competitors.find((competitor) => competitor.ref === ref);
}

export function nameOf(view: ResultsView, ref: string): string {
  return findCompetitor(view, ref)?.name ?? view.labels.unnamed;
}
