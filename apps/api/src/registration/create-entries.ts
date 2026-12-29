// createEntries (features/registration.md §4): registers a batch of persons in a competition.
// Every item is authorized and checked on its own, and a failed one doesn't fail the others.
import type { AccountPrincipal, ResourceFacts } from "@judokisa/authz";
import { isUuidV7, uuidv7Generator } from "@judokisa/db";
import { registrationState } from "../competitions/calendar.ts";
import { categoryItems } from "../competitions/categories.ts";
import { requireIdempotencyKey } from "../competitions/creation-http.ts";
import {
  previousCreation,
  rememberCreation,
  replayWindow,
} from "../competitions/creation-repository.ts";
import { loadExtraFieldRows } from "../competitions/extra-field-repository.ts";
import { appendOpenings, withoutAdministrator } from "../persons/person-viewed.ts";
import { problem, problemBody, type FieldIssue, type ProblemBody } from "../problem.ts";
import { requestHash as requestHashOf } from "../request-hash.ts";
import type { ApiResult, RequestContext, Services } from "../route.ts";
import { loadRegistrants, registeredVia } from "./access.ts";
import { changeCounts } from "./counts.ts";
import {
  extraValueIssues,
  parseDryRun,
  parseNewEntries,
  type ItemFailure,
  type ItemIssue,
  type NewEntryItem,
} from "./create-entries-input.ts";
import {
  countWaitlisted,
  insertEntries,
  loadPersonFacts,
  type AcceptedEntry,
} from "./create-entries-repository.ts";
import { eligibility, type EligibilityWarning } from "./eligibility.ts";
import { missingExtraFields } from "./extra-values.ts";
import {
  loadCompetition,
  loadExistingEntries,
  loadIndividualCategories,
  loadMemberships,
} from "./options-repository.ts";

interface ItemSuccess {
  /** Null in a dry run. */
  readonly id: string | null;
  readonly status: "registered" | "waitlisted";
  readonly queuePosition: number | null;
  readonly warnings: readonly (
    | EligibilityWarning
    | { readonly code: "extra_missing"; readonly params: { readonly field: string } }
  )[];
}

/** Saved with the idempotency key, so it holds IDs, statuses and codes only. */
type ItemResult = ItemSuccess | ItemFailure;

type BatchResult =
  | { readonly outcome: "not_found" | "registration_not_open" | "idempotency_key_reused" }
  | { readonly outcome: "done"; readonly results: readonly ItemResult[] };

interface Batch {
  readonly principal: AccountPrincipal;
  readonly competitionId: string;
  readonly items: readonly NewEntryItem[];
  /** Null in a dry run: no entry is saved and nobody is notified. */
  readonly save: {
    readonly key: string;
    /** The request itself holds personal data and is not stored. */
    readonly requestHash: string;
  } | null;
}

function registerBatch(
  { transactions, clock, notifications }: Services,
  { principal, competitionId, items, save }: Batch,
): Promise<BatchResult> {
  return transactions.write("entry.create", async (tx): Promise<BatchResult> => {
    const now = clock.now();
    const nextId = uuidv7Generator(clock);
    const key = save && {
      actorAccountId: principal.accountId,
      operation: "entry.create" as const,
      key: save.key,
    };
    const personIds = [
      ...new Set(items.flatMap((item) => ("entry" in item ? [item.entry.personId] : []))),
    ];
    // Sent together: every entry of a competition writes its row, so a short transaction
    // conflicts with fewer others.
    const [
      previous,
      competition,
      registrants,
      persons,
      memberships,
      existing,
      { categories, weightClasses },
      extraFields,
      alreadyWaiting,
    ] = await Promise.all([
      key ? previousCreation(tx, key) : undefined,
      loadCompetition(tx, competitionId),
      loadRegistrants(tx, personIds),
      loadPersonFacts(tx, personIds),
      loadMemberships(tx, personIds),
      loadExistingEntries(tx, competitionId, personIds),
      loadIndividualCategories(tx, competitionId),
      loadExtraFieldRows(tx, competitionId),
      countWaitlisted(tx, competitionId),
    ]);
    if (previous && now.getTime() - previous.updated_at.getTime() < replayWindow) {
      if (previous.request_body !== save?.requestHash) return { outcome: "idempotency_key_reused" };
      return { outcome: "done", results: JSON.parse(previous.response_body) as ItemResult[] };
    }

    if (!competition) return { outcome: "not_found" };
    const state = registrationState(competition, now);
    if (state !== "open" && state !== "full") return { outcome: "registration_not_open" };

    const fields = extraFields.map(({ field }) => field);

    // What the earlier items of the batch change for the later ones.
    const capacity = { registered: competition.registeredCount, max: competition.maxEntries };
    const choices = new Map(
      categoryItems(categories, weightClasses).map((category) => [
        category.id,
        { category, capacity: { registered: category.registeredCount, max: category.maxEntries } },
      ]),
    );
    const entered = new Set(existing.map((entry) => `${entry.personId} ${entry.categoryId}`));
    let waitlisted = alreadyWaiting;
    const accepted: AcceptedEntry[] = [];

    const register = (item: NewEntryItem, index: number): ItemResult => {
      if ("failure" in item) return item.failure;
      const { entry } = item;
      const registrant = registrants.get(entry.personId);
      const person = persons.get(entry.personId);
      const via = registrant && registeredVia(principal, competitionId, registrant);
      if (!via || !person) return { code: "not_found" };

      const path = `/entries/${String(index)}/`;
      const choice = choices.get(entry.categoryId);
      const missing = missingExtraFields(fields, entry.extraValues);
      const errors: ItemIssue[] = [];
      if (!choice) errors.push({ pointer: path + "categoryId", code: "not_in_competition" });
      else if (!choice.category.weightClasses.includes(entry.weightClass))
        errors.push({ pointer: path + "weightClass", code: "not_in_category" });
      // Only the registrant side must fill them (BR-REG-012).
      errors.push(...extraValueIssues(fields, entry.extraValues, path, via !== "staff"));
      if (!choice || errors.length) return { code: "validation_failed", errors };

      if (via === "club_representative") {
        const { clubId } = entry;
        const own =
          clubId !== null &&
          registrant.clubIds.includes(clubId) &&
          principal.clubRoles.some((role) => role.clubId === clubId);
        if (!own) return { code: "club_not_a_membership" };
      } else if (
        entry.clubId !== null &&
        !memberships.some(({ personId, id }) => personId === person.id && id === entry.clubId)
      ) {
        return { code: "club_not_a_membership" };
      }

      const place = `${person.id} ${entry.categoryId}`;
      if (entered.has(place)) return { code: "already_entered" };

      const year = Number(competition.startsOn.slice(0, 4));
      const { eligible, warnings } = eligibility(person, choice.category, year);
      if (eligible === false && !entry.acceptWarnings && save)
        return { code: "eligibility_warning", warnings };

      const places = [capacity, choice.capacity];
      const registered = places.every(({ registered, max }) => max === null || registered < max);
      if (registered) for (const each of places) each.registered += 1;
      else waitlisted += 1;
      entered.add(place);
      const status = registered ? "registered" : "waitlisted";
      const id = nextId();
      accepted.push({ ...entry, id, status, via, judoGrade: person.judoGrade });
      return {
        id: save && id,
        status,
        queuePosition: registered ? null : waitlisted,
        warnings: [
          ...warnings,
          ...missing.map((field) => ({ code: "extra_missing" as const, params: { field } })),
        ],
      };
    };
    const results = items.map(register);
    // Those whom the caller may register only as an Administrator, also in a dry run (BR-ADM-018).
    const others = withoutAdministrator(principal);
    const opened = accepted.flatMap(({ personId }) => {
      const registrant = registrants.get(personId);
      return registrant && !registeredVia(others, competitionId, registrant) ? [personId] : [];
    });
    await appendOpenings(tx, principal, "person", opened, now);
    if (!save || !key) return { outcome: "done", results };

    // Sent together too, and run in this order.
    await Promise.all([
      ...(accepted.length
        ? [
            changeCounts(
              tx,
              competitionId,
              accepted
                .filter(({ status }) => status === "registered")
                .map(({ categoryId }) => ({ categoryId, change: 1 })),
            ),
            insertEntries(tx, accepted, {
              competitionId,
              accountId: principal.accountId,
              fieldIds: new Map(extraFields.map(({ id, field }) => [field.key, id])),
              nextId,
              now,
            }),
          ]
        : []),
      rememberCreation(
        tx,
        key,
        nextId,
        previous?.id,
        save.requestHash,
        JSON.stringify(results),
        now,
      ),
    ]);
    // Reads the entries that were just written.
    if (accepted.length)
      await notifications.notify(tx, { id: "NTF-REG-001", created: accepted.map(({ id }) => id) });
    return { outcome: "done", results };
  });
}

const FAILURE_STATUS: Record<ItemFailure["code"], number> = {
  not_found: 404,
  already_entered: 409,
  person_required: 422,
  club_not_a_membership: 422,
  eligibility_warning: 422,
  validation_failed: 422,
};

/** openapi `EntryItemResult`. */
function itemBody(result: ItemResult, index: number) {
  if ("status" in result) {
    const { id, ...rest } = result;
    return { index, outcome: "succeeded", ...(id === null ? {} : { id }), ...rest };
  }
  const { code, errors, warnings } = result;
  // The codes are our own, and problemBody checks them again.
  const options = errors ? { errors: errors as readonly unknown[] as readonly FieldIssue[] } : {};
  // Without the request's trace ID, so that a repeated request gets an identical answer.
  const body: Partial<ProblemBody> = problemBody(problem(FAILURE_STATUS[code], code, options), "");
  delete body.traceId;
  return { index, outcome: "failed", ...(warnings ? { warnings } : {}), problem: body };
}

const competitionIdOf = ({ params }: RequestContext) =>
  params["competitionId"]?.toLowerCase() ?? "";

/**
 * The route is checked as an entry of the caller themselves, which every signed-in user may
 * make; `registerBatch` then checks each item's person (authorization.md §5.1).
 */
export async function createEntriesScope(context: RequestContext): Promise<ResourceFacts | null> {
  const { principal, services } = context;
  const competitionId = competitionIdOf(context);
  if (!isUuidV7(competitionId) || !(await loadCompetition(services.db, competitionId))) return null;
  return principal.kind === "account"
    ? { competitionId, personIds: [principal.personId] }
    : { competitionId };
}

export async function createEntries(context: RequestContext): Promise<ApiResult> {
  const { principal, query, body, services, idempotencyKey } = context;
  if (principal.kind !== "account") throw problem(404, "not_found");
  const competitionId = competitionIdOf(context);
  const dryRun = parseDryRun(query);
  const requestKey = dryRun ? null : requireIdempotencyKey(idempotencyKey);
  const items = parseNewEntries(body);
  const requestHash = requestHashOf([competitionId, body]);
  const batch = await registerBatch(services, {
    principal,
    competitionId,
    items,
    save: requestKey === null ? null : { key: requestKey, requestHash },
  });
  switch (batch.outcome) {
    case "not_found":
      throw problem(404, "not_found");
    case "registration_not_open":
      throw problem(409, "registration_not_open");
    case "idempotency_key_reused":
      throw problem(409, "idempotency_key_reused");
    case "done":
      return { body: { results: batch.results.map(itemBody) } };
  }
}
