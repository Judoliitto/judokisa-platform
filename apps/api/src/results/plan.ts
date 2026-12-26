// What an import will save, worked out from neutral results and the facts of the competition
// (features/results-interface.md). Pure: repository.ts reads the facts and writes the rows.
import { createHash } from "node:crypto";
import {
  prepareResults,
  type CompetitionResults,
  type ResultClass,
  type ResultCompetitor,
  type ResultsWarning,
  type ResultsWarningCode,
} from "@judokisa/results";

/** An individual entry of the competition, in any status, and who it is for. */
export interface EntryFacts {
  readonly entryId: string;
  readonly personId: string;
  readonly firstName: string;
  readonly lastName: string;
}

export interface CategoryFacts {
  readonly id: string;
  readonly code: string;
  /** Labels such as "-57", "+100" and "open". */
  readonly weightClasses: readonly string[];
}

/** The results that the competition shows now. */
export interface ShownResults {
  readonly resultSetId: string;
  /** Null for a set that no upload made. */
  readonly contentHash: string | null;
  readonly classNames: readonly string[];
}

export interface CompetitionFacts {
  readonly entries: readonly EntryFacts[];
  /** The individual categories. */
  readonly categories: readonly CategoryFacts[];
  readonly shown: ShownResults | null;
}

export type ImportWarningCode =
  | ResultsWarningCode
  /** Named competitors who are linked to no entry (BR-RES-021). */
  | "unlinked_competitor"
  /** The class matches no category and weight class (BR-RES-022). */
  | "unmatched_class"
  /** A class of the shown results that the new ones don't have. */
  | "missing_class";

const WARNING_CODES: Readonly<Record<ImportWarningCode, true>> = {
  placements_disagree: true,
  unknown_competitor: true,
  unfinished_class: true,
  date_unreadable: true,
  unlinked_competitor: true,
  unmatched_class: true,
  missing_class: true,
};
export const isWarningCode = (code: unknown): code is ImportWarningCode =>
  typeof code === "string" && Object.hasOwn(WARNING_CODES, code);

/** A named competitor whom no entry is linked to, for who uploads only (Q167). Never logged. */
export interface UnlinkedCompetitor {
  readonly className: string;
  /** As received. */
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly club: string | null;
}

/** To be accepted before publishing (BR-RES-018). Names classes only, never a person or an ID. */
export interface ImportWarning {
  readonly code: ImportWarningCode;
  /** As received; null when it is about the whole competition. */
  readonly className: string | null;
  readonly count: number;
}

export interface ImportCounts {
  readonly classes: number;
  readonly competitors: number;
  readonly linkedCompetitors: number;
  /** Byes aren't counted. */
  readonly matches: number;
  readonly placements: number;
}

export interface EntryLink {
  readonly entryId: string;
  readonly personId: string;
}

export interface PlannedClass {
  readonly received: ResultClass;
  /** `classKey` in addresses; unique among the classes. */
  readonly slug: string;
  readonly categoryId: string | null;
  readonly weightClass: string | null;
  /** By ref; only those who are linked. */
  readonly links: ReadonlyMap<string, EntryLink>;
}

export interface ImportPlan {
  readonly source: CompetitionResults["source"];
  /** The same for the same results, whatever they are linked to (BR-RES-025). */
  readonly contentHash: string;
  readonly classes: readonly PlannedClass[];
  readonly warnings: readonly ImportWarning[];
  /** Those behind the warnings `unlinked_competitor`. */
  readonly unlinkedCompetitors: readonly UnlinkedCompetitor[];
  readonly counts: ImportCounts;
}

const withoutAccents = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Ignoring case and accents (BR-RES-021, BR-RES-006). */
export const sameName = (received: string | null, entered: string) => {
  const name = withoutAccents(received ?? "").trim();
  return name !== "" && name === withoutAccents(entered).trim();
};

/** BR-RES-021: an entry of this competition whose first or last name is the one received. */
function linkOf(
  competitor: ResultCompetitor,
  entries: ReadonlyMap<string, EntryFacts>,
): EntryLink | null {
  const entry = entries.get(competitor.entryId?.toLowerCase() ?? "");
  if (!entry) return null;
  const named =
    sameName(competitor.firstName, entry.firstName) ||
    sameName(competitor.lastName, entry.lastName);
  return named ? { entryId: entry.entryId, personId: entry.personId } : null;
}

/** Class names are compared without spaces and case (BR-RES-022). */
const comparable = (className: string) => className.replace(/\s/g, "").toLowerCase();

type ClassPlace = Pick<PlannedClass, "categoryId" | "weightClass">;

/** Every class of the competition by the names it can be received under. */
function classPlaces(categories: readonly CategoryFacts[]): ReadonlyMap<string, ClassPlace> {
  const places = new Map<string, ClassPlace>();
  for (const { id, code, weightClasses } of categories) {
    for (const label of weightClasses) {
      places.set(comparable(code + label), { categoryId: id, weightClass: label });
      // The code alone is the open class, as in the file for JudoShiai (BR-REG-114).
      if (!/^[+-]/.test(label)) {
        places.set(comparable(code), { categoryId: id, weightClass: label });
      }
    }
    if (weightClasses.length === 0) {
      places.set(comparable(code), { categoryId: id, weightClass: null });
    }
  }
  return places;
}

/** "T18-57" and "T18 -57" as t18-57, "M +100" as m-plus100; the later of two alike gets a number. */
export function classSlugs(names: readonly string[]): string[] {
  const bases = names.map(
    (name) =>
      withoutAccents(name)
        .replaceAll("+", "-plus")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "class",
  );
  const used = new Set<string>();
  return bases.map((base) => {
    let slug = base;
    // A number that another class has as its own name is left to that class.
    for (let number = 2; used.has(slug) || (slug !== base && bases.includes(slug)); number += 1) {
      slug = `${base}-${String(number)}`;
    }
    used.add(slug);
    return slug;
  });
}

/** JSON with the fields of each object in the order of their names. */
const stableJson = (value: unknown) =>
  JSON.stringify(value, (_, part: unknown) =>
    typeof part === "object" && part !== null && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );

/**
 * `warnings` are those that the adapter gave. The hash is of the results with their structures, so
 * the same files are imported again once Judokisa reads more from them.
 */
export function planImport(
  received: CompetitionResults,
  adapterWarnings: readonly ResultsWarning[],
  facts: CompetitionFacts,
): ImportPlan {
  const { results, warnings: ownWarnings } = prepareResults(received);
  const entries = new Map(facts.entries.map((entry) => [entry.entryId.toLowerCase(), entry]));
  const places = classPlaces(facts.categories);
  const slugs = classSlugs(results.classes.map((one) => one.name));
  const classes = results.classes.map((one, index): PlannedClass => ({
    received: one,
    slug: slugs[index] ?? "",
    ...(places.get(comparable(one.name)) ?? { categoryId: null, weightClass: null }),
    links: new Map(
      one.competitors.flatMap((competitor) => {
        const link = linkOf(competitor, entries);
        return link ? [[competitor.ref, link] as const] : [];
      }),
    ),
  }));

  // The keys of a source stay out of what people see (BR-RES-029).
  const classNames = new Map(results.classes.map((one) => [one.key, one.name]));
  const warnings: ImportWarning[] = [...adapterWarnings, ...ownWarnings].map(
    ({ code, classKey, count }) => ({
      code,
      className: classKey === null ? null : (classNames.get(classKey) ?? null),
      count,
    }),
  );
  const unlinkedCompetitors: UnlinkedCompetitor[] = [];
  for (const { received: one, categoryId, links } of classes) {
    const unlinked = one.competitors.filter(
      ({ ref, firstName, lastName }) =>
        (firstName !== null || lastName !== null) && !links.has(ref),
    );
    if (unlinked.length > 0) {
      warnings.push({ code: "unlinked_competitor", className: one.name, count: unlinked.length });
      for (const { firstName, lastName, club } of unlinked) {
        unlinkedCompetitors.push({ className: one.name, firstName, lastName, club });
      }
    }
    if (categoryId === null) {
      warnings.push({ code: "unmatched_class", className: one.name, count: 1 });
    }
  }
  // By name and not by key: another database of the same program has the same keys (Q63).
  const names = new Set(results.classes.map((one) => comparable(one.name)));
  for (const className of facts.shown?.classNames ?? []) {
    if (!names.has(comparable(className))) {
      warnings.push({ code: "missing_class", className, count: 1 });
    }
  }

  const total = (count: (one: PlannedClass) => number) =>
    classes.reduce((sum, one) => sum + count(one), 0);
  return {
    source: results.source,
    contentHash: createHash("sha256").update(stableJson(results)).digest("hex"),
    classes,
    warnings,
    unlinkedCompetitors,
    counts: {
      classes: classes.length,
      competitors: total((one) => one.received.competitors.length),
      linkedCompetitors: total((one) => one.links.size),
      matches: total((one) => one.received.matches.filter((match) => !match.isBye).length),
      placements: total((one) => one.received.placements.length),
    },
  };
}
