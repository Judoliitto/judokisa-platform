// Entries as openapi `Entry`: what getEntry, listMyEntries, updateEntry and withdrawEntry answer.
import {
  authorize,
  canViewContact,
  type AccountPrincipal,
  type ResourceFacts,
} from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { ltext } from "../competitions/overview.ts";
import { version } from "../competitions/version.ts";
import { seesAsAdministrator, withoutAdministrator } from "../persons/person-viewed.ts";
import { loadRegistrants } from "./access.ts";
import { eligibility } from "./eligibility.ts";
import { entryResource, isEntryStaff, loadEntriesFacts, type EntryFacts } from "./entry-access.ts";
import { changeRefusal, withdrawalRefusal } from "./entry-rules.ts";
import { missingExtraFields, type ExtraValue } from "./extra-values.ts";

interface DetailRow extends Record<string, unknown> {
  entryId: string;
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
}

interface ParticipantRow extends Record<string, unknown> {
  entryId: string;
  personId: string;
  position: number;
  clubId: string | null;
  firstName: string;
  lastName: string;
  nationality: string;
  dateOfBirth: string | null;
  gender: string;
}

/** A field of the entry's competition, with the entry's value if it has one. */
interface FieldRow extends Record<string, unknown> {
  entryId: string;
  key: string;
  type: string;
  required: boolean;
  value: string | null;
}

/** The stored text as its field's type. */
const typed = (type: string, value: string): ExtraValue["value"] =>
  type === "number" ? Number(value) : type === "checkbox" ? value === "true" : value;

interface StoredEntry {
  /** The place on the competition's waiting list, for an entry that is on it. */
  readonly queuePosition: number | null;
  readonly entry: EntryFacts;
  readonly details: DetailRow;
  readonly participants: readonly ParticipantRow[];
  readonly fields: readonly FieldRow[];
}

/**
 * What an Administrator's opening of an entry is about (features/admin.md BR-ADM-018). Empty when
 * another relationship gives the caller everything in the entry, and for everyone else.
 */
export interface EntryOpening {
  /** The participants, without the caller and their children. */
  readonly personIds: readonly string[];
  /** The clubs that the caller represents and a participant belongs to. */
  readonly clubIds: readonly string[];
}

export interface LoadedEntry {
  /** What is answered. */
  readonly view: EntryView;
  readonly opening: EntryOpening;
}

/** authorization.md §8, "Entry contact". */
const seesEntryContact = (
  principal: AccountPrincipal,
  { registeredByAccountId, personIds, competitionId }: EntryFacts,
) =>
  registeredByAccountId === principal.accountId ||
  personIds.some((personId) => canViewContact(principal, personId)) ||
  authorize(principal, "registration.view_all", { competitionId }).allowed;

const NO_OPENING: EntryOpening = { personIds: [], clubIds: [] };

function openingOf(
  principal: AccountPrincipal,
  entry: EntryFacts,
  resource: ResourceFacts,
): EntryOpening {
  if (!principal.federationRoles.includes("administrator")) return NO_OPENING;
  const others = withoutAdministrator(principal);
  if (authorize(others, "registration.view", resource).allowed && seesEntryContact(others, entry))
    return NO_OPENING;
  return {
    personIds: entry.personIds.filter((personId) => seesAsAdministrator(principal, personId)),
    clubIds: principal.clubRoles
      .map(({ clubId }) => clubId)
      .filter((clubId) => resource.clubIds?.includes(clubId)),
  };
}

/** The places of the waitlisted entries, by entry ID. Reads each waiting list once (BR-REG-015). */
async function loadQueuePositions(
  db: Tx,
  entries: readonly EntryFacts[],
): Promise<Map<string, number>> {
  const waiting = entries.filter(({ status }) => status === "waitlisted");
  if (!waiting.length) return new Map();
  const { rows } = await db.query<{ id: string; place: number }>(
    `SELECT w.id, w.place
       FROM (SELECT id, (row_number() OVER (PARTITION BY competition_id
                                            ORDER BY waitlisted_at, id))::int AS place
               FROM entries
              WHERE competition_id = ANY($1::uuid[]) AND status = 'waitlisted') w
      WHERE w.id = ANY($2::uuid[])`,
    [[...new Set(waiting.map((entry) => entry.competitionId))], waiting.map(({ id }) => id)],
  );
  return new Map(rows.map(({ id, place }) => [id, place]));
}

/**
 * The entries as this caller sees them, in the order of the IDs; one that doesn't exist is left
 * out. The caller must already be authorized to view or edit them. Takes the same few queries for
 * any number of entries, one at a time, so a transaction works as `db`.
 */
export async function loadEntryViews(
  db: Tx,
  principal: AccountPrincipal,
  entryIds: readonly string[],
  now: Date,
): Promise<LoadedEntry[]> {
  if (!entryIds.length) return [];
  const facts = await loadEntriesFacts(db, entryIds);
  const { rows: details } = await db.query<DetailRow>(
    `SELECT e.id AS "entryId", c.slug, c.name, c.city, k.code, k.name_fi AS "nameFi",
            k.name_en AS "nameEn", k.entry_type AS "entryType", k.min_age AS "minAge",
            k.max_age AS "maxAge", k.gender, b.id AS "clubId", b.display_name AS "clubName",
            r.first_name || ' ' || r.last_name AS "registrantName", e.registered_via AS via,
            e.contact_email AS "contactEmail", e.contact_phone AS "contactPhone"
       FROM entries e
       JOIN competitions c ON c.id = e.competition_id
       JOIN categories k ON k.id = e.category_id
       JOIN accounts a ON a.id = e.registered_by_account_id
       JOIN persons r ON r.id = a.person_id
       LEFT JOIN clubs b ON b.id = e.club_id
      WHERE e.id = ANY($1::uuid[])`,
    [entryIds],
  );
  const { rows: participants } = await db.query<ParticipantRow>(
    `SELECT p.entry_id AS "entryId", p.person_id AS "personId", p.position,
            p.club_id_snapshot AS "clubId", s.first_name AS "firstName", s.last_name AS "lastName",
            COALESCE(s.nationality, 'FIN') AS nationality,
            s.date_of_birth::text AS "dateOfBirth", COALESCE(s.gender, 'unspecified') AS gender
       FROM entry_participants p JOIN persons s ON s.id = p.person_id
      WHERE p.entry_id = ANY($1::uuid[]) ORDER BY p.entry_id, p.position`,
    [entryIds],
  );
  const { rows: fields } = await db.query<FieldRow>(
    `SELECT e.id AS "entryId", f.key, f.type, f.required, v.value
       FROM entries e
       JOIN extra_field_definitions f ON f.competition_id = e.competition_id
       LEFT JOIN entry_extra_values v
         ON v.entry_id = e.id AND v.extra_field_definition_id = f.id
      WHERE e.id = ANY($1::uuid[]) ORDER BY e.id, f.position, f.id`,
    [entryIds],
  );
  const queuePositions = await loadQueuePositions(db, [...facts.values()]);
  const registrants = await loadRegistrants(db, [
    ...new Set(participants.map(({ personId }) => personId)),
  ]);

  const detailsById = new Map(details.map((row) => [row.entryId, row]));
  const participantsById = Map.groupBy(participants, ({ entryId }) => entryId);
  const fieldsById = Map.groupBy(fields, ({ entryId }) => entryId);
  return entryIds.flatMap((entryId) => {
    const entry = facts.get(entryId);
    const row = detailsById.get(entryId);
    if (!entry || !row) return [];
    // canChange* and canWithdraw are for those who may edit the entry at all: a Competition
    // Responsible only sees it (Q47).
    const resource = entryResource(entry, registrants);
    const mayEdit = authorize(principal, "registration.edit", resource).allowed;
    const stored: StoredEntry = {
      entry,
      queuePosition: queuePositions.get(entryId) ?? null,
      details: row,
      participants: participantsById.get(entryId) ?? [],
      fields: fieldsById.get(entryId) ?? [],
    };
    return [
      {
        view: entryView(stored, principal, mayEdit, now),
        opening: openingOf(principal, entry, resource),
      },
    ];
  });
}

/** One entry of `loadEntryViews`, or null when it doesn't exist. */
export async function loadEntryView(
  db: Tx,
  principal: AccountPrincipal,
  entryId: string,
  now: Date,
): Promise<LoadedEntry | null> {
  return (await loadEntryViews(db, principal, [entryId], now))[0] ?? null;
}

function entryView(
  { entry, queuePosition, details, participants, fields }: StoredEntry,
  principal: AccountPrincipal,
  mayEdit: boolean,
  now: Date,
) {
  const { competitionId, categoryId, startsOn, endsOn } = entry;
  const extraValues = fields.flatMap(({ key, type, value }): ExtraValue[] =>
    value === null ? [] : [{ key, value: typed(type, value) }],
  );

  const { code, minAge, maxAge, gender } = details;
  const year = Number(startsOn.slice(0, 4));
  const warnings = [
    ...participants.flatMap(
      (person) =>
        eligibility(person, { id: categoryId, code, minAge, maxAge, gender }, year).warnings,
    ),
    ...missingExtraFields(fields, extraValues).map((field) => ({
      code: "extra_missing",
      params: { field },
    })),
  ];
  const seesContact = seesEntryContact(principal, entry);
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
    queuePosition,
    registeredBy: { name: details.registrantName, via: details.via },
    warnings,
    canChangeCategory: mayEdit && changeRefusal(entry, staff, false, now) === null,
    canChangeContact: mayEdit && changeRefusal(entry, staff, true, now) === null,
    canWithdraw: mayEdit && withdrawalRefusal(entry, staff, now) === null,
    ...(seesContact
      ? { contact: { email: details.contactEmail, phone: details.contactPhone } }
      : {}),
    extraValues,
  };
}

export type EntryView = ReturnType<typeof entryView>;
