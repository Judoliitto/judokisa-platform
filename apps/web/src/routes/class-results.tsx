import { ChevronLeft, ChevronRight, ClassResults, Link } from "@judokisa/ui";
import type { ResultsChoices } from "@judokisa/ui";
import { data, redirect } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { useResultsLabels } from "../components/results/labels";
import { serverApi } from "../lib/api.server";
import { useViewKey } from "../lib/came-from";
import {
  className,
  classSubpage,
  drawSystem,
  matchCounts,
  neighbours,
  standingsPoints,
} from "../lib/class-results";
import { competitionPath, inLocale } from "../lib/competition";
import { competitorPath, type PageHandle } from "../lib/navigation";
import { classTitle } from "../lib/results-tab";
import { saveResultsView, useResultsView } from "../lib/results-view";
import type { Route } from "./+types/class-results";

// The results of one class (features/results-interface.md §5, BR-RES-001 to BR-RES-014):
// placements, then the matches. Server-rendered from the public API, the same for every visitor.
// Never indexed (BR-RES-007), and no link preview tags: a chat service would keep the names.

export const handle: PageHandle = {
  back: ({ locale, params }) => ({
    href: competitionPath(params["slug"] ?? "", locale, "/tulokset"),
    name: "resultsClass.back",
  }),
  listName: ({ matches, openWeight }) => {
    // The class's own title, e.g. "T18 −57 kg".
    const shown = matches
      .map(
        (match) => match.loaderData as { results?: Parameters<typeof classTitle>[0] } | undefined,
      )
      .find((loaded) => loaded?.results)?.results;
    return shown ? { text: classTitle(shown, openWeight) } : "resultsClass.back";
  },
};

// The same for every unknown, unpublished and resultless address, and never cached.
const notFound = () =>
  data(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

export async function loader({ params, request }: Route.LoaderArgs) {
  const { data: competition, response } = await serverApi.GET("/competitions/{competitionKey}", {
    params: { path: { competitionKey: params.slug } },
  });
  if (response.status === 404) throw notFound();
  if (!competition) throw new Error(`getCompetition answered ${String(response.status)}`);
  // As the competition page: an old address leads to the current one.
  if (response.redirected && competition.slug !== params.slug) {
    const { pathname, search } = new URL(request.url);
    throw redirect(pathname.replace(/(\/kilpailut\/)[^/]+/, "$1" + competition.slug) + search, 308);
  }

  const competitionId = competition.id;
  const [one, all] = await Promise.all([
    serverApi.GET("/competitions/{competitionId}/results/{classKey}", {
      params: { path: { competitionId, classKey: params.classKey } },
    }),
    serverApi.GET("/competitions/{competitionId}/results", {
      params: { path: { competitionId } },
    }),
  ]);
  if (one.response.status === 404 || all.response.status === 404) throw notFound();
  const { data: results } = one;
  const { data: list } = all;
  if (!results || !list) {
    const statuses = [one.response.status, all.response.status].join(" and ");
    throw new Error(`The results answered ${statuses}`);
  }
  const { previous, next } = neighbours(list.classes, results.key);
  const beside = (other: typeof previous) =>
    other && {
      key: other.key,
      name: other.name,
      category: other.category,
      weightClass: other.weightClass,
    };

  return data(
    {
      competition: { slug: competition.slug, name: competition.name },
      results,
      previous: beside(previous),
      next: beside(next),
    },
    // The cache class public-live (api/conventions.md §10), and no indexing (BR-RES-007).
    { headers: { "Cache-Control": "public, max-age=5", "X-Robots-Tag": "noindex" } },
  );
}

/** Only an answer that the loader gave is cached: an error in a data request comes here too. */
export function headers({ loaderHeaders, errorHeaders }: Route.HeadersArgs) {
  const given = errorHeaders ?? loaderHeaders;
  return given.has("Cache-Control") ? given : { "Cache-Control": "private, no-store" };
}

/** The view and round chosen on a class page, by history entry. Written by the reader only. */
const classChoices = new Map<string, ResultsChoices>();

type Beside = Awaited<ReturnType<typeof loader>>["data"]["previous"];

export default function ClassResultsPage({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("resultsClass");
  const locale = useLocale();
  const labels = useResultsLabels();
  const { competition, results, previous, next } = loaderData;
  const viewKey = useViewKey();
  const lastView = useResultsView();
  const choices = classChoices.get(viewKey);
  const view = choices?.view ?? lastView;
  const texts = {
    openWeight: t("openWeight"),
    weight: (weight: string) => t("weight", { weight }),
  };
  const name = className(results, texts);
  const category = results.category && inLocale(results.category.name, locale);
  const { count, done } = matchCounts(results.matches);
  const system = drawSystem(results.structure);
  const facts = [
    t("competitors", { count: results.competitors.length }),
    count > 0 &&
      (results.status === "finished"
        ? t("matchCount", { count: done })
        : t("fought", { done, count })),
    system && t(`system.${system}`),
  ].filter(Boolean);

  const classLink = (other: NonNullable<Beside>, direction: "previous" | "next") => (
    <Link
      variant="action"
      href={competitionPath(competition.slug, locale, classSubpage(other.key))}
    >
      <span className="inline-flex items-center gap-1">
        {direction === "previous" && <ChevronLeft aria-hidden="true" className="size-5" />}
        <span className="sr-only">{t(direction)} </span>
        {className(other, texts)}
        {direction === "next" && <ChevronRight aria-hidden="true" className="size-5" />}
      </span>
    </Link>
  );

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-6 lg:px-10 lg:py-10">
      <title>{t("title", { name, competition: competition.name })}</title>
      <meta name="robots" content="noindex" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-meta wrap-anywhere text-muted">
          {competition.name}
          {category && (
            <>
              {" · "}
              <span lang={category.finnishOnly ? "fi" : undefined}>{category.text}</span>
            </>
          )}
        </p>
        <h1 className="font-display text-title font-extrabold wrap-anywhere text-navy-600 italic">
          {name}
        </h1>
        <p className="text-meta text-muted">{facts.join(" · ")}</p>
      </div>
      {/* A new class starts from the view chosen last and its own first round; Back to one keeps
          both. */}
      <ClassResults
        key={results.key}
        initialChoices={{ ...choices, ...(view && { view }) }}
        onChoices={(changed) => {
          classChoices.set(viewKey, { ...classChoices.get(viewKey), ...changed });
          if (changed.view) saveResultsView(changed.view);
        }}
        results={results}
        labels={labels}
        competitorHref={(personId) => competitorPath(locale, personId)}
        standingsPoints={standingsPoints}
      />
      {(previous || next) && (
        <nav
          aria-label={t("otherClasses")}
          className="flex flex-wrap justify-between gap-3 border-t border-line pt-2"
        >
          {previous ? classLink(previous, "previous") : <span />}
          {next && classLink(next, "next")}
        </nav>
      )}
    </div>
  );
}
