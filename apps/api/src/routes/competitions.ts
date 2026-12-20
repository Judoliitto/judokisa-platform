// Module `competitions` (features/competitions.md §4): the public calendar list, the
// competition overview, its categories and the video page.
import {
  type CategoryRow,
  type WeightClassRow,
  categoryItems,
} from "../competitions/categories.ts";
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
import {
  type ContentFacts,
  competitionKey,
  competitionTabs,
  ltext,
  publicCondition,
} from "../competitions/overview.ts";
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

interface OverviewRow {
  id: string;
  slug: string;
  name: string;
  status: PublicStatus;
  level: string;
  area: string | null;
  venue_name: string | null;
  street_address: string | null;
  city: string | null;
  starts_on: string;
  ends_on: string;
  registration_opens_at: Date | null;
  registration_closes_at: Date | null;
  changes_allowed_until: Date | null;
  registration_override: string;
  max_entries: number | null;
  registered_count: number;
  tatami_count: number | null;
  referee_target: number | null;
  weigh_in_fi: string | null;
  weigh_in_en: string | null;
  entry_fee_fi: string | null;
  entry_fee_en: string | null;
  payment_instructions_fi: string | null;
  payment_instructions_en: string | null;
  cancellation_reason_fi: string | null;
  cancellation_reason_en: string | null;
  previous_slug: string | null;
  previous_name: string | null;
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
    operationId: "listCompetitionCategories",
    method: "get",
    path: "/competitions/{competitionKey}/categories",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ params, services }) => {
      // Not public and unknown get the same 404 (BR-CMP-001).
      const key = competitionKey(params["competitionKey"] ?? "");
      if (key === null) throw problem(404, "not_found");
      const { rows: competitions } = await services.db.query<{ id: string }>(
        `SELECT c.id FROM competitions c WHERE c.${key.column} = $1 AND ${publicCondition("c")}`,
        [key.value],
      );
      const competition = competitions[0];
      if (!competition) throw problem(404, "not_found");

      const { rows: categories } = await services.db.query<CategoryRow>(
        `SELECT id, entry_type, code, name_fi, name_en, min_age, max_age, gender, max_entries,
                registered_count
           FROM categories
          WHERE competition_id = $1
          ORDER BY position, id`,
        [competition.id],
      );
      const { rows: weightClasses } = await services.db.query<WeightClassRow>(
        `SELECT w.category_id, w.label
           FROM category_weight_classes w
           JOIN categories c ON c.id = w.category_id
          WHERE c.competition_id = $1
          ORDER BY w.position`,
        [competition.id],
      );
      // One page: a competition's categories are few and always shown together.
      return { body: { items: categoryItems(categories, weightClasses), nextCursor: null } };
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
  defineRoute({
    operationId: "getCompetition",
    method: "get",
    path: "/competitions/{competitionKey}",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ params, services }) => {
      // An unknown key, a draft and a cancelled draft all get the same 404 (BR-CMP-001).
      const key = competitionKey(params["competitionKey"] ?? "");
      if (key === null) throw problem(404, "not_found");
      const { rows } = await services.db.query<OverviewRow>(
        `SELECT c.id, c.slug, c.name, c.status, c.level, c.area, c.venue_name, c.street_address,
                c.city, to_char(c.starts_on, 'YYYY-MM-DD') AS starts_on,
                to_char(c.ends_on, 'YYYY-MM-DD') AS ends_on, c.registration_opens_at,
                c.registration_closes_at, c.changes_allowed_until, c.registration_override,
                c.max_entries, c.registered_count, c.tatami_count, c.referee_target,
                c.weigh_in_fi, c.weigh_in_en, c.entry_fee_fi, c.entry_fee_en,
                c.payment_instructions_fi, c.payment_instructions_en,
                c.cancellation_reason_fi, c.cancellation_reason_en,
                p.slug AS previous_slug, p.name AS previous_name
           FROM competitions c
           LEFT JOIN competitions p
             ON p.id = c.previous_edition_id
            AND ${publicCondition("p")}
          WHERE c.${key.column} = $1
            AND ${publicCondition("c")}`,
        [key.value],
      );
      const row = rows[0];
      if (row === undefined) throw problem(404, "not_found");

      const { rows: streams } = await services.db.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM competition_video_streams WHERE competition_id = $1`,
        [row.id],
      );
      // Info pages, the match order, results and accepted referee invitations belong to
      // modules that later slices build (delivery-plan.md slice 1 "Not in this slice"); until
      // then a competition has none of them.
      const facts: ContentFacts = {
        publishedInfoPages: 0,
        hasMatchOrder: false,
        hasResults: false,
        streamCount: streams[0]?.count ?? 0,
      };
      const acceptedReferees = 0;

      const body = {
        id: row.id,
        slug: row.slug,
        name: row.name,
        status: row.status,
        level: row.level,
        area: row.area,
        venueName: row.venue_name,
        streetAddress: row.street_address,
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
          services.clock.now(),
        ),
        registrationOpensAt: row.registration_opens_at?.toISOString() ?? null,
        registrationClosesAt: row.registration_closes_at?.toISOString() ?? null,
        changesAllowedUntil: row.changes_allowed_until?.toISOString() ?? null,
        registeredCount: row.registered_count,
        maxEntries: row.max_entries,
        referees:
          row.referee_target === null
            ? null
            : { accepted: acceptedReferees, target: row.referee_target },
        tatamiCount: row.tatami_count,
        weighIn: ltext(row.weigh_in_fi, row.weigh_in_en),
        entryFee: ltext(row.entry_fee_fi, row.entry_fee_en),
        paymentInstructions: ltext(row.payment_instructions_fi, row.payment_instructions_en),
        cancellationReason:
          row.status === "cancelled"
            ? ltext(row.cancellation_reason_fi, row.cancellation_reason_en)
            : null,
        previousEdition:
          row.previous_slug === null || row.previous_name === null
            ? null
            : { slug: row.previous_slug, name: row.previous_name },
        tabs: competitionTabs(row.status, facts),
      };
      return { body };
    },
  }),
];
