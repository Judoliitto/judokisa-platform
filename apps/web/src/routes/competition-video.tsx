import { Link, VideoPlayer } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { LinkPreview } from "../components/LinkPreview";
import { pathInLocale } from "../i18n/locale";
import { serverApi } from "../lib/api.server";
import { PAGE_CACHE } from "../lib/cache";
import { competitionBack, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/competition-video";

// A competition's video page (ux-brief.md F2 "Video" tab; features/competition-staff-video.md BR-CMP-027).
// A child of the competition page layout, which shows the header and the tabs.
// Read-only in slice 1. Server-rendered from the public API, the same for every visitor.
// No request goes to YouTube or Vimeo until the viewer starts a stream (BR-PRV-013, AC-PRV-008).

/** The page's tab in the competition layout (routes/competition.tsx). */
export const handle: PageHandle & { tab: "video" } = {
  tab: "video",
  bottomNav: false,
  back: competitionBack,
};

/** The address parameter that picks the tatami in the `single_with_selector` layout. */
const TATAMI_PARAM = "tatami";

export function headers() {
  return { "Cache-Control": PAGE_CACHE.minute };
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const { data: video, response } = await serverApi.GET("/competitions/{competitionKey}/video", {
    params: { path: { competitionKey: params.slug } },
  });
  if (response.status === 404) throw data(null, { status: 404 });
  if (!video) throw new Error(`getCompetitionVideo answered ${String(response.status)}`);
  const asked = Number(new URL(request.url).searchParams.get(TATAMI_PARAM));
  const selected =
    video.streams.find((stream) => stream.tatamiNumber === asked)?.tatamiNumber ??
    video.streams[0]?.tatamiNumber ??
    null;
  return { video, selected };
}

type Stream = Awaited<ReturnType<typeof loader>>["video"]["streams"][number];

function StreamPlayer({ stream }: { stream: Stream }) {
  const t = useTranslations("video");
  const number = stream.tatamiNumber;
  return (
    <VideoPlayer
      embedUrl={stream.embedUrl}
      label={t("tatami", { number })}
      startLabel={t("start", { number })}
      playerTitle={t("player", { number })}
      notice={stream.provider === "vimeo" ? t("noticeVimeo") : t("noticeYoutube")}
    />
  );
}

export default function CompetitionVideo({ loaderData, params }: Route.ComponentProps) {
  const t = useTranslations("video");
  const locale = useLocale();
  const { video, selected } = loaderData;
  const name = video.competitionName;
  const pagePath = pathInLocale(`/kilpailut/${params.slug}/video`, locale);
  const current = video.streams.find((stream) => stream.tatamiNumber === selected);

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 px-4 py-6 lg:px-10 lg:py-8">
      <LinkPreview title={t("title", { name })} description={t("description", { name })} />
      {/* The competition's name is the h1 of the page layout (routes/competition.tsx). */}
      <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
        {t("heading")}
      </h2>

      {video.streams.length === 0 ? (
        <p className="text-muted">{t("empty")}</p>
      ) : video.layout === "single_with_selector" && current ? (
        <div className="flex flex-col gap-4">
          <nav aria-label={t("selector")}>
            <ul className="flex flex-wrap gap-2">
              {video.streams.map((stream) => (
                <li key={stream.tatamiNumber}>
                  <Link
                    variant="button"
                    href={`${pagePath}?${TATAMI_PARAM}=${String(stream.tatamiNumber)}`}
                    {...(stream.tatamiNumber === selected
                      ? { "aria-current": "page" as const }
                      : {})}
                  >
                    {t("tatami", { number: stream.tatamiNumber })}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* A new key starts each tatami from its placeholder. */}
          <StreamPlayer key={current.tatamiNumber} stream={current} />
        </div>
      ) : (
        <ul className="grid gap-6 md:grid-cols-2">
          {video.streams.map((stream) => (
            <li key={stream.tatamiNumber}>
              <StreamPlayer stream={stream} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
