import { Link, Notice, StatusBadge, TabNav } from "@judokisa/ui";
import { Outlet, data, redirect, useMatches } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { webConfig } from "../lib/config.server";
import { serverApi } from "../lib/api.server";
import {
  CHIP_TONE,
  inLocale,
  registrationView,
  tabLinks,
  type CompetitionOverview,
  type CompetitionTab,
  competitionPath,
} from "../lib/competition";
import { formatDateRange } from "../lib/dates";
import { pathInLocale } from "../i18n/locale";
import { useRegistrationChip } from "../lib/competition-texts";
import { homePath, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/competition";

// The competition page (ux-brief.md F1, features/competitions.md §5): the header band with
// the name, dates, place and state, the cancelled banner, and the tabs (BR-CMP-005). Each tab
// is a child route: the overview, and the video page (#43). Server-rendered from the public
// API, the same for every visitor of an address.

export const handle: PageHandle = {
  section: "competitions",
  back: ({ locale }) => ({ href: homePath(locale), name: "nav.competitions" }),
  // The breadcrumb in the header band, on every tab.
  ownBackLink: true,
};

export async function loader({ params, request }: Route.LoaderArgs) {
  const { data: competition, response } = await serverApi.GET("/competitions/{competitionKey}", {
    params: { path: { competitionKey: params.slug } },
  });
  // Not public, or unknown: the normal 404 page (BR-CMP-001).
  if (response.status === 404) throw data(null, { status: 404 });
  if (!competition) throw new Error(`getCompetition answered ${String(response.status)}`);
  // The server client follows API redirects. Keep the language, tab and query
  // when sending a visitor with an old bookmark to the current address.
  if (response.redirected && competition.slug !== params.slug) {
    const { pathname, search } = new URL(request.url);
    throw redirect(pathname.replace(/(\/kilpailut\/)[^/]+/, "$1" + competition.slug) + search, 308);
  }
  return { competition, now: webConfig.clock.now().toISOString() };
}

/** The tab a child route shows, from its `handle` (`{ tab: "video" }`); the overview otherwise. */
function useCurrentTab(): CompetitionTab {
  const matches = useMatches();
  for (const match of matches.toReversed()) {
    const handle = match.handle as { tab?: CompetitionTab } | undefined;
    if (handle?.tab) return handle.tab;
  }
  return "overview";
}

export default function CompetitionLayout({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("competition");
  const tc = useTranslations("calendar");
  const locale = useLocale();
  const { competition } = loaderData;
  const current = useCurrentTab();
  const view = registrationView(competition, new Date(loaderData.now));
  const chip = useRegistrationChip(view);
  const cancelled = competition.status === "cancelled";
  const place = [competition.venueName, competition.city].filter(Boolean).join(", ");
  const label = [
    tc(`levels.${competition.level}` as "levels.Muu"),
    competition.area && t(`areas.${competition.area}` as "areas.west"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      {cancelled && (
        <Notice tone="error" variant="banner" title={t("cancelledTitle")}>
          {competition.cancellationReason && (
            <CancellationReason reason={competition.cancellationReason} />
          )}
        </Notice>
      )}
      <div data-surface="navy" className="bg-navy-600 text-on-navy">
        <div className="mx-auto flex max-w-page flex-col gap-2 px-4 pt-5 pb-6 lg:gap-3 lg:px-10 lg:pt-6 lg:pb-8">
          <nav aria-label={t("breadcrumbLabel")} className="hidden text-meta lg:block">
            <ol className="flex flex-wrap gap-2">
              <li>
                <Link variant="onNavy" href={pathInLocale("/", locale)}>
                  {t("breadcrumbCompetitions")}
                </Link>
                <span aria-hidden="true" className="pl-2 text-on-navy-muted">
                  /
                </span>
              </li>
              {current === "overview" ? (
                <li aria-current="page" className="text-on-navy-muted">
                  {competition.name}
                </li>
              ) : (
                <li>
                  {/* The page above the other tabs (BR-UI-014). */}
                  <Link variant="onNavy" href={competitionPath(competition.slug, locale)}>
                    {competition.name}
                  </Link>
                </li>
              )}
            </ol>
          </nav>
          <p className="text-label font-extrabold tracking-wide text-sky-300 uppercase">{label}</p>
          <h1
            className={
              cancelled
                ? "font-display text-title font-extrabold hyphens-auto italic line-through lg:uppercase"
                : "font-display text-title font-extrabold hyphens-auto italic lg:uppercase"
            }
          >
            {competition.name}
          </h1>
          <div className="flex flex-col items-start gap-2 lg:flex-row lg:items-center lg:gap-4">
            <p>
              {[formatDateRange(competition.startsOn, competition.endsOn, locale), place]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <StatusBadge tone={CHIP_TONE[view.kind]} variant="chip">
              {chip}
            </StatusBadge>
          </div>
        </div>
      </div>
      <TabNav
        label={t("tabsLabel")}
        items={tabLinks(competition, locale, current).map((link) => ({
          href: link.href,
          label: t(`tabs.${link.tab}` as "tabs.overview"),
          current: link.current,
        }))}
      />
      <Outlet />
    </>
  );
}

function CancellationReason({
  reason,
}: {
  reason: NonNullable<CompetitionOverview["cancellationReason"]>;
}) {
  const t = useTranslations("competition");
  const locale = useLocale();
  const { text, finnishOnly } = inLocale(reason, locale);
  return (
    <p>
      <span lang={finnishOnly ? "fi" : undefined}>{text}</span>
      {finnishOnly && <span> ({t("finnishOnly")})</span>}
    </p>
  );
}
