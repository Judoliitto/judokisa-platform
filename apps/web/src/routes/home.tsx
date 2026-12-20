import { CompetitionCard, Link } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { serverApi } from "../lib/api.server";
import {
  ALL_PARAM,
  FIRST_PAGE,
  PAST_PARAM,
  competitionCard,
  type CalendarTexts,
  type CompetitionSummary,
} from "../lib/calendar";
import type { Route } from "./+types/home";

// Front page: the competition calendar (ux-brief.md F1, features/competitions.md §5).
// Upcoming competitions first, the first 10 and "show all"; the past list on request.
// Server-rendered from the public API: the same page for every visitor of an address.

type When = "upcoming" | "past";

/** One list: the first page, or every page when `all` (BR-CMP-003). */
async function listCompetitions(when: When, all: boolean) {
  const items: CompetitionSummary[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const { data, response } = await serverApi.GET("/competitions", {
      params: { query: { when, limit: all ? 200 : FIRST_PAGE, ...(cursor ? { cursor } : {}) } },
    });
    if (!data) throw new Error(`listCompetitions answered ${String(response.status)}`);
    items.push(...data.items);
    if (!all || data.nextCursor === null) return { items, more: data.nextCursor !== null };
    cursor = data.nextCursor;
  }
  return { items, more: true };
}

export async function loader({ request }: Route.LoaderArgs) {
  const search = new URL(request.url).searchParams;
  const showPast = search.has(PAST_PARAM);
  const all = search.has(ALL_PARAM);
  const [upcoming, past] = await Promise.all([
    listCompetitions("upcoming", all),
    showPast ? listCompetitions("past", all) : null,
  ]);
  return { upcoming, past, all };
}

/** The calendar page's own address with the given lists open. */
function calendarHref(pathname: string, { past, all }: { past: boolean; all: boolean }) {
  // With a value, so the address reads the same on the server and in the browser.
  const params = [past && `${PAST_PARAM}=1`, all && `${ALL_PARAM}=1`].filter(Boolean).join("&");
  return params ? `${pathname}?${params}` : pathname;
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { upcoming, past, all } = loaderData;
  const pathname = locale === "fi" ? "/" : "/en";

  const texts: CalendarTexts = {
    month: (number) => t(`calendar.months.${String(number)}` as "calendar.months.1"),
    level: (code) => t(`calendar.levels.${code}` as "calendar.levels.Muu"),
    registrationOpen: (date) => t("calendar.registrationOpen", { date }),
    registrationFull: () => t("calendar.registrationFull"),
    registrationNotOpenYet: (date) => t("calendar.registrationNotOpenYet", { date }),
    registrationClosed: () => t("calendar.registrationClosed"),
    cancelled: () => t("calendar.cancelled"),
    completed: () => t("calendar.completed"),
  };

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-10 lg:px-10">
      <title>{t("home.title")}</title>
      <meta name="description" content={t("home.description")} />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-display font-extrabold text-navy-600 uppercase italic">
          {t("home.heading")}
        </h1>
        <p className="font-semibold text-navy-800">{t("home.intro")}</p>
      </div>

      <section aria-labelledby="upcoming-heading" className="flex flex-col gap-2">
        <h2
          id="upcoming-heading"
          className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
        >
          {t("calendar.upcomingHeading")}
        </h2>
        {upcoming.items.length === 0 ? (
          <p className="py-5 text-muted">{t("calendar.emptyUpcoming")}</p>
        ) : (
          <ul className="divide-y divide-line border-b border-line">
            {upcoming.items.map((item) => (
              <li key={item.id}>
                <CompetitionCard {...competitionCard(item, locale, texts)} />
              </li>
            ))}
          </ul>
        )}
        {upcoming.more && (
          <p className="pt-2">
            <Link
              variant="standalone"
              href={calendarHref(pathname, { past: past !== null, all: true })}
            >
              {t("calendar.showAll")}
            </Link>
          </p>
        )}
      </section>

      <section
        id="menneet"
        aria-labelledby={past ? "past-heading" : undefined}
        className="flex flex-col gap-4"
      >
        <p>
          <Link
            variant="button"
            href={`${calendarHref(pathname, { past: past === null, all })}#menneet`}
          >
            {past ? t("calendar.hidePast") : t("calendar.showPast")}
          </Link>
        </p>
        {past && (
          <>
            <h2
              id="past-heading"
              className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
            >
              {t("calendar.pastHeading")}
            </h2>
            {past.items.length === 0 ? (
              <p className="text-muted">{t("calendar.emptyPast")}</p>
            ) : (
              <ul className="divide-y divide-line border-b border-line">
                {past.items.map((item) => (
                  <li key={item.id}>
                    <CompetitionCard {...competitionCard(item, locale, texts, true)} />
                  </li>
                ))}
              </ul>
            )}
            {past.more && (
              <p>
                <Link
                  variant="standalone"
                  href={`${calendarHref(pathname, { past: true, all: true })}#menneet`}
                >
                  {t("calendar.showAllPast")}
                </Link>
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
