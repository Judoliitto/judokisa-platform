import { data } from "react-router";
import { useTranslations } from "use-intl";
import { CompetitorList } from "../components/CompetitorList";
import { LinkPreview } from "../components/LinkPreview";
import { serverApi } from "../lib/api.server";
import { PAGE_CACHE } from "../lib/cache";
import { competitionBack, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/competition-competitors";

// A competition's Competitors tab (features/registration.md §5, BR-REG-024, AC-REG-020). A
// child of the competition page layout, which shows the header and the tabs. Server-rendered
// from the public API, the same for every visitor of an address.

/** The page's tab in the competition layout (routes/competition.tsx). */
export const handle: PageHandle & { tab: "competitors" } = {
  tab: "competitors",
  back: competitionBack,
  listName: () => "competition.tabs.competitors",
};

export function headers() {
  return { "Cache-Control": PAGE_CACHE.minute };
}

export async function loader({ params }: Route.LoaderArgs) {
  const path = { competitionKey: params.slug };
  const [competition, competitors] = await Promise.all([
    serverApi.GET("/competitions/{competitionKey}", { params: { path } }),
    serverApi.GET("/competitions/{competitionKey}/competitors", { params: { path } }),
  ]);
  if (competition.response.status === 404 || competitors.response.status === 404) {
    throw data(null, { status: 404 });
  }
  if (!competition.data) {
    throw new Error(`getCompetition answered ${String(competition.response.status)}`);
  }
  // A cancelled competition has no Competitors tab (BR-CMP-005), so no page either.
  if (!competition.data.tabs.includes("competitors")) throw data(null, { status: 404 });
  if (!competitors.data) {
    throw new Error(`listPublicCompetitors answered ${String(competitors.response.status)}`);
  }
  const { name, level } = competition.data;
  return { name, level, list: competitors.data };
}

export default function CompetitionCompetitors({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("competitors");
  const { name, level, list } = loaderData;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-6 lg:px-10 lg:py-8">
      <LinkPreview title={t("title", { name })} description={t("description", { name })} />
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {/* The competition's name is the h1 of the page layout (routes/competition.tsx). */}
        <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
          {t("heading")}
        </h2>
        {list.waitlistedCount > 0 && (
          <p className="text-meta text-muted">
            {t("waitlistNote", { count: list.waitlistedCount })}
          </p>
        )}
      </div>
      <CompetitorList list={list} level={level} />
    </div>
  );
}
