// Haku (ux-brief.md §3b): the search for competitions by name or town, with the public
// listCompetitions. Competitors and clubs join it with their pages. Server-rendered: the same
// page for every visitor of an address.
import { Button, CompetitionCard, Search, TextField } from "@judokisa/ui";
import { Form, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { LinkPreview } from "../components/LinkPreview";
import { serverApi } from "../lib/api.server";
import { competitionCard, type CalendarTexts } from "../lib/calendar";
import { webConfig } from "../lib/config.server";
import { searchPath, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/search";

export const handle: PageHandle = { section: "search" };

const PARAM = "q";
/** The longest search the API takes. */
const MAX_SEARCH = 100;
/** Of each list; a search that matches more is told to narrow. */
const LIMIT = 50;

export async function loader({ request }: Route.LoaderArgs) {
  const q = (new URL(request.url).searchParams.get(PARAM) ?? "").trim().slice(0, MAX_SEARCH);
  const now = webConfig.clock.now().toISOString();
  if (!q) return { q, now, results: null };
  const list = async (when: "upcoming" | "past") => {
    const { data, response } = await serverApi.GET("/competitions", {
      params: { query: { when, q, limit: LIMIT } },
    });
    if (!data) throw new Error(`listCompetitions answered ${String(response.status)}`);
    return data;
  };
  const [upcoming, past] = await Promise.all([list("upcoming"), list("past")]);
  return {
    q,
    now,
    results: {
      upcoming: upcoming.items,
      past: past.items,
      truncated: upcoming.nextCursor !== null || past.nextCursor !== null,
    },
  };
}

export default function SearchPage({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("search");
  const calendar = useTranslations("calendar");
  const locale = useLocale() === "en" ? "en" : "fi";
  const navigate = useNavigate();
  const { q, results } = loaderData;
  const now = new Date(loaderData.now);
  const pathname = searchPath(locale);
  const texts: CalendarTexts = {
    month: (number) => calendar(`months.${String(number)}` as "months.1"),
    level: (code) => calendar(`levels.${code}` as "levels.Muu"),
    registrationOpen: (date) => calendar("registrationOpen", { date }),
    registrationOpenUndated: () => calendar("registrationOpenUndated"),
    registrationFull: () => calendar("registrationFull"),
    registrationNotOpenYet: (date) => calendar("registrationNotOpenYet", { date }),
    registrationClosed: () => calendar("registrationClosed"),
    cancelled: () => calendar("cancelled"),
    completed: () => calendar("completed"),
  };
  const count = results ? results.upcoming.length + results.past.length : 0;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <LinkPreview title={t("title")} description={t("description")} />
      <h1 className="font-display text-display font-extrabold text-navy-600 uppercase italic">
        {t("title")}
      </h1>
      <Form
        key={q}
        method="get"
        action={pathname}
        role="search"
        aria-label={t("label")}
        className="flex flex-col gap-3 md:flex-row md:items-end"
        // Without JavaScript the browser sends the form as it is, which shows the same page.
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get(PARAM);
          const next = typeof value === "string" ? value.trim() : "";
          void navigate(
            next ? `${pathname}?${new URLSearchParams({ q: next }).toString()}` : pathname,
          );
        }}
      >
        <div className="md:flex-1">
          <TextField
            label={t("label")}
            name={PARAM}
            type="search"
            icon={Search}
            defaultValue={q}
            maxLength={MAX_SEARCH}
          />
        </div>
        <Button type="submit">{t("submit")}</Button>
      </Form>
      {!results ? (
        <p className="text-muted">{t("intro")}</p>
      ) : (
        <section aria-labelledby="results-heading" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b-2 border-navy-600 pb-2">
            <h2
              id="results-heading"
              className="font-display text-section font-extrabold text-navy-600 uppercase italic"
            >
              {t("results")}
            </h2>
            <p role="status" className="text-meta text-muted">
              {t("count", { count })}
            </p>
          </div>
          {count === 0 ? (
            <p className="py-5 text-muted">{t("none")}</p>
          ) : (
            <ul className="divide-y divide-line border-b border-line">
              {results.upcoming.map((item) => (
                <li key={item.id}>
                  <CompetitionCard {...competitionCard(item, locale, texts, now)} />
                </li>
              ))}
              {results.past.map((item) => (
                <li key={item.id}>
                  <CompetitionCard {...competitionCard(item, locale, texts, now, true)} />
                </li>
              ))}
            </ul>
          )}
          {results.truncated && <p className="text-muted">{t("truncated")}</p>}
        </section>
      )}
    </div>
  );
}
