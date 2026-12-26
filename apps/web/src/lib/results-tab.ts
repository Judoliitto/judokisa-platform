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

/** The chosen group's key, or ALL. An unknown or missing value shows the first group. */
export function selectedGroup(groups: readonly CategoryGroup[], param: string | null): string {
  if (param === ALL || groups.some((group) => group.key === param)) return param ?? ALL;
  return groups[0]?.key ?? ALL;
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
  position: number;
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
 * Competitors by name, by club, and classes by name. Of competitors the list holds those with a
 * placement (results-interface.md §3.2), each of them at every place received.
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
    const byRef = new Map(listed.competitors.map((one) => [one.ref, one]));
    for (const { position, ref } of listed.placements) {
      const one = byRef.get(ref);
      if (!one) continue;
      const found = { listed, position, ref, name: one.name ?? "" };
      if (isHit(found.name, wanted)) competitors.push(found);
      const club = one.club ?? "";
      if (isHit(club, wanted)) clubs.set(club, [...(clubs.get(club) ?? []), found]);
    }
  }
  const byPlace = (a: Found & { name: string }, b: Found & { name: string }) =>
    a.position - b.position || collator.compare(a.name, b.name);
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
