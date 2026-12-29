// listCompetitionEntries (features/registration-organizers.md BR-REG-101, BR-REG-102): every entry
// of a competition, in every status, for the holders of `registration.view_all`. The answer is
// built field by field: a new column can't reach it (authorization.md §8).
import { authorize } from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { badRequest, cursorParam, encodeCursor, limitParam, singleParam } from "../paging.ts";
import { recordOpenings, withoutAdministrator } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { loadEntryViews, type EntryView } from "./entry-view.ts";

const STATUSES = ["pending_confirmation", "registered", "waitlisted", "withdrawn", "removed"];

/** The flags that are always current (BR-REG-102), in the order they are shown. */
const FLAGS = [
  "age",
  "gender",
  "dob_missing",
  "licence_invalid",
  "licence_unchecked",
  "extra_missing",
  "pending_confirmation",
] as const;
export type EntryFlag = (typeof FLAGS)[number];

/** The entry's warnings (domain-model.md §11) as flags. */
const WARNING_FLAGS: Readonly<Record<string, EntryFlag>> = {
  age_ineligible: "age",
  gender_ineligible: "gender",
  date_of_birth_missing: "dob_missing",
  extra_missing: "extra_missing",
};

export function entryFlags(
  { status, warnings }: Pick<EntryView, "status" | "warnings">,
  licenseStatuses: readonly string[],
): EntryFlag[] {
  const flags = new Set(warnings.map(({ code }) => WARNING_FLAGS[code]));
  if (licenseStatuses.includes("invalid")) flags.add("licence_invalid");
  if (licenseStatuses.includes("unchecked")) flags.add("licence_unchecked");
  if (status === "pending_confirmation") flags.add("pending_confirmation");
  return FLAGS.filter((flag) => flags.has(flag));
}

interface EntriesQuery {
  readonly category: string | null;
  readonly status: string | null;
  readonly club: string | null;
  readonly flag: EntryFlag | null;
  readonly limit: number;
  /** The ID of the last entry on the previous page. */
  readonly after: string | null;
}

const filtersOf = ({ category, status, club, flag }: Omit<EntriesQuery, "limit" | "after">) => [
  category,
  status,
  club,
  flag,
];

function parseQuery(query: URLSearchParams, now: Date): EntriesQuery {
  const idParam = (name: string) => {
    const value = singleParam(query, name);
    if (value !== null && !isUuidV7(value)) throw badRequest();
    return value;
  };
  const status = singleParam(query, "status");
  if (status !== null && !STATUSES.includes(status)) throw badRequest();
  const flagText = singleParam(query, "flag");
  const flag = FLAGS.find((known) => known === flagText) ?? null;
  if (flag !== flagText) throw badRequest();
  const filters = { category: idParam("category"), status, club: idParam("club"), flag };
  const after = cursorParam(query, filtersOf(filters), 1, now)?.[0] ?? null;
  if (after !== null && !isUuidV7(after)) throw badRequest();
  return { ...filters, limit: limitParam(query), after };
}

/** The matching entries after the cursor, in the order they were made. Null is no limit. */
async function loadIds(
  db: Database,
  competitionId: string,
  { category, status, club, after }: EntriesQuery,
  limit: number | null,
): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT e.id FROM entries e
      WHERE e.competition_id = $1
        AND ($2::uuid IS NULL OR e.category_id = $2::uuid)
        AND ($3::text IS NULL OR e.status = $3::text)
        AND ($4::uuid IS NULL OR e.club_id = $4::uuid
             OR EXISTS (SELECT 1 FROM entry_participants p
                         WHERE p.entry_id = e.id AND p.club_id_snapshot = $4::uuid))
        AND ($5::uuid IS NULL OR e.id > $5::uuid)
      ORDER BY e.id
      LIMIT $6`,
    [competitionId, category, status, club, after, limit],
  );
  return rows.map(({ id }) => id);
}

interface ParticipantDetails extends Record<string, unknown> {
  entryId: string;
  position: number;
  club: { id: string; name: string } | null;
  grade: string | null;
  birthYear: number | null;
  licenseStatus: string;
}

/** What only the staff list shows of the participants. The year of birth, never the full date. */
async function loadParticipantDetails(
  db: Database,
  entryIds: readonly string[],
): Promise<Map<string, ParticipantDetails[]>> {
  const { rows } = await db.query<ParticipantDetails>(
    `SELECT p.entry_id AS "entryId", p.position,
            CASE WHEN b.id IS NOT NULL
                 THEN json_build_object('id', b.id, 'name', b.display_name) END AS club,
            p.grade_snapshot AS grade,
            EXTRACT(YEAR FROM s.date_of_birth)::integer AS "birthYear",
            p.license_status AS "licenseStatus"
       FROM entry_participants p
       JOIN persons s ON s.id = p.person_id
       LEFT JOIN clubs b ON b.id = p.club_id_snapshot
      WHERE p.entry_id = ANY($1::uuid[])`,
    [entryIds],
  );
  return Map.groupBy(rows, ({ entryId }) => entryId);
}

function competitionEntry(entry: EntryView, details: readonly ParticipantDetails[]) {
  return {
    id: entry.id,
    version: entry.version,
    category: entry.category,
    weightClass: entry.weightClass,
    status: entry.status,
    queuePosition: entry.queuePosition,
    club: entry.club,
    participants: entry.participants.map((participant) => {
      const more = details.find(({ position }) => position === participant.position);
      return {
        personId: participant.personId,
        position: participant.position,
        firstName: participant.firstName,
        lastName: participant.lastName,
        nationality: participant.nationality,
        club: more?.club ?? null,
        grade: more?.grade ?? null,
        birthYear: more?.birthYear ?? null,
        licenseStatus: more?.licenseStatus ?? "unchecked",
      };
    }),
    contact: entry.contact,
    extraValues: entry.extraValues,
    registeredBy: entry.registeredBy,
    flags: entryFlags(
      entry,
      details.map(({ licenseStatus }) => licenseStatus),
    ),
    canChangeCategory: entry.canChangeCategory,
    canChangeContact: entry.canChangeContact,
    canWithdraw: entry.canWithdraw,
  };
}

export type CompetitionEntry = ReturnType<typeof competitionEntry>;

export async function listCompetitionEntries({
  principal,
  params,
  query,
  services,
}: RequestContext): Promise<ApiResult> {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const { db, clock } = services;
  const competitionId = params["competitionId"] ?? "";
  const now = clock.now();
  const page = parseQuery(query, now);
  const { flag, limit } = page;
  // Flags are derived when read, by the rules that every other view uses, so a page of flagged
  // entries is cut only after deriving them. That reads one competition's entries at most.
  const ids = await loadIds(db, competitionId, page, flag === null ? limit + 1 : null);
  const details = await loadParticipantDetails(db, ids);
  const found = (await loadEntryViews(db, principal, ids, now))
    .map(({ view }) => competitionEntry(view, details.get(view.id) ?? []))
    .filter(({ flags }) => flag === null || flags.includes(flag));
  const items = found.slice(0, limit);
  const last = found.length > limit ? items.at(-1) : undefined;
  const nextCursor = last ? encodeCursor(filtersOf(page), [last.id], now) : null;
  // One entry for the whole list, however many people and pages it has (BR-ADM-018). It shows more
  // than one's own or a member's entry does, so only a role in the competition gives all of it.
  const others = authorize(withoutAdministrator(principal), "registration.view_all", {
    competitionId,
  });
  if (items.length > 0 && !others.allowed)
    await recordOpenings(services, principal, "competition", [competitionId]);
  return { body: { items, nextCursor } };
}
