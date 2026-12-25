import { Avatar } from "@judokisa/ui";
import { data } from "react-router";
import { useTranslations } from "use-intl";
import {
  AchievementTiles,
  CompetitionHistory,
  RecordSection,
  WinsByScore,
} from "../components/record/parts";
import { serverApi } from "../lib/api.server";
import { searchPath, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/competitor";

// A competitor's public page (features/competitor-record.md §5, BR-REC-001 to BR-REC-004).
// Server-rendered from the public API, the same for every visitor, the competitor included.
// Losses and matches are never here: the loader's data is in the page's source (BR-REC-002).
// No link preview tags: a chat service would keep them after the page is hidden.

export const handle: PageHandle = {
  back: ({ locale }) => ({ href: searchPath(locale), name: "nav.search" }),
};

export async function loader({ params }: Route.LoaderArgs) {
  const { data: competitor, response } = await serverApi.GET("/competitors/{personId}", {
    params: { path: { personId: params.personId } },
  });
  // The same whatever the reason (BR-REC-003), and never cached (BR-REC-008). In a page request the
  // root route passes these headers on, because the error page is drawn there.
  if (response.status === 404) {
    throw data(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!competitor) throw new Error(`getCompetitorPage answered ${String(response.status)}`);
  // The cache class public-live (api/conventions.md §10), and no indexing (BR-REC-004).
  return data(competitor, {
    headers: { "Cache-Control": "public, max-age=5", "X-Robots-Tag": "noindex" },
  });
}

/** Only an answer that the loader gave is cached: an error in a data request comes here too. */
export function headers({ loaderHeaders, errorHeaders }: Route.HeadersArgs) {
  const given = errorHeaders ?? loaderHeaders;
  return given.has("Cache-Control") ? given : { "Cache-Control": "private, no-store" };
}

export default function CompetitorPage({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("competitorRecord");
  const { firstName, lastName, clubs, summary, history } = loaderData;
  const name = `${firstName} ${lastName}`;

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-6 lg:px-10 lg:py-10">
      <title>{t("title", { name })}</title>
      <meta name="robots" content="noindex" />
      {/* With large text the name goes under the avatar. */}
      <div className="flex flex-wrap items-center gap-4">
        {/* The ready-made pictures come with #614; until then everyone has initials. */}
        <Avatar name={name} tone="solid" size="xl" />
        <div className="flex min-w-0 grow basis-line-part flex-col gap-1">
          <h1 className="font-display text-title font-extrabold wrap-anywhere hyphens-auto text-navy-600 uppercase italic">
            {name}
          </h1>
          {clubs.length > 0 && (
            <p className="font-semibold text-muted">{clubs.map((club) => club.name).join(", ")}</p>
          )}
        </div>
      </div>
      {history.length === 0 ? (
        <RecordSection title={t("competitions")}>
          <div className="text-muted">
            <p className="font-bold">{t("empty")}</p>
            <p>{t("emptyText")}</p>
          </div>
        </RecordSection>
      ) : (
        <div className="flex flex-col gap-8 lg:flex-row lg:gap-10">
          <div className="flex min-w-0 flex-col gap-8 lg:w-side lg:shrink-0">
            <RecordSection title={t("achievements")}>
              <AchievementTiles summary={summary} />
            </RecordSection>
            <RecordSection title={t("winsByScore")}>
              <WinsByScore wins={summary.winsByScore} />
            </RecordSection>
          </div>
          <div className="min-w-0 flex-1">
            <RecordSection title={t("competitions")}>
              <CompetitionHistory rows={history} />
            </RecordSection>
          </div>
        </div>
      )}
    </div>
  );
}
