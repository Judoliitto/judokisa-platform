// The club list page (features/clubs.md, BR-CLB-001): the search in the page address and the
// country shown for each club.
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
