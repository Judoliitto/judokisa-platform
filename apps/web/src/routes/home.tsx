import {
  Button,
  CompetitionCard,
  HiddenField,
  Link,
  PageHero,
  Search,
  Select,
  TextField,
} from "@judokisa/ui";
import { useEffect, useRef } from "react";
import { Form, useLocation, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { LinkPreview } from "../components/LinkPreview";
import { PAGE_CACHE } from "../lib/cache";
import { webConfig } from "../lib/config.server";
import { serverApi } from "../lib/api.server";
import {
  ALL_PARAM,
  FIRST_PAGE,
  PAST_PARAM,
  competitionCard,
  type CalendarTexts,
  type CompetitionSummary,
} from "../lib/calendar";
import {
  AREAS,
  FILTER_PARAMS,
  LEVELS,
  filterParams,
  filterQuery,
  hasFilters,
  monthOptions,
  readFilters,
  type Filters,
} from "../lib/filters";
import heroPhone from "../assets/front-page-hero-phone.webp";
import heroWeb from "../assets/front-page-hero.webp";
import type { Route } from "./+types/home";

// Front page: the competition calendar (ux-brief.md F1, features/competitions.md §5).
// The photo and the search on top; the area, level and month filters have fields on the web only,
// but an address that has them works everywhere. Upcoming competitions first, the first 10
// and "show all"; the past list on request. The filters apply to both lists.
// Server-rendered from the public API: the same page for every visitor of an address.

type When = "upcoming" | "past";
type FilterQuery = ReturnType<typeof filterQuery>;

/** Every competition of a list (BR-CMP-003 "show all"); upcoming lists stay short. */
async function listAll(when: When, filters: FilterQuery) {
  const items: CompetitionSummary[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const { data, response } = await serverApi.GET("/competitions", {
      params: { query: { when, ...filters, limit: 200, ...(cursor ? { cursor } : {}) } },
    });
    if (!data) throw new Error(`listCompetitions answered ${String(response.status)}`);
    items.push(...data.items);
    if (data.nextCursor === null) return items;
    cursor = data.nextCursor;
  }
  return items;
}

/** The first page of the past list, which grows every year, or all of it. */
async function listPast(filters: FilterQuery, all: boolean) {
  if (all) return { items: await listAll("past", filters), more: false };
  const { data, response } = await serverApi.GET("/competitions", {
    params: { query: { when: "past", ...filters, limit: FIRST_PAGE } },
  });
  if (!data) throw new Error(`listCompetitions answered ${String(response.status)}`);
  return { items: data.items, more: data.nextCursor !== null };
}

export function headers() {
  return { "Cache-Control": PAGE_CACHE.minute };
}

export async function loader({ request }: Route.LoaderArgs) {
  const search = new URL(request.url).searchParams;
  const showPast = search.has(PAST_PARAM);
  const all = search.has(ALL_PARAM);
  const filters = readFilters(search);
  const query = filterQuery(filters);
  // The unfiltered upcoming list also gives the months to offer in the month filter.
  const [everyUpcoming, matches, past] = await Promise.all([
    listAll("upcoming", {}),
    hasFilters(filters) ? listAll("upcoming", query) : null,
    showPast ? listPast(query, all) : null,
  ]);
  const upcomingItems = matches ?? everyUpcoming;
  return {
    now: webConfig.clock.now().toISOString(),
    upcoming: {
      items: all ? upcomingItems : upcomingItems.slice(0, FIRST_PAGE),
      more: !all && upcomingItems.length > FIRST_PAGE,
      total: upcomingItems.length,
    },
    past,
    all,
    filters,
    months: monthOptions(everyUpcoming, filters.month),
  };
}

/** The calendar page's own address with the given filters and lists open. */
function calendarHref(
  pathname: string,
  { filters, past, all }: { filters: Filters | null; past: boolean; all: boolean },
) {
  const params = new URLSearchParams(filters ? filterParams(filters) : []);
  // With a value, so the address reads the same on the server and in the browser.
  if (past) params.set(PAST_PARAM, "1");
  if (all) params.set(ALL_PARAM, "1");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { upcoming, past, all, filters, months } = loaderData;
  const now = new Date(loaderData.now);
  const pathname = locale === "fi" ? "/" : "/en";
  const { search } = useLocation();
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current) {
      formRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
      submitted.current = false;
    }
  }, [search]);
  const navigate = useNavigate();
  const filtered = hasFilters(filters);

  const monthLabel = (month: string) =>
    t("calendar.filters.monthOption", {
      month: t(`calendar.monthNames.${String(Number(month.slice(5)))}` as "calendar.monthNames.1"),
      year: month.slice(0, 4),
    });

  const texts: CalendarTexts = {
    month: (number) => t(`calendar.months.${String(number)}` as "calendar.months.1"),
    level: (code) => t(`calendar.levels.${code}` as "calendar.levels.Muu"),
    registrationOpen: (date) => t("calendar.registrationOpen", { date }),
    registrationOpenUndated: () => t("calendar.registrationOpenUndated"),
    registrationFull: () => t("calendar.registrationFull"),
    registrationNotOpenYet: (date) => t("calendar.registrationNotOpenYet", { date }),
    registrationClosed: () => t("calendar.registrationClosed"),
    cancelled: () => t("calendar.cancelled"),
    completed: () => t("calendar.completed"),
  };

  const shownFilters = [
    filters.area && t(`calendar.areas.${filters.area}` as "calendar.areas.south"),
    filters.level && texts.level(filters.level),
    filters.month && monthLabel(filters.month),
  ].filter((name) => name !== null);

  return (
    <div className="flex flex-col gap-8 pb-10">
      <LinkPreview title={t("home.title")} description={t("home.description")} />
      <PageHero
        heading={t("home.heading")}
        intro={t("home.intro")}
        image={{ web: heroWeb, phone: heroPhone }}
      >
        <Form
          key={search}
          ref={formRef}
          method="get"
          action={pathname}
          preventScrollReset
          // Leaves the empty fields out of the address. Without JavaScript the browser sends
          // the form as it is, which shows the same page.
          onSubmit={(event) => {
            event.preventDefault();
            const params = new URLSearchParams();
            for (const [name, value] of new FormData(event.currentTarget)) {
              if (typeof value === "string" && value.trim() !== "")
                params.append(name, value.trim());
            }
            const query = params.toString();
            submitted.current = (query ? `?${query}` : "") !== search;
            void navigate(query ? `${pathname}?${query}` : pathname, { preventScrollReset: true });
          }}
          role="search"
          aria-label={t("calendar.filters.label")}
          className="flex flex-wrap items-center gap-2 rounded-sm border-2 border-navy-600 bg-bg p-2 lg:gap-3 lg:p-3 shadow-search"
        >
          {/* With very large text the button goes under the field (BR-UI-008). */}
          <div className="min-w-0 flex-1 basis-line-part">
            <TextField
              label={t("calendar.filters.search")}
              labelHidden
              placeholder={t("calendar.filters.search")}
              name={FILTER_PARAMS.q}
              type="search"
              icon={Search}
              defaultValue={filters.q ?? ""}
              maxLength={100}
            />
          </div>
          {/* Hidden on the phone, they still send the filters of the address. */}
          <div className="hidden flex-wrap items-center gap-2 lg:flex">
            <Select
              label={t("calendar.filters.area")}
              labelHidden
              name={FILTER_PARAMS.area}
              defaultValue={filters.area ?? ""}
              options={[
                { value: "", label: t("calendar.filters.allAreas") },
                ...AREAS.map((area) => ({
                  value: area,
                  label: t(`calendar.areas.${area}` as "calendar.areas.south"),
                })),
              ]}
            />
            <Select
              label={t("calendar.filters.level")}
              labelHidden
              name={FILTER_PARAMS.level}
              defaultValue={filters.level ?? ""}
              options={[
                { value: "", label: t("calendar.filters.allLevels") },
                ...LEVELS.map((level) => ({ value: level, label: texts.level(level) })),
              ]}
            />
            <Select
              label={t("calendar.filters.month")}
              labelHidden
              name={FILTER_PARAMS.month}
              defaultValue={filters.month ?? ""}
              options={[
                { value: "", label: t("calendar.filters.allMonths") },
                ...months.map((month) => ({ value: month, label: monthLabel(month) })),
              ]}
            />
          </div>
          {past && <HiddenField name={PAST_PARAM} value="1" />}
          <Button type="submit">{t("calendar.filters.submit")}</Button>
        </Form>
      </PageHero>

      <div className="mx-auto flex w-full max-w-page flex-col gap-8 px-4 lg:px-10">
        <section aria-labelledby="upcoming-heading" className="flex flex-col gap-2">
          <h2
            id="upcoming-heading"
            className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
          >
            {t("calendar.upcomingHeading")}
          </h2>
          <p role="status" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-meta">
            {filtered && (
              <>
                <span className="font-semibold">
                  {t("calendar.filters.resultCount", { count: upcoming.total })}
                </span>
                {/* The phone has no fields that show the filters of the address. */}
                {shownFilters.length > 0 && (
                  <span className="lg:hidden">
                    {t("calendar.filters.active", { filters: shownFilters.join(" · ") })}
                  </span>
                )}
                <Link
                  href={calendarHref(pathname, { filters: null, past: past !== null, all: false })}
                >
                  {t("calendar.filters.clear")}
                </Link>
              </>
            )}
          </p>
          {upcoming.items.length === 0 ? (
            <p className="py-5 text-muted">
              {filtered ? t("calendar.filters.noMatches") : t("calendar.emptyUpcoming")}
            </p>
          ) : (
            <ul className="divide-y divide-line border-b border-line">
              {upcoming.items.map((item) => (
                <li key={item.id}>
                  <CompetitionCard {...competitionCard(item, locale, texts, now)} />
                </li>
              ))}
            </ul>
          )}
          {upcoming.more && (
            <p className="pt-2">
              <Link
                variant="standalone"
                href={calendarHref(pathname, { filters, past: past !== null, all: true })}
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
              href={`${calendarHref(pathname, { filters, past: past === null, all })}#menneet`}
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
                <p className="text-muted">
                  {filtered ? t("calendar.filters.noMatches") : t("calendar.emptyPast")}
                </p>
              ) : (
                <ul className="divide-y divide-line border-b border-line">
                  {past.items.map((item) => (
                    <li key={item.id}>
                      <CompetitionCard {...competitionCard(item, locale, texts, now, true)} />
                    </li>
                  ))}
                </ul>
              )}
              {past.more && (
                <p>
                  <Link
                    variant="standalone"
                    href={`${calendarHref(pathname, { filters, past: true, all: true })}#menneet`}
                  >
                    {t("calendar.showAllPast")}
                  </Link>
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
