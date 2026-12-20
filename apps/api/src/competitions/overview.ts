// The public competition overview (features/competitions.md §4 getCompetition, BR-CMP-001,
// BR-CMP-004, BR-CMP-005): which competition a key names, what the overview shows and which
// tabs the competition page has. Pure functions; the route runs the queries.
import type { PublicStatus } from "./calendar.ts";

/** The competition page's tabs, in the order the page shows them (BR-CMP-005). */
export const TABS = [
  "overview",
  "info",
  "competitors",
  "registration",
  "match_list",
  "results",
  "video",
] as const;
export type Tab = (typeof TABS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Slugs are lower-case words joined by hyphens (BR-CMP-015). */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * `{competitionKey}` is the competition ID or its slug (competitions.md §4). Returns the
 * column to look it up by, or null for a key that can be neither, which is answered like an
 * unknown competition (404).
 */
export function competitionKey(key: string): { column: "id" | "slug"; value: string } | null {
  if (UUID.test(key)) return { column: "id", value: key.toLowerCase() };
  if (key.length <= 200 && SLUG.test(key)) return { column: "slug", value: key };
  return null;
}

/**
 * Public competitions only (BR-CMP-001), as a condition on the competitions table under the
 * alias `table` (written in the source code, never request data).
 */
export function publicCondition(table: "c" | "p"): string {
  return `(${table}.status IN ('published', 'completed') OR (${table}.status = 'cancelled' AND ${table}.published_at IS NOT NULL))`;
}

/** What the other modules have for a competition: decides the tabs (BR-CMP-005). */
export interface ContentFacts {
  /** Published info pages (features/info-pages.md). */
  readonly publishedInfoPages: number;
  /** The results interface has a match order (features/results-interface.md). */
  readonly hasMatchOrder: boolean;
  /** At least one result exists. */
  readonly hasResults: boolean;
  /** Video streams set (BR-CMP-026). */
  readonly streamCount: number;
}

/**
 * BR-CMP-005. Overview always; Info when an info page is published; Competitors always;
 * Registration while published (not completed or cancelled); Match list while there is a
 * match order and the competition is not completed; Results when results exist; Video when a
 * stream is set. A cancelled competition shows Overview and Info only.
 */
export function competitionTabs(status: PublicStatus, facts: ContentFacts): Tab[] {
  const info = facts.publishedInfoPages > 0;
  if (status === "cancelled") return info ? ["overview", "info"] : ["overview"];
  const shown: Record<Tab, boolean> = {
    overview: true,
    info,
    competitors: true,
    registration: status === "published",
    match_list: facts.hasMatchOrder && status !== "completed",
    results: facts.hasResults,
    video: facts.streamCount > 0,
  };
  return TABS.filter((tab) => shown[tab]);
}

/** A bilingual text (api/conventions.md §3 `ltext`), or null when there is none. */
export function ltext(
  fi: string | null,
  en: string | null,
): { fi: string; en: string | null } | null {
  return fi === null || fi === "" ? null : { fi, en: en === "" ? null : en };
}
