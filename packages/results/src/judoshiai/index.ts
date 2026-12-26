// The adapter for the files of JudoShiai's "Print All" (specs/features/results-judoshiai-files.md).
// The only place that knows JudoShiai's formats (BR-RES-029); written from how the program
// behaves, without its code or tables, which are GPL.
import { decodeEntryId } from "@judokisa/format";
import type {
  CompetitionResults,
  ResultClass,
  ResultCompetitor,
  ResultsWarning,
} from "../neutral.ts";
import { readDate } from "./date.ts";
import {
  classStatus,
  decodeMatch,
  isCompetitor,
  isFought,
  isMarkedWithdrawn,
  isNoMatch,
  isWaiting,
} from "./decode.ts";
import {
  parseFiles,
  type Category,
  type Competitor,
  type Files,
  type Match,
  type Placed,
  type ReadError,
} from "./files.ts";

export { FILE_NAMES, MAX_BYTES } from "./files.ts";
export type { FileName, ReadError, ReadErrorCode } from "./files.ts";

export interface ReadOptions {
  /** The competition's first and last day, YYYY-MM-DD. Without them the date isn't checked. */
  dates?: { first: string; last: string };
}

export type ReadResult =
  | { ok: true; results: CompetitionResults; warnings: ResultsWarning[] }
  /** Refused as a whole (BR-RES-017). */
  | { ok: false; errors: ReadError[] };

const textOrNull = (text: string) => (text === "" ? null : text);

function readClass(
  category: Category,
  own: { listed: Competitor[]; placed: Placed[]; matches: Match[] },
  competitors: ReadonlyMap<number, Competitor>,
): ResultClass {
  const matches = own.matches.filter((match) => !isNoMatch(match));
  const placed = own.placed.filter((one) => one.pos > 0).sort((a, b) => a.pos - b.pos);
  const placedBy = new Map(own.placed.map((one) => [one.ix, one]));
  const indexes = new Set([
    ...own.listed.map((one) => one.ix),
    ...placed.map((one) => one.ix),
    ...matches.flatMap((match) => [match.comp1, match.comp2]).filter(isCompetitor),
  ]);
  const refs = new Map(
    [...indexes].sort((a, b) => a - b).map((ix, index) => [ix, `c${String(index + 1)}`]),
  );
  const refOf = (ix: number) => refs.get(ix) ?? null;
  const canFight = (ix: number) => {
    const listed = competitors.get(ix);
    return listed !== undefined && !isMarkedWithdrawn(listed.flags);
  };

  return {
    key: String(category.ix),
    name: category.category,
    status: classStatus(category, {
      hasFought: matches.some(isFought),
      isBehind: placed.length === 0 && matches.some((match) => isWaiting(match, canFight)),
    }),
    structure: null,
    competitors: [...refs].map(([ix, ref]): ResultCompetitor => {
      const listed = competitors.get(ix);
      const named = listed ?? placedBy.get(ix);
      return {
        ref,
        firstName: textOrNull(named?.first ?? ""),
        lastName: textOrNull(named?.last ?? ""),
        club: textOrNull(named?.club ?? ""),
        entryId: decodeEntryId(listed?.id ?? ""),
        withdrawn: isMarkedWithdrawn(listed?.flags ?? 0),
      };
    }),
    placements: placed.flatMap(({ ix, pos }) => {
      const ref = refOf(ix);
      return ref === null ? [] : [{ position: pos, ref }];
    }),
    matches: matches
      .sort((a, b) => a.number - b.number)
      .map((match) => decodeMatch(match, category, refOf)),
  };
}

function readResults(files: Files): CompetitionResults {
  const competitors = new Map(files.competitors.map((one) => [one.ix, one]));
  const listed = Map.groupBy(files.competitors, (one) => one.category);
  const placed = new Map(files.results.map((one) => [one.category, one.competitors]));
  const matches = Map.groupBy(files.matches, (match) => match.category);
  return {
    source: "judoshiai_files",
    classes: files.categories.map((category) =>
      readClass(
        category,
        {
          listed: listed.get(category.category) ?? [],
          placed: placed.get(category.category) ?? [],
          matches: matches.get(category.ix) ?? [],
        },
        competitors,
      ),
    ),
  };
}

/**
 * Reads the files of one "Print All" folder, by their names. Other files only count towards the
 * size. The structures of the classes are still open: `prepareResults` works them out.
 */
export function readJudoshiaiFiles(
  content: ReadonlyMap<string, Uint8Array>,
  { dates }: ReadOptions = {},
): ReadResult {
  const parsed = parseFiles(content);
  const info = parsed.ok ? parsed.files.info : parsed.info;
  const date = info ? readDate(info.date) : null;
  // Told together with the faults of the files, not only after them.
  const isOtherDay = date !== null && dates && (date < dates.first || date > dates.last);
  const dateErrors: ReadError[] = isOtherDay
    ? [{ code: "wrong_date", file: "info.json", item: null }]
    : [];
  if (!parsed.ok) return { ok: false, errors: [...parsed.errors, ...dateErrors] };
  if (isOtherDay) return { ok: false, errors: dateErrors };
  return {
    ok: true,
    results: readResults(parsed.files),
    warnings: date === null ? [{ code: "date_unreadable", classKey: null, count: 1 }] : [],
  };
}
