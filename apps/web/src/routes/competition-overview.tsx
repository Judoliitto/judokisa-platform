import { useEffect, useState, type ReactNode } from "react";
import { CapacityBar, Link, Notice, RegistrationPanel } from "@judokisa/ui";
import { data, useRouteLoaderData } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { PAGE_CACHE } from "../lib/cache";
import {
  PANEL_TONE,
  competitionPath,
  countdown,
  dateAndTime,
  directionsHref,
  inLocale,
  registrationView,
  type CompetitionOverview,
  type RegistrationView,
} from "../lib/competition";
import { useRegistrationChip } from "../lib/competition-texts";
import { serverApi } from "../lib/api.server";
import { formatDateRange } from "../lib/dates";
import { CategoryList } from "../components/CategoryList";
import { LinkPreview } from "../components/LinkPreview";
import { REGISTRATION_SUBPAGE } from "../lib/registration";
import type { loader as competitionLoader } from "./competition";
import type { Route } from "./+types/competition-overview";

// The competition's Overview tab (ux-brief.md F1 step 2; features/competitions.md §5
// "Overview", BR-CMP-004): registration state, the categories, key facts and the venue. The
// competition comes from the page's layout route (routes/competition.tsx).

export const handle = { tab: "overview" };

export function headers() {
  return { "Cache-Control": PAGE_CACHE.minute };
}

export async function loader({ params }: Route.LoaderArgs) {
  const [{ data: categories, response }, resultCounts] = await Promise.all([
    serverApi.GET("/competitions/{competitionKey}/categories", {
      params: { path: { competitionKey: params.slug } },
    }),
    loadResultCounts(params.slug),
  ]);
  if (response.status === 404) throw data(null, { status: 404 });
  if (!categories) throw new Error(`listCompetitionCategories answered ${String(response.status)}`);
  return { categories: categories.items, resultCounts };
}

interface ResultCounts {
  classes: number;
  competitors: number;
}

/** How many classes and competitors the results of a completed competition have, if any. */
async function loadResultCounts(slug: string): Promise<ResultCounts | null> {
  const { data: competition } = await serverApi.GET("/competitions/{competitionKey}", {
    params: { path: { competitionKey: slug } },
  });
  if (competition?.status !== "completed" || !competition.tabs.includes("results")) return null;
  const { data: results } = await serverApi.GET("/competitions/{competitionId}/results", {
    params: { path: { competitionId: competition.id } },
  });
  // The page works without the counts, so a failure only leaves them out.
  if (!results) return null;
  return {
    classes: results.classes.length,
    competitors: results.classes.reduce((sum, one) => sum + one.competitorCount, 0),
  };
}

export default function CompetitionOverviewPage({ loaderData }: Route.ComponentProps) {
  const loaded = useRouteLoaderData<typeof competitionLoader>("routes/competition");
  if (!loaded) throw new Error("The competition layout did not load");
  const { competition } = loaded;
  const t = useTranslations("competition");
  const tc = useTranslations("calendar");
  const locale = useLocale();
  const view = registrationView(competition, new Date(loaded.now));
  const chip = useRegistrationChip(view);
  const place = [competition.venueName, competition.city].filter(Boolean).join(", ");
  const dates = formatDateRange(competition.startsOn, competition.endsOn, locale);

  return (
    <div className="mx-auto flex max-w-page flex-col gap-10 px-4 py-6 lg:flex-row lg:gap-12 lg:px-10 lg:py-8">
      <LinkPreview
        title={t("pageTitle", { name: competition.name })}
        heading={competition.name}
        description={[dates, place, tc(`levels.${competition.level}` as "levels.Muu"), chip]
          .filter(Boolean)
          .join(" · ")}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-10">
        <Registration
          competition={competition}
          view={view}
          resultCounts={loaderData.resultCounts}
        />
        {competition.status !== "cancelled" && loaderData.categories.length > 0 && (
          <section aria-labelledby="categories-heading" className="flex flex-col gap-3">
            <SectionHeading id="categories-heading">{t("categoriesHeading")}</SectionHeading>
            <CategoryList
              categories={loaderData.categories}
              year={Number(competition.startsOn.slice(0, 4))}
              showEmptyCounts={view.kind !== "not_open_yet"}
            />
          </section>
        )}
        {competition.status !== "cancelled" && <KeyFacts competition={competition} />}
      </div>
      <aside aria-labelledby="venue-heading" className="flex flex-col gap-3 lg:w-side lg:shrink-0">
        <SectionHeading id="venue-heading">{t("venueHeading")}</SectionHeading>
        <p className="font-semibold">
          {[competition.venueName, competition.streetAddress, competition.city]
            .filter(Boolean)
            .join(", ") || t("venueMissing")}
        </p>
        {directionsHref(competition) && (
          <p>
            <Link variant="standalone" href={directionsHref(competition) ?? ""}>
              {t("directions")}
            </Link>
          </p>
        )}
      </aside>
    </div>
  );
}

function SectionHeading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="border-l-4 border-sky-500 pl-3 font-display text-section font-extrabold text-navy-600 italic lg:uppercase"
    >
      {children}
    </h2>
  );
}

/** Time left in the last 7 days; shown after the page has loaded, so a cached page is never stale. */
function Countdown({ closesAt }: { closesAt: string }) {
  const t = useTranslations("competition");
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const left = now && countdown(closesAt, now);
  if (!left) return null;
  return (
    <span className="inline-block rounded-sm bg-success-bg px-2 py-1 text-meta font-bold text-success-fg">
      {t("registration.countdown", left)}
    </span>
  );
}

function Registration({
  competition,
  view,
  resultCounts,
}: {
  competition: CompetitionOverview;
  view: RegistrationView;
  resultCounts: ResultCounts | null;
}) {
  const t = useTranslations("competition");
  const tr = useTranslations("competitionResults");
  const locale = useLocale();
  if (view.kind === "cancelled") return null;
  if (view.kind === "completed") {
    // Results come first on a completed competition (features/competitions.md §5, Q169); until
    // they are published it says so (results-interface.md §5).
    const hasResults = competition.tabs.includes("results");
    return (
      <Notice tone="info" isLead title={t("registration.completedHeading")}>
        {/* The link's 44 px target has room of its own under the text, taken off the padding. */}
        <div
          className={`flex flex-col lg:flex-row lg:flex-wrap lg:items-baseline lg:gap-x-6 ${hasResults ? "-mb-2" : ""}`}
        >
          {resultCounts && (
            <p>
              {[
                tr("classCount", { count: resultCounts.classes }),
                tr("competitorCount", { count: resultCounts.competitors }),
              ].join(" · ")}
            </p>
          )}
          {hasResults ? (
            <p>
              <Link variant="action" href={competitionPath(competition.slug, locale, "/tulokset")}>
                {t("registration.seeResults")}
              </Link>
            </p>
          ) : (
            <p>{t("registration.resultsMissing")}</p>
          )}
        </div>
      </Notice>
    );
  }

  const capacity =
    competition.maxEntries === null ? (
      <p className="text-meta text-muted">
        {t("registration.registeredCount", { count: competition.registeredCount })}
      </p>
    ) : (
      <div className="flex flex-col gap-2">
        <CapacityBar
          value={competition.registeredCount}
          max={competition.maxEntries}
          tone={view.kind === "full" ? "warning" : "navy"}
        />
        <p className="text-meta text-muted">
          {t("registration.registered", {
            count: competition.registeredCount,
            max: competition.maxEntries,
          })}
        </p>
      </div>
    );
  const changes = competition.changesAllowedUntil && (
    <p className="text-meta text-muted">
      {t("registration.changesUntil", dateAndTime(competition.changesAllowedUntil, locale))}
    </p>
  );

  // Open and full both take entries; a full competition puts them on the waiting list.
  const register = (
    <Link variant="primary" href={competitionPath(competition.slug, locale, REGISTRATION_SUBPAGE)}>
      <span className="unskew-control">{t("registration.register")}</span>
    </Link>
  );

  switch (view.kind) {
    case "open":
      return (
        <RegistrationPanel
          tone={PANEL_TONE.open}
          label={t("registration.label")}
          heading={t("registration.openHeading")}
          action={register}
        >
          {view.closesAt && (
            <div className="flex flex-wrap items-center gap-3">
              <p>{t("registration.openUntil", dateAndTime(view.closesAt, locale))}</p>
              <Countdown closesAt={view.closesAt} />
            </div>
          )}
          {capacity}
          {changes}
        </RegistrationPanel>
      );
    case "full":
      return (
        <RegistrationPanel
          tone={PANEL_TONE.full}
          label={t("registration.label")}
          heading={t("registration.fullHeading")}
          action={register}
        >
          {view.closesAt && <p>{t("registration.closes", dateAndTime(view.closesAt, locale))}</p>}
          {capacity}
          <p className="text-meta text-muted">{t("registration.fullText")}</p>
        </RegistrationPanel>
      );
    case "not_open_yet":
      return (
        <RegistrationPanel
          tone={PANEL_TONE.not_open_yet}
          label={t("registration.label")}
          heading={t("registration.notOpenHeading")}
        >
          {view.opensAt && <p>{t("registration.opens", dateAndTime(view.opensAt, locale))}</p>}
        </RegistrationPanel>
      );
    default:
      return (
        <RegistrationPanel
          tone={PANEL_TONE.closed}
          label={t("registration.label")}
          heading={t("registration.closedHeading")}
        >
          {capacity}
        </RegistrationPanel>
      );
  }
}

function KeyFacts({ competition }: { competition: CompetitionOverview }) {
  const t = useTranslations("competition");
  const locale = useLocale();
  const rows: { label: string; value: ReactNode }[] = [];
  const bilingual = (label: string, value: CompetitionOverview["weighIn"]) => {
    if (!value) return;
    const { text, finnishOnly } = inLocale(value, locale);
    rows.push({
      label,
      value: (
        <>
          <span lang={finnishOnly ? "fi" : undefined}>{text}</span>
          {finnishOnly && <span className="text-muted"> ({t("finnishOnly")})</span>}
        </>
      ),
    });
  };
  bilingual(t("facts.weighIn"), competition.weighIn);
  bilingual(t("facts.entryFee"), competition.entryFee);
  bilingual(t("facts.paymentInstructions"), competition.paymentInstructions);
  if (competition.tatamiCount !== null) {
    rows.push({ label: t("facts.tatami"), value: String(competition.tatamiCount) });
  }
  if (competition.referees) {
    rows.push({
      label: t("facts.referees"),
      value: t("facts.refereesValue", competition.referees),
    });
  }
  if (competition.previousEdition) {
    rows.push({
      label: t("facts.previousEdition"),
      value: (
        <Link href={competitionPath(competition.previousEdition.slug, locale)}>
          {competition.previousEdition.name}
        </Link>
      ),
    });
  }
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="facts-heading" className="flex flex-col gap-3">
      <SectionHeading id="facts-heading">{t("facts.heading")}</SectionHeading>
      <dl className="divide-y divide-line border-t border-line">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-col gap-1 py-3 md:flex-row md:gap-6 lg:py-4">
            <dt className="font-semibold text-muted md:shrink-0 md:basis-1/3">{row.label}</dt>
            <dd className="min-w-0 flex-1 hyphens-auto">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
