// The view of a knock-out that the reader last chose, bracket or round by round, so that the
// next class opens with it. Kept in this browser only: never sent, and nothing about a person.
import type { ResultsChoices } from "@judokisa/ui";
import { useSyncExternalStore } from "react";

type ResultsView = NonNullable<ResultsChoices["view"]>;

const KEY = "judokisa.resultsView";

export function saveResultsView(view: ResultsView): void {
  try {
    window.localStorage.setItem(KEY, view);
  } catch {
    // Storage may not be available: each class then opens with the width's first view.
  }
}

export function readResultsView(): ResultsView | null {
  try {
    const kept = window.localStorage.getItem(KEY);
    return kept === "rounds" || kept === "chart" ? kept : null;
  } catch {
    return null;
  }
}

const never = () => () => undefined;

/** null on the server, whose page is the same for everyone, and while it is hydrated. */
export const useResultsView = () => useSyncExternalStore(never, readResultsView, () => null);
