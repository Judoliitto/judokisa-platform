// The Tulokset tab (features/results-interface.md §5, BR-RES-002): the classes grouped by
// category, one group or all at a time, and the search over them. Pure functions, so they can be
// tested without rendering. Places are never calculated or re-ranked.
import type { components } from "@judokisa/api-client";
import { displayWeightClass } from "@judokisa/format";

export type ListedClass = components["schemas"]["ListedClassResults"];
type Category = NonNullable<ListedClass["category"]>;

/** The address's `sarja`: a category's code, or one of these. */
export const CATEGORY_PARAM = "sarja";
export const ALL = "kaikki";
/** The address's `nakyma`: the medal table by club instead of the classes. */
export const VIEW_PARAM = "nakyma";
export const MEDALS = "mitalit";
/** The classes that match no category of the competition (BR-RES-022). */
export const OTHER = "muut";

export interface CategoryGroup {
  /** The value of `sarja`. */
  key: string;
  /** null for the classes that match no category. */
  category: Category | null;
  classes: ListedClass[];
}

/** The API's order: the competition's categories, unmatched classes last. */
export function categoryGroups(classes: readonly ListedClass[]): CategoryGroup[] {
  return [...Map.groupBy(classes, (one) => one.category?.code ?? OTHER)].map(([key, own]) => ({
    key,
    category: own[0]?.category ?? null,
    classes: own,
  }));
}

/** The chosen group's key, or ALL, which an unknown or missing value shows too. */
export function selectedGroup(groups: readonly CategoryGroup[], param: string | null): string {
  return groups.find((group) => group.key === param)?.key ?? ALL;
}

/**
 * "P15 −50 kg". A class without a matching category keeps the name as received (BR-RES-022), and
 * an open class is its category with the word for open.
 */
export function classTitle(
  { name, category, weightClass }: Pick<ListedClass, "name" | "category" | "weightClass">,
  open: string,
): string {
  if (!category) return name;
  if (weightClass === null) return category.code;
  if (weightClass === "open") return `${category.code} ${open}`;
  return `${category.code} ${displayWeightClass(weightClass)} kg`;
}

/** The places a class card shows (BR-RES-002). */
export const medalPlacements = (one: ListedClass) =>
  one.placements.filter(({ position }) => position <= 3);

export interface Found {
  listed: ListedClass;
  /** null without a placement. */
  position: number | null;
  ref: string;
}

export interface SearchResults {
  /** By competitor's name. */
  competitors: Found[];
  clubs: { club: string; found: Found[] }[];
  classes: ListedClass[];
}

/** A query shorter than this, spaces aside, finds nothing yet and the classes stay. */
export const MIN_SEARCH = 2;

const words = (text: string) =>
  text
    .toLocaleLowerCase("fi")
    .replaceAll("\u2212", "-")
    .split(/[\s,|/]+/)
    .filter(Boolean);

/** Every word of the query starts a word of the text. A hyphenated word also by its parts. */
function isHit(text: string, query: readonly string[]): boolean {
  const own = words(text).flatMap((word) => [word, ...word.split("-").filter(Boolean)]);
  return query.every((wanted) => own.some((word) => word.startsWith(wanted)));
}

export const isSearch = (query: string) => words(query).join("").length >= MIN_SEARCH;

const collator = new Intl.Collator("fi");

/**
 * Competitors by name, by club, and classes by name. Everyone who competed is found: at every place
 * received, or once without one (results-interface.md §3.2). The placed ones are first.
 */
export function searchResults(
  classes: readonly ListedClass[],
  query: string,
  open: string,
): SearchResults {
  const wanted = words(query);
  const competitors: (Found & { name: string })[] = [];
  const clubs = new Map<string, (Found & { name: string })[]>();
  for (const listed of classes) {
    const places = Map.groupBy(listed.placements, (one) => one.ref);
    for (const one of listed.competitors) {
      const name = one.name ?? "";
      const club = one.club ?? "";
      const isNameHit = isHit(name, wanted);
      const isClubHit = isHit(club, wanted);
      if (!isNameHit && !isClubHit) continue;
      for (const position of places.get(one.ref)?.map((place) => place.position) ?? [null]) {
        const found = { listed, position, ref: one.ref, name };
        if (isNameHit) competitors.push(found);
        if (isClubHit) clubs.set(club, [...(clubs.get(club) ?? []), found]);
      }
    }
  }
  const byPlace = (a: Found & { name: string }, b: Found & { name: string }) =>
    (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
    collator.compare(a.name, b.name);
  const compact = wanted.join("");
  return {
    competitors: competitors.sort(byPlace),
    clubs: [...clubs]
      .sort(([a], [b]) => collator.compare(a, b))
      .map(([club, found]) => ({ club, found: found.sort(byPlace) })),
    classes: classes.filter((listed) => {
      const { name, category, weightClass } = listed;
      const title = classTitle(listed, open);
      return (
        isHit([title, name, category?.name.fi, category?.name.en, weightClass].join(" "), wanted) ||
        words(title).join("").startsWith(compact)
      );
    }),
  };
}
