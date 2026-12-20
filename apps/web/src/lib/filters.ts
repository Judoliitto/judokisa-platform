// The calendar's search and filters (features/competitions.md §5 "Competition list", BR-CMP-003),
// read from and written to the page address so a filtered calendar can be shared and is
// server-rendered. The API checks them again; values it would refuse are dropped here, so a
// mistyped address shows the unfiltered calendar rather than an error page.
import type { components } from "@judokisa/api-client";

export type Area = components["schemas"]["Area"];
export type Level = components["schemas"]["CompetitionLevel"];

export const AREAS: readonly Area[] = ["south", "southwest", "west", "southeast", "east", "north"];
export const LEVELS: readonly Level[] = [
  "SM",
  "NSM",
  "SC",
  "FJO",
  "KV",
  "StarttiCup",
  "Kata",
  "Team",
  "Muu",
];

/** Address parameters, in Finnish like the other calendar parameters. */
export const FILTER_PARAMS = { q: "q", area: "alue", level: "taso", month: "kuukausi" } as const;

export interface Filters {
  q: string | null;
  area: Area | null;
  level: Level | null;
  /** YYYY-MM */
  month: string | null;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The API's limit on the search text. */
const MAX_SEARCH = 100;

export function readFilters(search: URLSearchParams): Filters {
  const value = (name: string) => search.get(name)?.trim() || null;
  const q = value(FILTER_PARAMS.q);
  const area = value(FILTER_PARAMS.area);
  const level = value(FILTER_PARAMS.level);
  const month = value(FILTER_PARAMS.month);
  return {
    q: q === null ? null : q.slice(0, MAX_SEARCH),
    area: AREAS.find((known) => known === area) ?? null,
    level: LEVELS.find((known) => known === level) ?? null,
    month: month !== null && MONTH.test(month) ? month : null,
  };
}

export function hasFilters(filters: Filters): boolean {
  return Object.values(filters).some((value) => value !== null);
}

/** The listCompetitions query parameters of the filters. */
export function filterQuery(filters: Filters): {
  q?: string;
  area?: Area;
  level?: Level;
  month?: string;
} {
  return {
    ...(filters.q !== null ? { q: filters.q } : {}),
    ...(filters.area !== null ? { area: filters.area } : {}),
    ...(filters.level !== null ? { level: filters.level } : {}),
    ...(filters.month !== null ? { month: filters.month } : {}),
  };
}

/** The filters as address parameters, in the order the form sends them. */
export function filterParams(filters: Filters): [string, string][] {
  const params: [string, string][] = [];
  if (filters.q !== null) params.push([FILTER_PARAMS.q, filters.q]);
  if (filters.area !== null) params.push([FILTER_PARAMS.area, filters.area]);
  if (filters.level !== null) params.push([FILTER_PARAMS.level, filters.level]);
  if (filters.month !== null) params.push([FILTER_PARAMS.month, filters.month]);
  return params;
}

/**
 * The months to offer: every month an upcoming competition takes place in, in order, plus
 * the month already chosen. Taken from the competitions, so no clock is needed here.
 */
export function monthOptions(
  competitions: readonly { startsOn: string; endsOn: string }[],
  chosen: string | null,
): string[] {
  const months = new Set<string>();
  for (const { startsOn, endsOn } of competitions) {
    let year = Number(startsOn.slice(0, 4));
    let month = Number(startsOn.slice(5, 7));
    const last = endsOn.slice(0, 7);
    for (let guard = 0; guard < 24; guard += 1) {
      const key = `${String(year)}-${String(month).padStart(2, "0")}`;
      months.add(key);
      if (key >= last) break;
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }
  if (chosen !== null) months.add(chosen);
  return [...months].sort();
}
