// The club list page (features/clubs.md, BR-CLB-001): the search in the page address and the
// country shown for each club.
import type { Logger } from "@judokisa/log";
import type { Locale } from "../i18n/locale";

/** The search's address parameter, the same as the API's. */
export const SEARCH_PARAM = "q";
/** The API's limit on the search text. */
export const MAX_SEARCH = 100;

export function readSearch(search: URLSearchParams): string {
  return (search.get(SEARCH_PARAM)?.trim() ?? "").slice(0, MAX_SEARCH);
}

/** The country's name in the page's language, from its ISO 3166-1 alpha-2 code. */
export function countryName(code: string, locale: Locale): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}

/** Clubs asked for per API page (the API's largest allowed limit). */
export const CLUB_PAGE_SIZE = 200;
/** Pages read at most per visit: 4,000 clubs. */
export const CLUB_MAX_PAGES = 20;

/** One page of the public club list, as the API answers it. */
export interface ClubPage<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Reads the club list page by page until the last one. Past CLUB_MAX_PAGES it stops and
 * logs an error with the numbers only (no club data), and shows what it has read.
 */
export async function listAllClubs<T>(
  fetchPage: (cursor: string | undefined) => Promise<ClubPage<T>>,
  log: Pick<Logger, "error">,
): Promise<T[]> {
  const clubs: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < CLUB_MAX_PAGES; page += 1) {
    const data = await fetchPage(cursor);
    clubs.push(...data.items);
    if (data.nextCursor === null) return clubs;
    cursor = data.nextCursor;
  }
  log.error("web.clubs_list_truncated", { pages: CLUB_MAX_PAGES, pageSize: CLUB_PAGE_SIZE });
  return clubs;
}
