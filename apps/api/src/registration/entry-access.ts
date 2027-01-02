// The facts of saved entries and who may change them. Shared by updateEntry, withdrawEntry,
// promoteEntry and moveEntries.
import {
  authorize,
  type AccountPrincipal,
  type Principal,
  type ResourceFacts,
} from "@judokisa/authz";
import { isUuidV7, type Tx } from "@judokisa/db";
import { version } from "../competitions/version.ts";
import { problem, type FieldIssue } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import {
  loadRegistrants,
  registeredVia,
  type RegisteredVia,
  type RegistrantFacts,
} from "./access.ts";
import type { DeadlineFacts, Refusal } from "./entry-rules.ts";

export interface EntryFacts extends DeadlineFacts {
  readonly id: string;
  readonly competitionId: string;
  readonly categoryId: string;
  /** `individual`, `kata_pair` or `team`. */
  readonly entryType: string;
  readonly categoryCode: string;
  readonly weightClass: string | null;
  readonly overCapacity: boolean;
  readonly registeredByAccountId: string;
  readonly updatedAt: Date;
  readonly registrationClosesAt: Date | null;
  /** As stored. The rules use `changesCloseAt`. */
  readonly changesAllowedUntil: Date | null;
  /** The participants, in their order. */
  readonly personIds: readonly string[];
}

/** The entries that exist, by ID. */
export async function loadEntriesFacts(
  db: Tx,
  entryIds: readonly string[],
): Promise<Map<string, EntryFacts>> {
  const { rows } = await db.query<{ [Key in keyof EntryFacts]: EntryFacts[Key] }>(
    `SELECT e.id, e.status, e.competition_id AS "competitionId", e.category_id AS "categoryId",
            k.entry_type AS "entryType", k.code AS "categoryCode",
            e.weight_class AS "weightClass", e.over_capacity AS "overCapacity", e.registered_by_account_id AS "registeredByAccountId",
            e.updated_at AS "updatedAt", c.status AS "competitionStatus",
            c.starts_on::text AS "startsOn", c.ends_on::text AS "endsOn",
            c.registration_closes_at AS "registrationClosesAt",
            c.changes_allowed_until AS "changesAllowedUntil",
            COALESCE(c.changes_allowed_until, c.registration_closes_at) AS "changesCloseAt",
            COALESCE(p.ids, '{}'::text[]) AS "personIds"
       FROM entries e JOIN competitions c ON c.id = e.competition_id
       JOIN categories k ON k.id = e.category_id
       LEFT JOIN (SELECT entry_id, array_agg(person_id::text ORDER BY position) AS ids
                    FROM entry_participants WHERE entry_id = ANY($1::uuid[])
                   GROUP BY entry_id) p ON p.entry_id = e.id
      WHERE e.id = ANY($1::uuid[])`,
    [entryIds],
  );
  return new Map(rows.map((entry) => [entry.id, entry]));
}

export const loadEntryFacts = async (db: Tx, entryId: string): Promise<EntryFacts | null> =>
  (await loadEntriesFacts(db, [entryId])).get(entryId) ?? null;

/** An entry as the authorization layer sees it (authorization.md §5.1). */
export function entryResource(
  { competitionId, personIds }: EntryFacts,
  registrants: ReadonlyMap<string, RegistrantFacts>,
): ResourceFacts {
  const clubIds = new Set(personIds.flatMap((id) => registrants.get(id)?.clubIds ?? []));
  return { competitionId, personIds, clubIds: [...clubIds] };
}

/** The entry ID in the path as the database spells it; a UUID may be sent in upper case. */
export const entryIdOf = ({ params }: Pick<RequestContext, "params">): string =>
  params["entryId"]?.toLowerCase() ?? "";

/** The scope facts of the entry in the path. */
export async function entryScope({
  params,
  services: { db },
}: RequestContext): Promise<ResourceFacts | null> {
  const entryId = entryIdOf({ params });
  const entry = isUuidV7(entryId) ? await loadEntryFacts(db, entryId) : null;
  return entry && entryResource(entry, await loadRegistrants(db, entry.personIds));
}

/** The competition's own staff and Administrators: the deadlines don't bind them (BR-REG-103). */
export function isEntryStaff(principal: Principal, competitionId: string): boolean {
  return authorize(principal, "registration.edit", { competitionId }).allowed;
}

export type EntryRefusalCode =
  | Refusal
  | "not_found"
  | "version_mismatch"
  | "already_entered"
  | "category_full"
  | "no_free_place"
  | "automatic_promotion"
  | "eligibility_warning"
  | "validation_failed";

const STATUS: Record<EntryRefusalCode, number> = {
  not_found: 404,
  competition_ended: 409,
  invalid_status_change: 409,
  changes_closed: 409,
  already_entered: 409,
  category_full: 409,
  no_free_place: 409,
  automatic_promotion: 409,
  version_mismatch: 412,
  eligibility_warning: 422,
  validation_failed: 422,
};

/** Thrown inside the transaction, so that nothing is saved. Codes and pointers only. */
export class EntryRefused extends Error {
  readonly code: EntryRefusalCode;
  readonly details: { readonly etag?: string; readonly errors?: readonly unknown[] };
  constructor(code: EntryRefusalCode, details: EntryRefused["details"] = {}) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

/** The HTTP answer to a refusal; any other error is passed on. */
export function refusalProblem(error: unknown): unknown {
  if (!(error instanceof EntryRefused)) return error;
  const { etag, errors } = error.details;
  return problem(STATUS[error.code], error.code, {
    ...(etag === undefined ? {} : { headers: { etag } }),
    // The codes are our own, and problemBody checks them again.
    ...(errors === undefined ? {} : { errors: errors as readonly FieldIssue[] }),
  });
}

export interface EditableEntry {
  readonly entry: EntryFacts;
  /** The participant of an individual entry. */
  readonly personId: string;
  /** The role the caller makes this change in; everything that depends on the role follows it. */
  readonly via: RegisteredVia;
}

/**
 * The entry as the transaction sees it, after checking the version and, again, that the caller
 * still acts for the participant (BR-AUTH-021). `refusal` is the operation's own rule in
 * entry-rules.ts. A caller who is both the registrant side and staff acts as the registrant side
 * while that side may make the change, and as staff when only staff may (BR-REG-103).
 */
export async function loadEditableEntry(
  tx: Tx,
  principal: AccountPrincipal,
  entryId: string,
  ifMatch: string,
  refusal: (entry: EntryFacts, staff: boolean) => Refusal | null,
): Promise<EditableEntry> {
  const entry = await loadEntryFacts(tx, entryId);
  const personId = entry?.personIds[0];
  if (!entry || personId === undefined) throw new EntryRefused("not_found");
  const { competitionId } = entry;
  const person = (await loadRegistrants(tx, [personId])).get(personId);
  const relationship =
    person && registeredVia(principal, competitionId, person, "registration.edit");
  if (!relationship) throw new EntryRefused("not_found");
  const etag = version(entry.updatedAt);
  if (etag !== ifMatch) throw new EntryRefused("version_mismatch", { etag });
  const refusedAsRegistrant = refusal(entry, false);
  if (!refusedAsRegistrant) return { entry, personId, via: relationship };
  const refused = isEntryStaff(principal, competitionId)
    ? refusal(entry, true)
    : refusedAsRegistrant;
  if (refused) throw new EntryRefused(refused);
  return { entry, personId, via: "staff" };
}
