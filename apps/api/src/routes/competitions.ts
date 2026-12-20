// Module `competitions` (features/competitions.md §4): the public calendar list and the video page.
import {
  calendarSql,
  encodeCursor,
  finnishDate,
  parseCalendarQuery,
  registrationState,
  type PublicStatus,
} from "../competitions/calendar.ts";
import { logId } from "@judokisa/log";
import { videoEmbed, type VideoLayout } from "../competitions/video.ts";
import { problem } from "../problem.ts";
import { defineRoute } from "../route.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Public competitions only (BR-CMP-001): published or completed, or cancelled after publishing. */
const PUBLIC_COMPETITION =
  "(status IN ('published', 'completed') OR (status = 'cancelled' AND published_at IS NOT NULL))";

interface VideoStreamRow {
  id: string;
  tatami_number: number;
  url: string;
}

interface CompetitionRow {
  id: string;
  slug: string;
  name: string;
  status: PublicStatus;
  level: string;
  area: string | null;
  city: string | null;
  starts_on: string;
  ends_on: string;
  registration_opens_at: Date | null;
  registration_closes_at: Date | null;
  registration_override: string;
  max_entries: number | null;
  registered_count: number;
}

export const competitionRoutes = [
  defineRoute({
    operationId: "listCompetitions",
    method: "get",
    path: "/competitions",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ query, services }) => {
      const now = services.clock.now();
      const calendar = parseCalendarQuery(query, now);
      const { sql, params } = calendarSql(calendar, finnishDate(now));
      const { rows } = await services.db.query<CompetitionRow>(sql, params);

      // One row more than the limit tells whether another page follows.
      const page = rows.slice(0, calendar.limit);
      const last = page.at(-1);
      const nextCursor =
        rows.length > calendar.limit && last
          ? encodeCursor(
              calendar.when,
              { startsOn: last.starts_on, name: last.name, id: last.id },
              now,
            )
          : null;

      const items = page.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        status: row.status,
        level: row.level,
        area: row.area,
        city: row.city,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        registrationState: registrationState(
          {
            status: row.status,
            registrationOverride: row.registration_override,
            opensAt: row.registration_opens_at,
            closesAt: row.registration_closes_at,
            maxEntries: row.max_entries,
            registeredCount: row.registered_count,
          },
          now,
        ),
        registrationOpensAt: row.registration_opens_at?.toISOString() ?? null,
        registrationClosesAt: row.registration_closes_at?.toISOString() ?? null,
      }));
      return { body: { items, nextCursor } };
    },
  }),
  defineRoute({
    operationId: "getCompetitionVideo",
    method: "get",
    path: "/competitions/{competitionKey}/video",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ params, services, log }) => {
      const key = params.competitionKey ?? "";
      // The key is the competition's ID or its slug (features/competitions.md §4).
      const { rows: competitions } = await services.db.query<{
        id: string;
        name: string;
        video_layout: string;
      }>(
        `SELECT id, name, video_layout FROM competitions
          WHERE ${UUID.test(key) ? "id = $1::uuid" : "slug = $1"} AND ${PUBLIC_COMPETITION}`,
        [key],
      );
      const competition = competitions[0];
      if (!competition) throw problem(404, "not_found");

      const { rows } = await services.db.query<VideoStreamRow>(
        `SELECT id, tatami_number, url FROM competition_video_streams
          WHERE competition_id = $1 ORDER BY tatami_number`,
        [competition.id],
      );
      const streams = rows.flatMap((row) => {
        const embed = videoEmbed(row.url);
        if (!embed) {
          // Stored before the rules changed, or written past the API: leave it out, not fail.
          log.warn("video_stream_url_invalid", { streamId: logId(row.id) });
          return [];
        }
        return [{ tatamiNumber: row.tatami_number, ...embed }];
      });
      const layout: VideoLayout =
        competition.video_layout === "single_with_selector" ? "single_with_selector" : "grid";
      // Info page blocks next to the streams (BR-CMP-027) come with the info pages.
      return {
        body: {
          competitionId: competition.id,
          competitionName: competition.name,
          layout,
          streams,
          blocks: [],
        },
      };
    },
  }),
];
