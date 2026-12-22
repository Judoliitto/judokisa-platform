// One entry as openapi `Entry`: the answer of updateEntry and withdrawEntry, and for getEntry.
import { authorize, canViewContact, type AccountPrincipal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { loadExtraFieldRows } from "../competitions/extra-field-repository.ts";
import { ltext } from "../competitions/overview.ts";
import { version } from "../competitions/version.ts";
import { eligibility } from "./eligibility.ts";
import { isEntryStaff, loadEntryFacts } from "./entry-access.ts";
import { changeRefusal, withdrawalRefusal } from "./entry-rules.ts";
import { missingExtraFields, type ExtraValue } from "./extra-values.ts";

interface DetailRow extends Record<string, unknown> {
  slug: string;
  name: string;
  city: string | null;
  code: string;
  nameFi: string;
  nameEn: string | null;
  entryType: string;
  minAge: number | null;
  maxAge: number | null;
  gender: string;
  clubId: string | null;
  clubName: string | null;
  registrantName: string;
  via: string;
  contactEmail: string | null;
  contactPhone: string | null;
  queuePosition: number;
}

interface ParticipantRow extends Record<string, unknown> {
  personId: string;
  position: number;
  clubId: string | null;
  firstName: string;
  lastName: string;
  nationality: string;
  dateOfBirth: string | null;
  gender: string;
}

/** The stored text as its field's type. */
const typed = (type: string, value: string): ExtraValue["value"] =>
  type === "number" ? Number(value) : type === "checkbox" ? value === "true" : value;

/**
 * The entry as this caller sees it, or null when it doesn't exist. The caller must already be
 * authorized to view or edit it. Runs its queries one at a time, so a transaction works as `db`.
 */
export async function loadEntryView(
  db: Tx,
  principal: AccountPrincipal,
  entryId: string,
  now: Date,
) {
  const entry = await loadEntryFacts(db, entryId);
  if (!entry) return null;
  const { competitionId, categoryId, startsOn, endsOn } = entry;
  const {
    rows: [details],
  } = await db.query<DetailRow>(
    `SELECT c.slug, c.name, c.city, k.code, k.name_fi AS "nameFi", k.name_en AS "nameEn",
            k.entry_type AS "entryType", k.min_age AS "minAge", k.max_age AS "maxAge", k.gender,
            b.id AS "clubId", b.display_name AS "clubName",
            r.first_name || ' ' || r.last_name AS "registrantName", e.registered_via AS via,
            e.contact_email AS "contactEmail", e.contact_phone AS "contactPhone",
            (SELECT count(*)::int FROM entries w
              WHERE w.competition_id = e.competition_id AND w.status = 'waitlisted'
                AND (w.waitlisted_at, w.id) <= (e.waitlisted_at, e.id)) AS "queuePosition"
       FROM entries e
       JOIN competitions c ON c.id = e.competition_id
       JOIN categories k ON k.id = e.category_id
       JOIN accounts a ON a.id = e.registered_by_account_id
       JOIN persons r ON r.id = a.person_id
       LEFT JOIN clubs b ON b.id = e.club_id
      WHERE e.id = $1`,
    [entryId],
  );
  if (!details) return null;
  const { rows: participants } = await db.query<ParticipantRow>(
    `SELECT p.person_id AS "personId", p.position, p.club_id_snapshot AS "clubId",
            s.first_name AS "firstName", s.last_name AS "lastName",
            COALESCE(s.nationality, 'FIN') AS nationality,
            s.date_of_birth::text AS "dateOfBirth", COALESCE(s.gender, 'unspecified') AS gender
       FROM entry_participants p JOIN persons s ON s.id = p.person_id
      WHERE p.entry_id = $1 ORDER BY p.position`,
    [entryId],
  );
  const fields = await loadExtraFieldRows(db, competitionId);
  const { rows: stored } = await db.query<{ fieldId: string; value: string }>(
    `SELECT extra_field_definition_id AS "fieldId", value
       FROM entry_extra_values WHERE entry_id = $1`,
    [entryId],
  );
  const values = new Map(stored.map(({ fieldId, value }) => [fieldId, value]));
  const extraValues = fields.flatMap(({ id, field }): ExtraValue[] => {
    const value = values.get(id);
    return value === undefined ? [] : [{ key: field.key, value: typed(field.type, value) }];
  });

  const { code, minAge, maxAge, gender } = details;
  const year = Number(startsOn.slice(0, 4));
  const warnings = [
    ...participants.flatMap(
      (person) =>
        eligibility(person, { id: categoryId, code, minAge, maxAge, gender }, year).warnings,
    ),
    ...missingExtraFields(
      fields.map(({ field }) => field),
      extraValues,
    ).map((field) => ({ code: "extra_missing", params: { field } })),
  ];
  // authorization.md §8, "Entry contact".
  const seesContact =
    entry.registeredByAccountId === principal.accountId ||
    entry.personIds.some((personId) => canViewContact(principal, personId)) ||
    authorize(principal, "registration.view_all", { competitionId }).allowed;
  const staff = isEntryStaff(principal, competitionId);

  return {
    id: entry.id,
    version: version(entry.updatedAt),
    competitionId,
    categoryId,
    weightClass: entry.weightClass,
    status: entry.status,
    clubId: details.clubId,
    participants: participants.map(
      ({ personId, position, clubId, firstName, lastName, nationality }) => ({
        personId,
        position,
        clubId,
        firstName,
        lastName,
        nationality,
      }),
    ),
    competition: {
      id: competitionId,
      slug: details.slug,
      name: details.name,
      city: details.city,
      startsOn,
      endsOn,
      status: entry.competitionStatus,
      changesAllowedUntil: entry.changesAllowedUntil?.toISOString() ?? null,
    },
    category: {
      id: categoryId,
      code,
      name: ltext(details.nameFi, details.nameEn),
      entryType: details.entryType,
    },
    club: details.clubId === null ? null : { id: details.clubId, name: details.clubName },
    queuePosition: entry.status === "waitlisted" ? details.queuePosition : null,
    registeredBy: { name: details.registrantName, via: details.via },
    warnings,
    canChangeCategory: changeRefusal(entry, staff, false, now) === null,
    canChangeContact: changeRefusal(entry, staff, true, now) === null,
    canWithdraw: withdrawalRefusal(entry, staff, now) === null,
    ...(seesContact
      ? { contact: { email: details.contactEmail, phone: details.contactPhone } }
      : {}),
    extraValues,
  };
}

export type EntryView = NonNullable<Awaited<ReturnType<typeof loadEntryView>>>;
