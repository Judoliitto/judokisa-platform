// Module `competitions` (features/competitions.md §4): the public calendar list, the
// competition overview, its categories and the video page, and the list of competitions the
// caller manages.
import {
  type CategoryRow,
  type WeightClassRow,
  categoryItems,
} from "../competitions/categories.ts";
import {
  calendarPage,
  finnishDate,
  registrationState,
  type PublicStatus,
} from "../competitions/calendar.ts";
import {
  encodeCursor,
  parseCalendarQuery,
  parseStaffFilter,
  parseStatusFilter,
} from "../competitions/calendar-http.ts";
import {
  categoryCreateScope,
  categoryEdit,
  categoryEditScope,
} from "../competitions/category-edit-http.ts";
import { createCompetition, deniedCreation } from "../competitions/creation-http.ts";
import { managedResponse, managedScope } from "../competitions/managed-http.ts";
import { readCompetition } from "../competitions/management.ts";
import { competitionScope } from "../competitions/managed-repository.ts";
import { loadCalendar } from "../competitions/calendar-repository.ts";
import { logId } from "@judokisa/log";
import { videoEmbed, type VideoLayout } from "../competitions/video.ts";
import { updateCompetitionVideo } from "../competitions/video-settings-http.ts";
import {
  type ContentFacts,
  competitionKey,
  competitionTabs,
  ltext,
} from "../competitions/overview.ts";
import { publicCondition } from "../competitions/visibility-sql.ts";
import { hasResultsCondition } from "../results/shown.ts";
import { problem } from "../problem.ts";
import { patchCompetition } from "../competitions/patch-http.ts";
import { redirectTarget } from "../competitions/slug-repository.ts";
import { changeCompetitionStatus } from "../competitions/status-http.ts";
import {
  addCompetitionStaff,
  listCompetitionStaff,
  removeCompetitionStaff,
  searchStaffCandidates,
  setCompetitionPrimaryContact,
  staffScope,
} from "../competitions/staff-http.ts";
import { API_BASE } from "../app.ts";
import { defineRoute, type Database } from "../route.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface VideoStreamRow {
  id: string;
  tatami_number: number;
  url: string;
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
  has_results: boolean;
}

async function oldAddress(db: Database, slug: string, suffix = "") {
  const target = await redirectTarget(db, slug, suffix === "/video");
  if (!target) throw problem(404, "not_found");
  return {
    status: 308 as const,
    headers: { location: API_BASE + "/competitions/" + target + suffix },
  };
}

export const competitionRoutes = [
  defineRoute({
    operationId: "createCategory",
    method: "post",
    path: "/competitions/{competitionKey}/categories",
    permission: "competition.edit_settings",
    deniedStatus: 403,
    scope: categoryCreateScope,
    handler: (context) => categoryEdit(context, "create"),
  }),
  defineRoute({
    operationId: "updateCategory",
    method: "patch",
    path: "/categories/{categoryId}",
    permission: "competition.edit_settings",
    deniedStatus: 403,
    scope: categoryEditScope,
    handler: (context) => categoryEdit(context, "update"),
  }),
  defineRoute({
    operationId: "deleteCategory",
    method: "delete",
    path: "/categories/{categoryId}",
    permission: "competition.edit_settings",
    deniedStatus: 403,
    scope: categoryEditScope,
    handler: (context) => categoryEdit(context, "delete"),
  }),
  defineRoute({
    operationId: "reorderCategories",
    method: "put",
    path: "/competitions/{competitionId}/category-order",
    permission: "competition.edit_settings",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => categoryEdit(context, "reorder"),
  }),
  defineRoute({
    operationId: "replaceExtraFields",
    method: "put",
    path: "/competitions/{competitionId}/extra-fields",
    permission: "competition.edit_settings",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => categoryEdit(context, "replaceExtraFields"),
  }),
  defineRoute({
    operationId: "updateCompetitionSettings",
    method: "patch",
    path: "/competitions/{competitionId}/settings",
    permission: "competition.edit_settings",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => patchCompetition(context, "settings"),
  }),
  defineRoute({
    operationId: "updateCompetitionLogistics",
    method: "patch",
    path: "/competitions/{competitionId}/logistics",
    permission: "competition.edit_logistics",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => patchCompetition(context, "logistics"),
  }),
  defineRoute({
    operationId: "publishCompetition",
    method: "post",
    path: "/competitions/{competitionId}/publish",
    permission: "competition.change_status",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => changeCompetitionStatus(context, "publish"),
  }),
  defineRoute({
    operationId: "cancelCompetition",
    method: "post",
    path: "/competitions/{competitionId}/cancel",
    permission: "competition.change_status",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => changeCompetitionStatus(context, "cancel"),
  }),
  defineRoute({
    operationId: "completeCompetition",
    method: "post",
    path: "/competitions/{competitionId}/complete",
    permission: "competition.change_status",
    deniedStatus: 403,
    scope: managedScope,
    handler: (context) => changeCompetitionStatus(context, "complete"),
  }),
  defineRoute({
    operationId: "createCompetition",
    method: "post",
    path: "/competitions",
    permission: "competition.create",
    deniedStatus: 403,
    deniedValidation: deniedCreation,
    handler: (context) => createCompetition(context, "competition.create"),
  }),
  defineRoute({
    operationId: "createKvCompetition",
    method: "post",
    path: "/competitions/kv",
    permission: "competition.create_kv",
    deniedStatus: 403,
    handler: (context) => createCompetition(context, "competition.create_kv"),
  }),
  defineRoute({
    operationId: "listCompetitions",
    method: "get",
    path: "/competitions",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: async ({ query, services }) => {
      const now = services.clock.now();
      const calendar = parseCalendarQuery(query, now);
      const entries = await loadCalendar(services.db, calendar, finnishDate(now));
      const { items, nextKey } = calendarPage(entries, calendar.limit, now);
      const nextCursor = nextKey ? encodeCursor(calendar.when, nextKey, now) : null;
      return { body: { items, nextCursor } };
    },
  }),
  defineRoute({
    operationId: "listManagedCompetitions",
    method: "get",
    path: "/manage/competitions",
    permission: "competition.view_manage",
    cache: "private",
    list: true,
    handler: async ({ principal, query, services, listFilter }) => {
      // The router gives every allowed list request its filter.
      if (!listFilter) throw problem(404, "not_found");
      const now = services.clock.now();
      const calendar = parseCalendarQuery(query, now);
      const status = parseStatusFilter(query);
      // Narrows what the filter above allows, whatever the caller's global roles are.
      const staffOf = parseStaffFilter(query)
        ? principal.kind === "account"
          ? principal.competitionRoles.map((row) => row.competitionId)
          : []
        : null;
      const visibility = { kind: "managed", filter: listFilter, status, staffOf } as const;
      const entries = await loadCalendar(services.db, calendar, finnishDate(now), visibility);
      const { items, nextKey } = calendarPage(entries, calendar.limit, now);
      const nextCursor = nextKey ? encodeCursor(calendar.when, nextKey, now) : null;
      return { body: { items, nextCursor } };
    },
  }),
  defineRoute({
    operationId: "getManagedCompetition",
    method: "get",
    path: "/manage/competitions/{competitionId}",
    permission: "competition.view_manage",
    cache: "private",
    scope: managedScope,
    handler: async ({ principal, params, services }) => {
      const result = await readCompetition(
        services.transactions,
        services.clock,
        params.competitionId ?? "",
      );
      return managedResponse(principal, result);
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
      if (!competition) return oldAddress(services.db, key.value, "/categories");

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
      // The key is the competition's ID or its slug (features/competitions.md §4). A cancelled
      // competition has no video page and gets the same 404 as an unknown one (BR-CMP-005).
      const { rows: competitions } = await services.db.query<{
        id: string;
        name: string;
        video_layout: string;
      }>(
        `SELECT id, name, video_layout FROM competitions
          WHERE ${UUID.test(key) ? "id = $1::uuid" : "slug = $1"} AND status IN ('published', 'completed')`,
        [key],
      );
      const competition = competitions[0];
      if (!competition) return oldAddress(services.db, key, "/video");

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
    operationId: "updateCompetitionVideo",
    method: "put",
    // The path is shared with the public read; this operation takes the competition's ID only.
    path: "/competitions/{competitionKey}/video",
    permission: "video.manage",
    deniedStatus: 403,
    scope: ({ params, services }) => competitionScope(services.db, params.competitionKey ?? ""),
    handler: updateCompetitionVideo,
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
                p.slug AS previous_slug, p.name AS previous_name,
                ${hasResultsCondition("c")} AS has_results
           FROM competitions c
           LEFT JOIN competitions p
             ON p.id = c.previous_edition_id
            AND ${publicCondition("p")}
          WHERE c.${key.column} = $1
            AND ${publicCondition("c")}`,
        [key.value],
      );
      const row = rows[0];
      if (row === undefined) return oldAddress(services.db, key.value);

      const { rows: streams } = await services.db.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM competition_video_streams WHERE competition_id = $1`,
        [row.id],
      );
      // Info pages, the match order and accepted referee invitations belong to modules that later
      // slices build (delivery-plan.md slice 1 "Not in this slice"); until then a competition has
      // none of them.
      const facts: ContentFacts = {
        publishedInfoPages: 0,
        hasMatchOrder: false,
        hasResults: row.has_results,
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
  // Competition staff (BR-CMP-024, BR-CMP-025). Never public.
  defineRoute({
    operationId: "listCompetitionStaff",
    method: "get",
    path: "/competitions/{competitionId}/staff",
    permission: "competition.view_manage",
    cache: "private",
    scope: managedScope,
    handler: listCompetitionStaff,
  }),
  defineRoute({
    operationId: "addCompetitionStaff",
    method: "post",
    path: "/competitions/{competitionId}/staff",
    permission: "competition_staff.assign",
    deniedStatus: 403,
    scope: managedScope,
    handler: addCompetitionStaff,
  }),
  defineRoute({
    operationId: "searchStaffCandidates",
    method: "post",
    path: "/competitions/{competitionId}/staff-candidates/search",
    permission: "competition_staff.assign",
    deniedStatus: 403,
    scope: managedScope,
    handler: searchStaffCandidates,
  }),
  defineRoute({
    operationId: "removeCompetitionStaff",
    method: "post",
    path: "/competition-staff/{staffId}/remove",
    permission: "competition_staff.assign",
    deniedStatus: 403,
    scope: staffScope,
    handler: removeCompetitionStaff,
  }),
  defineRoute({
    operationId: "setPrimaryContact",
    method: "post",
    path: "/competition-staff/{staffId}/primary-contact",
    permission: "competition_staff.assign",
    deniedStatus: 403,
    scope: staffScope,
    handler: setCompetitionPrimaryContact,
  }),
];
