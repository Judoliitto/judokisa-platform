import { isUuidV7, type Tx } from "@judokisa/db";
import type { Database } from "../route.ts";
import { registrationState, type CompetitionStatus } from "./calendar.ts";
import { categoryItem, type CategoryRow, type WeightClassRow } from "./categories.ts";
import { ltext } from "./overview.ts";
import { setupChecklist } from "./setup.ts";
import { version } from "./version.ts";

export async function competitionScope(db: Database, id: string) {
  if (!isUuidV7(id)) return null;
  const { rows } = await db.query<{ id: string }>("SELECT id FROM competitions WHERE id = $1", [
    id,
  ]);
  return rows[0] ? { competitionId: rows[0].id } : null;
}

type CompetitionRow = {
  id: string;
  updatedAt: Date;
  slug: string;
  name: string;
  status: CompetitionStatus;
  level: string;
  area: string | null;
  startsOn: string;
  endsOn: string;
  opensAt: Date | null;
  closesAt: Date | null;
  changesAllowedUntil: Date | null;
  registrationOverride: string;
  registeredCount: number;
  maxEntries: number | null;
  waitlistPromotion: string;
  venueName: string | null;
  streetAddress: string | null;
  city: string | null;
  tatamiCount: number | null;
  matchDurationMinutes: number | null;
  refereeTarget: number | null;
  refereeReplyDays: number | null;
  openCall: boolean;
  weigh_in_fi: string | null;
  weigh_in_en: string | null;
  entry_fee_fi: string | null;
  entry_fee_en: string | null;
  payment_instructions_fi: string | null;
  payment_instructions_en: string | null;
  previousEditionId: string | null;
  publishedAt: Date | null;
  cancelledAt: Date | null;
  cancellation_reason_fi: string | null;
  cancellation_reason_en: string | null;
  completedAt: Date | null;
  videoLayout: string;
};

async function loadCategories(tx: Tx, id: string) {
  const { rows } = await tx.query<CategoryRow & { updated_at: Date; has_entries: boolean }>(
    `SELECT c.id, c.entry_type, c.code, c.name_fi, c.name_en, c.min_age, c.max_age, c.gender,
            c.max_entries, c.registered_count, c.updated_at,
            EXISTS (SELECT 1 FROM entries e WHERE e.category_id = c.id) AS has_entries
       FROM categories c WHERE c.competition_id = $1 ORDER BY c.position, c.id`,
    [id],
  );
  const { rows: weights } = await tx.query<WeightClassRow>(
    `SELECT w.category_id, w.label FROM category_weight_classes w
       JOIN categories c ON c.id = w.category_id
      WHERE c.competition_id = $1 ORDER BY w.position, w.id`,
    [id],
  );
  const labels = Map.groupBy(weights, (weight) => weight.category_id);
  return rows.map((row) => ({
    ...categoryItem(row, labels.get(row.id) ?? []),
    version: version(row.updated_at),
    hasEntries: row.has_entries,
  }));
}

async function loadExtraFields(tx: Tx, id: string) {
  const { rows } = await tx.query<{
    key: string;
    label_fi: string;
    label_en: string | null;
    type: string;
    options: string | null;
    required: boolean;
  }>(
    `SELECT key, label_fi, label_en, type, options, required
       FROM extra_field_definitions WHERE competition_id = $1 ORDER BY position, id`,
    [id],
  );
  return rows.map((field) => ({
    key: field.key,
    label: ltext(field.label_fi, field.label_en),
    type: field.type,
    required: field.required,
    ...(field.options === null
      ? {}
      : { options: JSON.parse(field.options) as { fi: string; en: string | null }[] }),
  }));
}

/** Read the competition and its ordered children from one snapshot, including after an edit. */
export async function loadManagedCompetition(tx: Tx, id: string, now: Date) {
  const {
    rows: [row],
  } = await tx.query<CompetitionRow>(
    `SELECT id, updated_at AS "updatedAt", slug, name, status, level, area,
            to_char(starts_on, 'YYYY-MM-DD') AS "startsOn", to_char(ends_on, 'YYYY-MM-DD') AS "endsOn",
            registration_opens_at AS "opensAt", registration_closes_at AS "closesAt",
            changes_allowed_until AS "changesAllowedUntil", registration_override AS "registrationOverride",
            registered_count AS "registeredCount", max_entries AS "maxEntries",
            waitlist_promotion AS "waitlistPromotion", venue_name AS "venueName",
            street_address AS "streetAddress", city, tatami_count AS "tatamiCount",
            match_duration_minutes AS "matchDurationMinutes", referee_target AS "refereeTarget",
            referee_reply_days AS "refereeReplyDays", open_call AS "openCall",
            weigh_in_fi, weigh_in_en, entry_fee_fi, entry_fee_en, payment_instructions_fi,
            payment_instructions_en, previous_edition_id AS "previousEditionId",
            published_at AS "publishedAt", cancelled_at AS "cancelledAt",
            cancellation_reason_fi, cancellation_reason_en, completed_at AS "completedAt",
            video_layout AS "videoLayout"
       FROM competitions WHERE id = $1`,
    [id],
  );
  if (!row) return null;
  const categories = await loadCategories(tx, id);
  const extraFields = await loadExtraFields(tx, id);
  const { rows: refereeNeed } = await tx.query<{ minLicenseLevel: string; minCount: number }>(
    `SELECT min_license_level AS "minLicenseLevel", min_count AS "minCount"
       FROM competition_referee_needs WHERE competition_id = $1 ORDER BY min_license_level`,
    [id],
  );
  const { rows: streams } = await tx.query<{ tatamiNumber: number; url: string }>(
    `SELECT tatami_number AS "tatamiNumber", url FROM competition_video_streams
      WHERE competition_id = $1 ORDER BY tatami_number`,
    [id],
  );
  return {
    id: row.id,
    version: version(row.updatedAt),
    slug: row.slug,
    name: row.name,
    status: row.status,
    level: row.level,
    area: row.area,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    registrationOpensAt: row.opensAt?.toISOString() ?? null,
    registrationClosesAt: row.closesAt?.toISOString() ?? null,
    changesAllowedUntil: row.changesAllowedUntil?.toISOString() ?? null,
    registrationState: registrationState(row, now),
    maxEntries: row.maxEntries,
    waitlistPromotion: row.waitlistPromotion,
    venueName: row.venueName,
    streetAddress: row.streetAddress,
    city: row.city,
    tatamiCount: row.tatamiCount,
    matchDurationMinutes: row.matchDurationMinutes,
    refereeTarget: row.refereeTarget,
    refereeReplyDays: row.refereeReplyDays,
    openCall: row.openCall,
    refereeNeed,
    weighIn: ltext(row.weigh_in_fi, row.weigh_in_en),
    entryFee: ltext(row.entry_fee_fi, row.entry_fee_en),
    paymentInstructions: ltext(row.payment_instructions_fi, row.payment_instructions_en),
    previousEditionId: row.previousEditionId,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancellationReason: ltext(row.cancellation_reason_fi, row.cancellation_reason_en),
    completedAt: row.completedAt?.toISOString() ?? null,
    categories,
    extraFields,
    video: { layout: row.videoLayout, streams },
    setupChecklist: setupChecklist({ ...row, categories }),
  };
}
