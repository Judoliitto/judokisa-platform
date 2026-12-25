// Haku (ux-brief.md §3b, features/competitor-record.md §5): competitors by name and competitions
// by name or town, as separate groups. Clubs join them later. What is typed is never in an
// address (BR-REC-011): without JavaScript the form is posted and the server renders the results;
// with it the text is kept in history state, so Back and Forward show each search again.
import { Button, CompetitionCard, Notice, PersonLinkRow, Search, TextField } from "@judokisa/ui";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Form, useLocation, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { LinkPreview } from "../components/LinkPreview";
import { browserApi } from "../lib/api";
import { serverApi } from "../lib/api.server";
import { competitionCard, type CalendarTexts } from "../lib/calendar";
import { webConfig } from "../lib/config.server";
import { pathInLocale } from "../i18n/locale";
import { searchPath, type PageHandle } from "../lib/navigation";
import { MAX_SEARCH, runSearch, searchText, type SearchResults } from "../lib/search";
import type { Route } from "./+types/search";

export const handle: PageHandle = { section: "search" };

const PARAM = "q";

export function loader() {
  return { now: webConfig.clock.now().toISOString() };
}

/** A posted search: the form as the browser sends it without JavaScript. */
export async function action({ request }: Route.ActionArgs) {
  const q = searchText((await request.formData()).get(PARAM));
  return { q, results: q ? await runSearch(serverApi, q) : null };
}

/** The searches made in this tab, by history entry, so that Back shows one without a wait. */
const searched = new Map<string, SearchResults>();

const subscribeToNothing = () => () => undefined;

interface Found {
  /** The history entry that was searched for. */
  key: string;
  /** Null when the search failed. */
  results: SearchResults | null;
}

export default function SearchPage({ loaderData, actionData }: Route.ComponentProps) {
  const t = useTranslations("search");
  const calendar = useTranslations("calendar");
  const locale = useLocale() === "en" ? "en" : "fi";
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = searchPath(locale);

  // History state is the browser's alone: the server's page, and so the first one the browser
  // draws over it, has none of it.
  const isBrowser = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const [found, setFound] = useState<Found | null>(null);
  const state = location.state as { q?: unknown } | null;
  const kept = isBrowser ? searchText(state?.q) : "";

  useEffect(() => {
    if (!kept) return;
    let isCurrent = true;
    const key = location.key;
    void runSearch(browserApi, kept).then(
      (results) => {
        searched.set(key, results);
        if (isCurrent) setFound({ key, results });
      },
      () => {
        if (isCurrent) setFound({ key, results: null });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [kept, location.key]);

  const q = kept || actionData?.q || "";
  const answer = found?.key === location.key ? found : null;
  const results = kept
    ? answer
      ? answer.results
      : (searched.get(location.key) ?? null)
    : (actionData?.results ?? null);
  const failed = kept !== "" && answer !== null && answer.results === null;
  const searching = kept !== "" && !results && !failed;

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
  const now = new Date(loaderData.now);
  const competitors = results?.competitors;
  const competitions = results
    ? [
        ...results.competitions.upcoming.map((item) => ({ item, past: false })),
        ...results.competitions.past.map((item) => ({ item, past: true })),
      ]
    : [];
  // Read out when the results arrive.
  const summary = searching
    ? t("searching")
    : results
      ? [
          competitors && t("competitorCount", { count: competitors.items.length }),
          t("competitionCount", { count: competitions.length }),
        ]
          .filter(Boolean)
          .join(", ")
      : "";

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <LinkPreview title={t("title")} description={t("description")} />
      <h1 className="font-display text-display font-extrabold text-navy-600 uppercase italic">
        {t("title")}
      </h1>
      <Form
        key={q}
        method="post"
        action={pathname}
        role="search"
        aria-label={t("label")}
        className="flex flex-col gap-3 md:flex-row md:items-end"
        // Without JavaScript the browser posts the form as it is, which shows the same results.
        onSubmit={(event) => {
          event.preventDefault();
          const next = searchText(new FormData(event.currentTarget).get(PARAM));
          void navigate(pathname, {
            state: next ? { q: next } : null,
            // The same search again, e.g. after a failure, is no new step to go Back over.
            replace: next === q,
          });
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
            autoComplete="off"
          />
        </div>
        <Button type="submit">{t("submit")}</Button>
      </Form>
      <p role="status" className="sr-only">
        {summary}
      </p>
      {!q && <p className="text-muted">{t("intro")}</p>}
      {searching && <p className="text-muted">{t("searching")}</p>}
      {failed && <Notice tone="error" size="compact" title={t("failed")} isLive />}
      {results && (
        <>
          <Group id="competitors-heading" title={t("competitors")}>
            {!competitors ? (
              <p className="py-5 text-muted">{t("tooShort")}</p>
            ) : competitors.items.length === 0 ? (
              <p className="py-5 text-muted">{t("noCompetitors", { q })}</p>
            ) : (
              <ul className="divide-y divide-line border-b border-line">
                {competitors.items.map((person) => (
                  <li key={person.personId}>
                    <PersonLinkRow
                      href={pathInLocale(`/kilpailijat/${person.personId}`, locale)}
                      name={`${person.firstName} ${person.lastName}`}
                      avatar={person.avatar}
                      avatarBelt={person.avatarBelt}
                      details={person.clubs.map((club) => club.name).join(", ") || undefined}
                    />
                  </li>
                ))}
              </ul>
            )}
            {competitors?.hasMore && <p className="text-muted">{t("narrow")}</p>}
          </Group>
          <Group id="competitions-heading" title={t("competitions")}>
            {competitions.length === 0 ? (
              <p className="py-5 text-muted">{t("noCompetitions", { q })}</p>
            ) : (
              <ul className="divide-y divide-line border-b border-line">
                {competitions.map(({ item, past }) => (
                  <li key={item.id}>
                    <CompetitionCard {...competitionCard(item, locale, texts, now, past)} />
                  </li>
                ))}
              </ul>
            )}
            {results.competitions.hasMore && <p className="text-muted">{t("narrow")}</p>}
          </Group>
        </>
      )}
    </div>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2
        id={id}
        className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
