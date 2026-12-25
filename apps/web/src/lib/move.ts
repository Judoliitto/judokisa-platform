// Moving several entries to one weight class (features/registration-organizers.md BR-REG-115 to
// BR-REG-118 and BR-REG-122): what a preview of the move means for the dialog, the target it
// starts with, and the move that waits for a missing class. Pure functions.
import type { components } from "@judokisa/api-client";
import { weightOrder } from "./competitors.ts";

export type MoveResult = components["schemas"]["EntryMoveResult"];
export type MoveItem = components["schemas"]["EntryMoveItem"];

/** The most entries one move takes (openapi `EntryMove`). */
export const MOVE_LIMIT = 100;

export interface MoveCategory {
  readonly id: string;
  readonly code: string;
  readonly name: { readonly fi: string; readonly en?: string | null };
  readonly entryType: string;
  readonly minAge: number | null;
  readonly maxAge: number | null;
  readonly gender: string;
  readonly maxEntries: number | null;
  readonly weightClasses: readonly string[];
}

/** The categories entries can be moved to. */
export const targetCategories = <Category extends MoveCategory>(categories: readonly Category[]) =>
  categories.filter(
    ({ entryType, weightClasses }) => entryType === "individual" && weightClasses.length > 0,
  );

/** The first class of the category at least as heavy as `wanted`, else its heaviest. */
export function weightFor(weightClasses: readonly string[], wanted: string | null): string {
  if (wanted !== null && weightClasses.includes(wanted)) return wanted;
  return (
    weightClasses.find((each) => weightOrder(each) >= weightOrder(wanted)) ??
    weightClasses.at(-1) ??
    ""
  );
}

interface Chosen {
  readonly category: { readonly id: string };
  readonly weightClass: string | null;
}

export interface Target {
  readonly categoryId: string;
  readonly weightClass: string;
}

/**
 * The target the dialog opens with: the given category, else that of the last entry chosen, with
 * the class for the heaviest entry. `chosen` is in the list's default order. Null without any
 * category to move to.
 */
export function defaultTarget(
  categories: readonly MoveCategory[],
  chosen: readonly Chosen[],
  categoryId: string | null,
): Target | null {
  const targets = targetCategories(categories);
  const last = chosen.at(-1);
  const category =
    targets.find(({ id }) => id === categoryId) ??
    targets.find(({ id }) => id === last?.category.id) ??
    targets[0];
  if (!category) return null;
  const heaviest =
    categoryId === null
      ? (last?.weightClass ?? null)
      : (chosen
          .map(({ weightClass }) => weightClass)
          .toSorted((a, b) => weightOrder(a) - weightOrder(b))
          .at(-1) ?? null);
  return { categoryId: category.id, weightClass: weightFor(category.weightClasses, heaviest) };
}

/** The warnings that the move must accept (BR-REG-007). A missing date of birth is not one. */
export const INELIGIBLE = ["age_ineligible", "gender_ineligible"];

export const isIneligible = (item: MoveItem) =>
  item.warnings.some(({ code }) => INELIGIBLE.includes(code));

/**
 * A preview as the dialog shows it. `changing` are the IDs of the chosen entries that are now in
 * another category: only they can take a place or newly be over capacity. `excluded` are those
 * the organizer leaves out; only one already entered in the target category can be.
 */
export function movePlan(
  preview: MoveResult,
  changing: ReadonlySet<string>,
  excluded: ReadonlySet<string>,
) {
  const staying = preview.entries.filter(({ outcome }) => outcome === "unchanged");
  const entered = preview.entries.filter(({ outcome }) => outcome === "already_entered");
  const going = preview.entries.filter(({ outcome }) => outcome === "moved");
  const incoming = going.filter(
    ({ entryId, status }) => status === "registered" && changing.has(entryId),
  );
  const over = incoming.filter(({ overCapacity }) => overCapacity);
  const warned = going.filter(isIneligible);
  /** What the organizer accepts. Another set of warnings, or another excess, asks again. */
  const warnings = warned
    .flatMap(({ entryId, warnings: found }) =>
      found.flatMap(({ code }) => (INELIGIBLE.includes(code) ? [`${entryId}:${code}`] : [])),
    )
    .sort()
    .join(" ");
  const excess = over.length
    ? [String(preview.target.freePlaces), ...over.map(({ entryId }) => entryId).sort()].join(" ")
    : "";
  return {
    staying,
    entered,
    going,
    warned,
    incoming,
    over,
    warningsKey: warnings,
    excessKey: excess,
    /** Already entered ones that are not yet left out: the move is refused with them. */
    unresolved: entered.filter(({ entryId }) => !excluded.has(entryId)),
    /** What the move sends: everything but what is left out. */
    sent: preview.entries
      .filter(({ outcome, entryId }) => outcome !== "already_entered" || !excluded.has(entryId))
      .map(({ entryId }) => entryId),
  };
}

export type MovePlan = ReturnType<typeof movePlan>;

/** A move that waits for a missing category or weight class (BR-REG-122). */
export interface WaitingMove {
  /** The categories as they were last seen, by ID. */
  readonly known: ReadonlyMap<string, string>;
  /** The category added or changed since the move was left, to move to. */
  readonly readyId: string | null;
}

/** What the organizer defines of a category: entries counted in it don't change this. */
const definition = (category: MoveCategory) =>
  JSON.stringify([
    category.code,
    category.name.fi,
    category.name.en ?? null,
    category.minAge,
    category.maxAge,
    category.gender,
    category.maxEntries,
    category.weightClasses,
  ]);

const definitions = (categories: readonly MoveCategory[]) =>
  new Map(targetCategories(categories).map((each) => [each.id, definition(each)]));

export const waitFor = (categories: readonly MoveCategory[]): WaitingMove => ({
  known: definitions(categories),
  readyId: null,
});

/** The waiting move with what has happened to the categories. The same one when nothing has. */
export function noticeCategories(
  waiting: WaitingMove,
  categories: readonly MoveCategory[],
): WaitingMove {
  const known = definitions(categories);
  const changed = [...known].filter(([id, value]) => waiting.known.get(id) !== value);
  const isGone = [...waiting.known.keys()].some((id) => !known.has(id));
  if (changed.length === 0 && !isGone) return waiting;
  const readyId = changed.at(-1)?.[0] ?? waiting.readyId;
  return { known, readyId: readyId !== null && known.has(readyId) ? readyId : null };
}
