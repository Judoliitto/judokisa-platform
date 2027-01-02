// moveEntries (features/registration-organizers.md BR-REG-115 to BR-REG-119): staff move several
// individual entries to one weight class, all of them or none. The number of queries doesn't
// depend on the number of entries.
import { mayExceedCapacity, type AccountPrincipal } from "@judokisa/authz";
import { uuidv7Generator, type Tx } from "@judokisa/db";
import { appendAudits } from "../audit.ts";
import { version } from "../competitions/version.ts";
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext, Services } from "../route.ts";
import { changeCounts } from "./counts.ts";
import { parseDryRun, parseEntryMove, type EntryMove } from "./create-entries-input.ts";
import { loadPersonFacts } from "./create-entries-repository.ts";
import { eligibility, type EligibilityWarning } from "./eligibility.ts";
import {
  EntryRefused,
  loadEntriesFacts,
  refusalProblem,
  type EntryFacts,
  type EntryRefusalCode,
} from "./entry-access.ts";
import { loadExistingEntries } from "./options-repository.ts";
import { places, promoteWaitlisted } from "./promotion.ts";
import { loadTargetClass } from "./target-class.ts";

interface Request {
  readonly principal: AccountPrincipal;
  readonly competitionId: string;
  readonly move: EntryMove;
  readonly dryRun: boolean;
}

/** openapi `EntryMoveItem`. IDs and codes only. */
interface MoveItem {
  readonly entryId: string;
  readonly outcome: "moved" | "unchanged" | "already_entered";
  readonly version: string;
  readonly status: string;
  readonly overCapacity: boolean;
  readonly warnings: readonly EligibilityWarning[];
  /** The person's other entry, which is or comes in the target category. */
  readonly otherEntryId: string | null;
}

interface MoveResult {
  readonly moveId: string | null;
  readonly target: {
    readonly categoryId: string;
    readonly weightClass: string;
    readonly maxEntries: number | null;
    readonly freePlaces: number | null;
    readonly entryIds: readonly string[];
  };
  readonly entries: readonly MoveItem[];
}

interface Selected {
  readonly entry: EntryFacts;
  readonly personId: string;
  /** Its place in the request. */
  readonly index: number;
}

interface Planned extends Selected {
  readonly item: MoveItem;
  readonly changesCategory: boolean;
  /** The warnings must be accepted (BR-REG-007). */
  readonly ineligible: boolean;
}

/** Refuses the whole move, naming each entry that `issue` applies to. */
function refuseEach<Item extends { readonly index: number }>(
  code: EntryRefusalCode,
  items: readonly Item[],
  issue: (item: Item) => { field?: string; code: string; params?: object }[],
): void {
  const errors = items.flatMap((item) =>
    issue(item).map(({ field = "id", ...rest }) => ({
      pointer: `/entries/${String(item.index)}/${field}`,
      ...rest,
    })),
  );
  if (errors.length) throw new EntryRefused(code, { errors });
}

/** The entries as this transaction sees them, in request order, if all of them may be moved. */
async function loadSelected(tx: Tx, competitionId: string, move: EntryMove): Promise<Selected[]> {
  const facts = await loadEntriesFacts(
    tx,
    move.entries.map(({ id }) => id),
  );
  const found = move.entries.map((sent, index) => ({ sent, index, entry: facts.get(sent.id) }));
  // The same answer for an entry of another competition and for one that doesn't exist.
  refuseEach("validation_failed", found, ({ entry }) =>
    entry?.competitionId === competitionId ? [] : [{ code: "not_in_competition" }],
  );
  const selected = found.flatMap(({ entry, ...rest }) => {
    const personId = entry?.personIds[0];
    return entry && personId !== undefined ? [{ ...rest, entry, personId }] : [];
  });
  if (selected.length !== found.length) throw new Error("Participant missing");

  refuseEach("validation_failed", selected, ({ entry }) =>
    entry.entryType === "individual" ? [] : [{ code: "not_individual" }],
  );
  // Also one that is already in the target class: the caller's list is out of date.
  refuseEach("version_mismatch", selected, ({ entry, sent }) =>
    version(entry.updatedAt) === sent.version
      ? []
      : [{ field: "version", code: "version_mismatch", params: { entryId: entry.id } }],
  );
  if (selected.some(({ entry }) => entry.competitionStatus !== "published"))
    throw new EntryRefused("competition_ended");
  refuseEach("invalid_status_change", selected, ({ entry }) =>
    entry.status === "registered" || entry.status === "waitlisted"
      ? []
      : [{ code: "invalid_status_change", params: { entryId: entry.id } }],
  );
  return selected;
}

type Category = Awaited<ReturnType<typeof loadTargetClass>>;

/**
 * What becomes of each entry, in request order. The entries registered first come first: they get
 * the free places, and of two entries of one person the later one is `already_entered`.
 */
async function plan(
  tx: Tx,
  competitionId: string,
  selected: readonly Selected[],
  category: Category,
  weightClass: string,
): Promise<Planned[]> {
  const personIds = [...new Set(selected.map(({ personId }) => personId))];
  const persons = await loadPersonFacts(tx, personIds);
  /** The entry each person has in the target category. */
  const entered = new Map(
    (await loadExistingEntries(tx, competitionId, personIds))
      .filter(({ categoryId }) => categoryId === category.id)
      .map(({ personId, entryId }) => [personId, entryId]),
  );
  let free = freePlaces(category);

  const planOne = (each: Selected): Planned => {
    const { entry, personId } = each;
    const changesCategory = entry.categoryId !== category.id;
    const same = {
      entryId: entry.id,
      version: version(entry.updatedAt),
      status: entry.status,
      overCapacity: entry.overCapacity,
      warnings: [],
      otherEntryId: null,
    };
    if (!changesCategory) {
      const outcome = entry.weightClass === weightClass ? "unchanged" : "moved";
      return { ...each, item: { ...same, outcome }, changesCategory, ineligible: false };
    }
    const person = persons.get(personId);
    if (!person) throw new Error("Participant missing");
    const { eligible, warnings } = eligibility(
      person,
      category,
      Number(entry.startsOn.slice(0, 4)),
    );
    const otherEntryId = entered.get(personId) ?? null;
    if (otherEntryId !== null) {
      const item: MoveItem = { ...same, outcome: "already_entered", warnings, otherEntryId };
      return { ...each, item, changesCategory, ineligible: eligible === false };
    }
    entered.set(personId, entry.id);
    // A waitlisted entry takes no place (BR-REG-118).
    const registered = entry.status === "registered";
    const overCapacity = registered && free <= 0;
    if (registered) free -= 1;
    const item: MoveItem = { ...same, outcome: "moved", overCapacity, warnings };
    return { ...each, item, changesCategory, ineligible: eligible === false };
  };
  return selected
    .toSorted((a, b) => (a.entry.id < b.entry.id ? -1 : 1))
    .map(planOne)
    .toSorted((a, b) => a.index - b.index);
}

/** Zero also when a lowered capacity is below the registered count. */
const freePlaces = ({ maxEntries: max, registeredCount: registered }: Category) =>
  Math.max(0, places({ max, registered }));

/** The registered and waitlisted entries of a class, in the order they were made. */
async function loadClass(tx: Tx, categoryId: string, weightClass: string): Promise<string[]> {
  const { rows } = await tx.query<{ id: string }>(
    `SELECT id FROM entries
      WHERE category_id = $1 AND weight_class = $2 AND status IN ('registered', 'waitlisted')
      ORDER BY id`,
    [categoryId, weightClass],
  );
  return rows.map(({ id }) => id);
}

/** What a dry run only reports. */
function refuseUnlessAccepted(planned: readonly Planned[], category: Category, move: EntryMove) {
  refuseEach("already_entered", planned, ({ item: { outcome, entryId, otherEntryId } }) =>
    outcome === "already_entered"
      ? [{ code: "already_entered", params: { entryId, otherEntryId } }]
      : [],
  );
  if (!move.acceptWarnings)
    refuseEach("eligibility_warning", planned, ({ ineligible, item: { entryId, warnings } }) =>
      ineligible
        ? warnings.map((warning) => ({
            code: warning.code,
            params: { entryId, ...("params" in warning ? warning.params : {}) },
          }))
        : [],
    );
  const taking = planned.filter(
    ({ changesCategory, entry }) => changesCategory && entry.status === "registered",
  ).length;
  const free = freePlaces(category);
  if (taking > free && !move.overCapacity)
    throw new EntryRefused("category_full", {
      errors: [
        {
          pointer: "/overCapacity",
          code: "category_full",
          params: { freePlaces: free, entries: taking },
        },
      ],
    });
}

async function run(
  { clock, notifications }: Services,
  { principal, competitionId, move, dryRun }: Request,
  tx: Tx,
): Promise<MoveResult> {
  const now = clock.now();
  const { categoryId, weightClass } = move;
  const selected = await loadSelected(tx, competitionId, move);
  const category = await loadTargetClass(tx, competitionId, categoryId, weightClass);
  const planned = await plan(tx, competitionId, selected, category, weightClass);
  const { maxEntries } = category;
  const target = {
    categoryId,
    weightClass,
    maxEntries,
    freePlaces: maxEntries === null ? null : freePlaces(category),
    entryIds: await loadClass(tx, categoryId, weightClass),
  };
  const items = planned.map(({ item }) => item);
  if (dryRun) return { moveId: null, target, entries: items };

  refuseUnlessAccepted(planned, category, move);
  const moved = planned.filter(({ item }) => item.outcome === "moved");
  if (!moved.length) return { moveId: null, target, entries: items };

  const moveId = uuidv7Generator(clock)();
  const movedIds = moved.map(({ entry }) => entry.id);
  const changing = moved.filter(({ changesCategory }) => changesCategory);
  // Writes the competition's row in any case, so a simultaneous registration, move or category
  // edit conflicts and is run again (BR-REG-014).
  await changeCounts(
    tx,
    competitionId,
    changing
      .filter(({ entry }) => entry.status === "registered")
      .flatMap(({ entry }) => [
        { categoryId: entry.categoryId, change: -1 as const },
        { categoryId, change: 1 as const },
      ]),
  );
  // A later version also on a stopped clock, as nextUpdatedAt gives.
  await tx.query(
    `UPDATE entries SET category_id = $2, weight_class = $3, over_capacity = id = ANY($4::uuid[]),
            updated_at = GREATEST($5::timestamptz, updated_at + interval '1 millisecond')
      WHERE id = ANY($1::uuid[])`,
    [
      movedIds,
      categoryId,
      weightClass,
      moved.filter(({ item }) => item.overCapacity).map(({ entry }) => entry.id),
      now,
    ],
  );
  await appendAudits(
    tx,
    moved.map(({ entry, personId, item, ineligible }) => ({
      occurredAt: now,
      actorAccountId: principal.accountId,
      onBehalfOfPersonId: personId,
      // Nobody but staff may move entries, so also for their own family (BR-REG-103).
      via: "staff",
      action: "entry_moved",
      entityType: "entry",
      entityId: entry.id,
      before: { categoryId: entry.categoryId, weightClass: entry.weightClass },
      after: {
        categoryId,
        weightClass,
        moveId,
        overCapacity: item.overCapacity,
        warningsAccepted: ineligible,
      },
    })),
  );
  // Also when only waitlisted entries move: their new category may have room for them.
  if (changing.length)
    await promoteWaitlisted(tx, notifications, {
      competitionId,
      actorAccountId: principal.accountId,
      now,
    });
  const left = Map.groupBy(moved, ({ entry }) =>
    JSON.stringify([entry.categoryId, entry.weightClass]),
  );
  await notifications.notify(tx, {
    id: "entriesChanged",
    moved: [...left.values()].flatMap((group) => {
      const [first] = group;
      if (!first) return [];
      const { categoryCode, weightClass } = first.entry;
      return [{ categoryCode, weightClass, entryIds: group.map(({ entry }) => entry.id) }];
    }),
  });

  // Promotion may have registered some, also ones that didn't move.
  const after = await loadEntriesFacts(
    tx,
    items.map(({ entryId }) => entryId),
  );
  return {
    moveId,
    target,
    entries: items.map((item) => {
      const entry = after.get(item.entryId);
      if (!entry) throw new Error("Moved entry missing");
      return { ...item, version: version(entry.updatedAt), status: entry.status };
    }),
  };
}

export async function moveEntries(context: RequestContext): Promise<ApiResult> {
  const { principal, params, query, body, services } = context;
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const request: Request = {
    principal,
    competitionId: params["competitionId"]?.toLowerCase() ?? "",
    dryRun: parseDryRun(query),
    move: parseEntryMove(body),
  };
  // A dry run only reports, whatever it says. Not for a Competition Responsible (BR-REG-107).
  const { competitionId, dryRun, move } = request;
  if (move.overCapacity && !dryRun && !mayExceedCapacity(principal, competitionId))
    throw problem(403, "forbidden");
  try {
    return {
      body: await services.transactions.write("entry.move", (tx) => run(services, request, tx)),
    };
  } catch (error) {
    throw refusalProblem(error);
  }
}
