// Haku's searches (features/competitor-record.md §5). The search text is in the request body and,
// in the browser, in history state: never in an address (BR-REC-011).
import type { createApiClient } from "@judokisa/api-client";

/** The longest search the API takes. */
export const MAX_SEARCH = 100;

/** Competitors are searched for with at least this many letters. */
const MIN_LETTERS = 3;

/** Whether the text is long enough for the competitor search, counted as the API counts it. */
export function searchesCompetitors(q: string): boolean {
  const letters = q.normalize("NFC").replace(/[\s-]+/g, "");
  return Array.from(letters).length >= MIN_LETTERS;
}

/** The text of a search, as sent: from the form or from history state, which may hold anything. */
export function searchText(value: unknown): string {
  if (typeof value !== "string") return "";
  // By code points, as the API counts: a cut between the halves of one would be refused.
  return Array.from(value.trim()).slice(0, MAX_SEARCH).join("").trim();
}

/** Both searches at once. `competitors` is null when the text is too short for them. */
export async function runSearch(api: ReturnType<typeof createApiClient>, q: string) {
  const competitions = async () => {
    const { data, response } = await api.POST("/competitions/search", { body: { q } });
    if (!data) throw new Error(`searchCompetitions answered ${String(response.status)}`);
    return data;
  };
  const competitors = async () => {
    if (!searchesCompetitors(q)) return null;
    const { data, response } = await api.POST("/competitors/search", { body: { q } });
    if (!data) throw new Error(`searchCompetitors answered ${String(response.status)}`);
    return data;
  };
  const [found, people] = await Promise.all([competitions(), competitors()]);
  return { competitions: found, competitors: people };
}

export type SearchResults = Awaited<ReturnType<typeof runSearch>>;
