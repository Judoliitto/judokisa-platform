// The private record's page (features/competitor-record.md §5): its tabs and how its matches are
// grouped. Pure functions.
import type { components } from "@judokisa/api-client";
import type { Locale } from "../i18n/locale.ts";
import { recordPath } from "./navigation.ts";

export type CompetitorRecord = components["schemas"]["CompetitorRecord"];
export type RecordRow = components["schemas"]["CompetitorRecordRow"];
export type RecordMatch = components["schemas"]["CompetitorMatch"];

export const RECORD_TABS = ["competitions", "matches"] as const;
export type RecordTab = (typeof RECORD_TABS)[number];

const MATCHES = "ottelut";

/** Each tab has an address: the matches are at ?nakyma=ottelut. */
export function recordTab(search: URLSearchParams): RecordTab {
  return search.get("nakyma") === MATCHES ? "matches" : "competitions";
}

export function recordTabPath(locale: Locale, tab: RecordTab, personId?: string): string {
  const path = recordPath(locale, personId);
  return tab === "matches" ? `${path}?nakyma=${MATCHES}` : path;
}

const rowKey = ({
  competition,
  category,
  weightClass,
}: Pick<RecordRow, "competition" | "category" | "weightClass">) =>
  JSON.stringify([competition.id, category.code, weightClass]);

export interface MatchGroup {
  readonly key: string;
  readonly row: RecordRow;
  readonly matches: readonly RecordMatch[];
}

/** The matches under their competitions, in the order of the history. */
export function matchGroups({
  history,
  matches,
}: Pick<CompetitorRecord, "history" | "matches">): MatchGroup[] {
  const byRow = Map.groupBy(matches, rowKey);
  return history.flatMap((row) => {
    const key = rowKey(row);
    const fought = byRow.get(key);
    return fought ? [{ key, row, matches: fought }] : [];
  });
}

/** The value if the app has a text for it, otherwise null: the data may bring new ones. */
export function known<const T extends string>(texts: readonly T[], value: string | null): T | null {
  return texts.find((text) => text === value) ?? null;
}

export const ROUNDS = [
  "round_1",
  "round_2",
  "quarter_final",
  "semi_final",
  "bronze",
  "final",
  "repechage",
] as const;

export const OTHER_REASONS = [
  "walkover",
  "hansoku_make",
  "direct_hansoku_make",
  "double_hansoku_make",
  "sogo_gachi",
  "kiken_gachi",
  "decision",
  "gs_decision",
  "golden_score_one_point",
  "shido",
  "both_no_show",
] as const;
