// getRegistrationOptions (features/registration.md §4): the persons the caller may register in a
// competition, each with their categories, the proposal, warnings and pre-filled contact details.
import {
  authorize,
  canViewContact,
  type AccountPrincipal,
  type ResourceFacts,
} from "@judokisa/authz";
import { isUuidV7 } from "@judokisa/db";
import { registrationState } from "../competitions/calendar.ts";
import { categoryItems } from "../competitions/categories.ts";
import { loadExtraFieldRows } from "../competitions/extra-field-repository.ts";
import { personEtag } from "../persons/date-of-birth.ts";
import {
  recordOpenings,
  recordPersonViewed,
  seesAsAdministrator,
  withoutAdministrator,
} from "../persons/person-viewed.ts";
import { loadGuardianLinks } from "../delegations/effective.ts";
import { ageOn, finnishToday } from "../principal.ts";
import { problem, problemCode } from "../problem.ts";
import type { ApiResult, Database, RequestContext } from "../route.ts";
import { loadRegistrants, registeredVia } from "./access.ts";
import { prefilledContact, type ContactDetails } from "./contact.ts";
import { categoryChoices } from "./eligibility.ts";
import {
  clubExists,
  loadClubs,
  loadCompetition,
  loadContacts,
  loadExistingEntries,
  loadIndividualCategories,
  loadMemberships,
  loadPersons,
  type PersonRow,
  type PersonSelection,
} from "./options-repository.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** Cursors expire after 24 hours (api/conventions.md §8). */
const CURSOR_LIFETIME_MS = 24 * 60 * 60 * 1000;
const NO_CONTACT: ContactDetails = { email: null, phone: null };

const badRequest = () => problem(400, "malformed_request");

interface OptionsQuery {
  readonly personId: string | null;
  readonly clubId: string | null;
  readonly limit: number;
  /** The last person of the previous page. */
  readonly after: string | null;
}

/** Which list a cursor belongs to. */
const listKey = ({ personId, clubId }: Pick<OptionsQuery, "personId" | "clubId">) =>
  personId ?? clubId ?? "own";

/** The cursor holds the last person's ID, not their name: URLs end up in logs (hard rule 2). */
function encodeCursor(query: OptionsQuery, personId: string, now: Date): string {
  const json = JSON.stringify([listKey(query), personId, now.getTime()]);
  return Buffer.from(json, "utf8").toString("base64url");
}

function decodeCursor(cursor: string, list: string, now: Date): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw badRequest();
  }
  if (!Array.isArray(parsed) || parsed.length !== 3) throw badRequest();
  const [cursorList, personId, issuedAt] = parsed as unknown[];
  if (
    cursorList !== list ||
    typeof personId !== "string" ||
    !isUuidV7(personId) ||
    typeof issuedAt !== "number" ||
    issuedAt > now.getTime() ||
    now.getTime() - issuedAt > CURSOR_LIFETIME_MS
  ) {
    throw badRequest();
  }
  return personId;
}

function parseQuery(query: URLSearchParams, now: Date): OptionsQuery {
  const single = (name: string) => {
    const values = query.getAll(name);
    if (values.length > 1) throw badRequest();
    return values[0] ?? null;
  };
  const id = (name: string) => {
    const value = single(name)?.toLowerCase() ?? null;
    if (value !== null && !isUuidV7(value)) throw badRequest();
    return value;
  };
  const personId = id("personId");
  const clubId = id("clubId");
  if (personId !== null && clubId !== null) {
    throw problem(422, "validation_failed", {
      errors: [{ pointer: "/clubId", code: problemCode("invalid_value") }],
    });
  }
  const limitText = single("limit") ?? String(DEFAULT_LIMIT);
  const limit = /^\d{1,3}$/.test(limitText) ? Number(limitText) : 0;
  if (limit < 1 || limit > MAX_LIMIT) throw badRequest();
  const cursor = single("cursor");
  if (cursor !== null && cursor.length > 512) throw badRequest();
  const after = cursor === null ? null : decodeCursor(cursor, listKey({ personId, clubId }), now);
  return { personId, clubId, limit, after };
}

/**
 * One person is checked as an entry of theirs, a club as the club, and the caller's own list as
 * an entry of the caller (authorization.md §5.1). A club's list is for its representatives, so
 * the competition is left out: its managers ask for one person at a time.
 */
export async function registrationOptionsScope({
  params,
  query,
  principal,
  services: { db, clock },
}: RequestContext): Promise<ResourceFacts | null> {
  const { personId, clubId } = parseQuery(query, clock.now());
  const competitionId = params["competitionId"]?.toLowerCase() ?? "";
  if (!isUuidV7(competitionId) || !(await loadCompetition(db, competitionId))) return null;
  if (clubId !== null) return (await clubExists(db, clubId)) ? { clubIds: [clubId] } : null;
  if (personId !== null) {
    const person = (await loadRegistrants(db, [personId])).get(personId);
    return person ? { competitionId, personIds: [personId], clubIds: person.clubIds } : null;
  }
  return principal.kind === "account"
    ? { competitionId, personIds: [principal.personId] }
    : { competitionId };
}

export async function registrationOptions({
  params,
  query: search,
  principal,
  services,
}: RequestContext): Promise<ApiResult> {
  const { db, clock } = services;
  const now = clock.now();
  const query = parseQuery(search, now);
  const competitionId = params["competitionId"]?.toLowerCase() ?? "";
  const competition = await loadCompetition(db, competitionId);
  if (!competition || principal.kind !== "account") throw problem(404, "not_found");

  const selection: PersonSelection =
    query.clubId !== null
      ? { clubId: query.clubId }
      : {
          personIds:
            query.personId !== null
              ? [query.personId]
              : [principal.personId, ...(principal.guardianFor ?? [])],
        };
  const [{ categories, weightClasses }, extraFields, representedClubs, persons] = await Promise.all(
    [
      loadIndividualCategories(db, competitionId),
      loadExtraFieldRows(db, competitionId),
      loadClubs(
        db,
        principal.clubRoles.map(({ clubId }) => clubId),
      ),
      loadPersons(db, selection, { callerId: principal.personId, ...query }),
    ],
  );
  // A cursor is given only when more persons follow. None left means the list has changed under
  // it, so the client starts over instead of taking a short list for the whole one.
  if (query.after !== null && persons.length === 0) throw badRequest();
  const page = persons.slice(0, query.limit);
  const last = page.at(-1);

  const personIds = page.map(({ id }) => id);
  const [registrants, memberships, entries, contactFor] = await Promise.all([
    loadRegistrants(db, personIds),
    loadMemberships(db, personIds),
    loadExistingEntries(db, competitionId, personIds),
    contactPrefill(db, principal, personIds, finnishToday(now)),
  ]);

  const full = (limit: number | null, count: number) => limit !== null && count >= limit;
  const competitionFull = full(competition.maxEntries, competition.registeredCount);
  const fullCategories = new Set(
    categories.filter((row) => full(row.max_entries, row.registered_count)).map(({ id }) => id),
  );
  const items = categoryItems(categories, weightClasses);
  const competitionYear = Number(competition.startsOn.slice(0, 4));

  const personOptions = (person: PersonRow) => {
    const registrant = registrants.get(person.id);
    const relationship = registrant && registeredVia(principal, competitionId, registrant);
    if (!relationship) return [];

    const ownClubs = principal.clubRoles
      .map(({ clubId }) => clubId)
      .filter((clubId) => registrant.clubIds.includes(clubId));
    const clubs = memberships
      .filter(({ personId }) => personId === person.id)
      .filter(({ id }) => relationship !== "club_representative" || ownClubs.includes(id))
      .map(({ id, name }) => ({ id, name }));
    const { choices, proposedCategoryId } = categoryChoices(person, items, competitionYear);
    const mayEnterDateOfBirth =
      person.dateOfBirth === null &&
      authorize(principal, "profile.edit", { personIds: [person.id] }).allowed;
    return [
      {
        personId: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        relationship,
        birthYear: person.dateOfBirth === null ? null : Number(person.dateOfBirth.slice(0, 4)),
        personVersion: mayEnterDateOfBirth ? personEtag(person.updatedAt) : null,
        clubs,
        defaultClubId: clubs.length === 1 ? (clubs[0]?.id ?? null) : null,
        categories: choices.map((choice) => ({
          ...choice,
          wouldWaitlist: competitionFull || fullCategories.has(choice.categoryId),
        })),
        proposedCategoryId,
        proposedWeightClass: person.defaultWeightClass,
        contact: contactFor(person),
        existingEntries: entries
          .filter(({ personId }) => personId === person.id)
          .map(({ entryId, categoryId, weightClass, status }) => ({
            entryId,
            categoryId,
            weightClass,
            status,
          })),
      },
    ];
  };

  // One person's details, with their contact details (BR-ADM-004).
  if (query.personId !== null && seesAsAdministrator(principal, query.personId))
    await recordPersonViewed(services, principal, query.personId);
  if (query.clubId !== null && listsAsAdministrator(principal, query.clubId, page, now))
    await recordOpenings(services, principal, "club", [query.clubId]);

  return {
    body: {
      registrationState: registrationState(competition, now),
      representedClubs,
      categories: items,
      extraFields: extraFields.map(({ field }) => field),
      items: page.flatMap(personOptions),
      nextCursor: persons.length > page.length && last ? encodeCursor(query, last.id, now) : null,
    },
  };
}

/**
 * Whether the caller gets something in the club's list only as an Administrator (BR-ADM-018). A
 * representative of the club gets everything else, but no minor's contact details; an adult's
 * aren't pre-filled for anyone (Q121).
 */
function listsAsAdministrator(
  principal: AccountPrincipal,
  clubId: string,
  members: readonly PersonRow[],
  now: Date,
): boolean {
  if (!principal.federationRoles.includes("administrator") || !members.length) return false;
  const others = withoutAdministrator(principal);
  if (!authorize(others, "registration.create", { clubIds: [clubId] }).allowed) return true;
  return members.some(({ id, dateOfBirth }) => {
    const age = ageOn(dateOfBirth, finnishToday(now));
    return (age === null || age < 18) && !canViewContact(others, id);
  });
}

/**
 * The pre-filled contact details of the persons (BR-REG-011). Details the caller may not see are
 * never loaded; the caller's own take their place (authorization.md §8, Q121).
 */
async function contactPrefill(
  db: Database,
  principal: AccountPrincipal,
  personIds: readonly string[],
  today: string,
): Promise<(person: PersonRow) => ContactDetails> {
  const callerId = principal.personId;
  const links = await loadGuardianLinks(db, personIds, today);
  const sources = new Set([callerId, ...personIds, ...links.map(({ guardianId }) => guardianId)]);
  const contacts = await loadContacts(
    db,
    [...sources].filter((id) => canViewContact(principal, id)),
  );
  const contactOf = (id: string) => contacts.get(id) ?? NO_CONTACT;
  return ({ id, dateOfBirth }) => {
    const guardianIds = links
      .filter(({ childId }) => childId === id)
      .map(({ guardianId }) => guardianId);
    // The registrant first when they are a guardian, the others in the order of their links.
    guardianIds.sort((a, b) => Number(b === callerId) - Number(a === callerId));
    return prefilledContact(
      {
        dateOfBirth,
        mayViewContact: canViewContact(principal, id),
        own: contactOf(id),
        guardians: guardianIds.map(contactOf),
        registrant: contactOf(callerId),
      },
      today,
    );
  };
}
