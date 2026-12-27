// Haku's searches (features/competitor-record.md §4). Public, but POST: what is typed in Haku is
// never in an address or a log (BR-REC-011), so the text is in the body and nothing is cached.
import { loadCalendar } from "../competitions/calendar-repository.ts";
import { calendarPage, finnishDate, type When } from "../competitions/calendar.ts";
import { object } from "../competitions/edit-input.ts";
import { problem, problemCode } from "../problem.ts";
import { findCompetitors, MIN_LETTERS, searchWords } from "../records/search-competitors.ts";
import { defineRoute } from "../route.ts";
import { fold } from "../search.ts";

const MAX_LENGTH = 100;
/** Of the upcoming and of the past competitions each. */
const COMPETITION_LIMIT = 50;

function invalid(code: "required" | "invalid_value" | "too_short" | "too_long") {
  return problem(422, "validation_failed", {
    errors: [{ pointer: "/q", code: problemCode(code) }],
  });
}

/** The `q` of a search body, trimmed. */
function searchText(body: unknown): string {
  const { q } = object(body, ["q"]);
  if (q === undefined) throw invalid("required");
  if (typeof q !== "string" || !q.isWellFormed() || q.includes("\0")) {
    throw invalid("invalid_value");
  }
  const text = q.trim();
  if (Array.from(text).length > MAX_LENGTH) throw invalid("too_long");
  return text;
}

export const searchRoutes = [
  defineRoute({
    operationId: "searchCompetitors",
    method: "post",
    path: "/competitors/search",
    permission: "competitor_page.view_public",
    publicApi: "app-key",
    competitorSearch: true,
    handler: async ({ body, services }) => {
      const words = searchWords(searchText(body));
      if (Array.from(words.join("")).length < MIN_LETTERS) throw invalid("too_short");
      return { body: await findCompetitors(services.db, words) };
    },
  }),
  defineRoute({
    operationId: "searchCompetitions",
    method: "post",
    path: "/competitions/search",
    permission: "competition.view_public",
    handler: async ({ body, services }) => {
      const text = searchText(body);
      if (!text) throw invalid("too_short");
      const now = services.clock.now();
      const find = async (when: When) => {
        const query = {
          when,
          area: null,
          level: null,
          month: null,
          // Composed, as the names are stored: some keyboards send "ä" as "a" and two dots.
          q: fold(text.normalize("NFC")),
          limit: COMPETITION_LIMIT,
          after: null,
        };
        const entries = await loadCalendar(services.db, query, finnishDate(now));
        return calendarPage(entries, COMPETITION_LIMIT, now);
      };
      const [upcoming, past] = await Promise.all([find("upcoming"), find("past")]);
      return {
        body: {
          upcoming: upcoming.items,
          past: past.items,
          hasMore: upcoming.nextKey !== null || past.nextKey !== null,
        },
      };
    },
  }),
];
