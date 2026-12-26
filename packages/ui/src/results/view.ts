import type { ResultsLabels } from "./labels.ts";
import type { ResultsCompetitor } from "./types.ts";

/** What drawing a name needs. */
export interface NameView {
  competitors: readonly ResultsCompetitor[];
  labels: Pick<ResultsLabels, "unnamed">;
  /** The address of a competitor's public page. */
  competitorHref: (publicPageId: string) => string;
}

/** What every part of one class's results needs. */
export interface ResultsView extends NameView {
  labels: ResultsLabels;
}

export function findCompetitor(view: NameView, ref: string): ResultsCompetitor | undefined {
  return view.competitors.find((competitor) => competitor.ref === ref);
}

export function nameOf(view: NameView, ref: string): string {
  return findCompetitor(view, ref)?.name ?? view.labels.unnamed;
}
