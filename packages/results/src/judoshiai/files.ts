// The form of JudoShiai's "Print All" files (specs/features/results-judoshiai-files.md §3,
// packages/db/seed/judoshiai/README.md), read as untrusted input. An error names the file and
// which item of it, never a value or a field name (BR-RES-029).

export const FILE_NAMES = [
  "info.json",
  "categories.json",
  "competitors.json",
  "results.json",
  "matches.json",
] as const;
export type FileName = (typeof FILE_NAMES)[number];

/** BR-RES-017: of all files given, also those that aren't used. */
export const MAX_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 200;
/** Far over any competition (results-judoshiai-files.md §8, A8), so that no file is slow to read. */
const MAX_ITEMS = 10_000;
const MAX_CLASSES = 500;
/** JudoShiai nests at most five deep. */
const MAX_DEPTH = 10;
const MAX_NUMBER = 2 ** 31 - 1;

export type ReadErrorCode =
  | "files_too_large"
  | "file_missing"
  | "invalid_json"
  /** JSON, but not of the form that JudoShiai writes. */
  | "unexpected_form"
  /** A match or placement of a class that is in no file. */
  | "unknown_class"
  /** The files are of another day than the competition. */
  | "wrong_date";

export interface ReadError {
  code: ReadErrorCode;
  file: FileName | null;
  /** Which competitor, class, result or match of the file, from 1; null when it isn't one of them. */
  item: number | null;
}

export interface Info {
  date: string;
}
export interface Category {
  ix: number;
  category: string;
  matchStatus: number;
  mtime: number;
}
export interface Competitor {
  ix: number;
  id: string;
  flags: number;
  last: string;
  first: string;
  club: string;
  category: string;
}
export interface Placed {
  ix: number;
  pos: number;
  first: string;
  last: string;
  club: string;
}
export interface Result {
  category: string;
  competitors: Placed[];
}
export interface Match {
  category: number;
  number: number;
  comp1: number;
  comp2: number;
  score1: number;
  score2: number;
  points1: number;
  points2: number;
  time: number;
  legend: number;
}
export interface Files {
  info: Info;
  categories: Category[];
  competitors: Competitor[];
  results: Result[];
  matches: Match[];
}

class FormError extends Error {
  readonly item: number | null;
  constructor(item: number | null) {
    super("Unexpected form");
    this.item = item;
  }
}

/** A value of the file and the item of the outermost list that it is in. */
class Node {
  readonly #value: unknown;
  readonly #item: number | null;

  constructor(value: unknown, item: number | null = null) {
    this.#value = value;
    this.#item = item;
  }

  fail(): never {
    throw new FormError(this.#item);
  }

  get(field: string): Node {
    const value = this.#value;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return this.fail();
    const own = Object.hasOwn(value, field) ? (value as Record<string, unknown>)[field] : undefined;
    return new Node(own, this.#item);
  }

  /** The items, no two of which have the same key. */
  list<T>(read: (item: Node) => T, keyOf: (item: T) => unknown, most = MAX_ITEMS): T[] {
    if (!Array.isArray(this.#value) || this.#value.length > most) return this.fail();
    const keys = new Set<unknown>();
    return this.#value.map((value: unknown, index) => {
      const node = new Node(value, this.#item ?? index + 1);
      const item = read(node);
      const key = keyOf(item);
      if (keys.has(key)) node.fail();
      keys.add(key);
      return item;
    });
  }

  number(): number {
    const value = this.#value;
    if (typeof value !== "number" || !Number.isInteger(value)) return this.fail();
    return value < 0 || value > MAX_NUMBER ? this.fail() : value;
  }

  /** Without control characters or half characters, which a database may refuse. */
  text(): string {
    const value = this.#value;
    if (typeof value !== "string" || value.length > MAX_TEXT) return this.fail();
    return value
      .toWellFormed()
      .replace(/\p{Cc}/gu, " ")
      .trim();
  }
}

const readInfo = (root: Node): Info => ({ date: root.get("date").text() });

const readCategories = (root: Node): Category[] => {
  const names = new Set<string>();
  return root.get("categories").list(
    (one) => {
      const category = one.get("category").text();
      // results.json knows a class by its name only.
      if (category === "" || names.has(category)) one.fail();
      names.add(category);
      return {
        ix: one.get("ix").number(),
        category,
        matchStatus: one.get("match_status").number(),
        mtime: one.get("mtime").number(),
      };
    },
    (one) => one.ix,
    MAX_CLASSES,
  );
};

const readCompetitors = (root: Node): Competitor[] =>
  root.list(
    (one) => ({
      ix: one.get("ix").number(),
      id: one.get("id").text(),
      flags: one.get("flags").number(),
      last: one.get("last").text(),
      first: one.get("first").text(),
      club: one.get("club").text(),
      category: one.get("category").text(),
    }),
    (one) => one.ix,
  );

const readResults = (root: Node): Result[] =>
  root.list(
    (result) => ({
      category: result.get("category").text(),
      competitors: result.get("competitors").list(
        (one) => ({
          ix: one.get("ix").number(),
          pos: one.get("pos").number(),
          first: one.get("first").text(),
          last: one.get("last").text(),
          club: one.get("club").text(),
        }),
        (one) => one.ix,
      ),
    }),
    (result) => result.category,
  );

const readMatches = (root: Node): Match[] =>
  root.list(
    (one) => {
      const match = {
        category: one.get("category").number(),
        number: one.get("number").number(),
        comp1: one.get("comp1").number(),
        comp2: one.get("comp2").number(),
        score1: one.get("score1").number(),
        score2: one.get("score2").number(),
        points1: one.get("points1").number(),
        points2: one.get("points2").number(),
        time: one.get("time").number(),
        legend: one.get("legend").number(),
      };
      // Nobody (1) or not known yet (0) can be on both sides, a competitor can't.
      if (match.comp1 === match.comp2 && match.comp1 > 1) one.fail();
      return match;
    },
    (match) => `${String(match.category)}/${String(match.number)}`,
  );

/** Looks at the brackets only, before the parser makes an object of each level. */
function isTooDeep(content: Uint8Array): boolean {
  const [QUOTE, BACKSLASH] = [0x22, 0x5c];
  let depth = 0;
  let isText = false;
  for (let at = 0; at < content.length; at += 1) {
    const byte = content[at];
    if (isText) {
      if (byte === BACKSLASH) at += 1;
      else if (byte === QUOTE) isText = false;
    } else if (byte === QUOTE) isText = true;
    else if (byte === 0x5b || byte === 0x7b) {
      depth += 1;
      if (depth > MAX_DEPTH) return true;
    } else if (byte === 0x5d || byte === 0x7d) depth -= 1;
  }
  return false;
}

/**
 * The files by name, checked, or everything that is wrong with them. `info` is given also then,
 * when its own file could be read.
 */
export function parseFiles(
  files: ReadonlyMap<string, Uint8Array>,
): { ok: true; files: Files } | { ok: false; errors: ReadError[]; info: Info | null } {
  let bytes = 0;
  for (const content of files.values()) bytes += content.byteLength;
  if (bytes > MAX_BYTES) {
    return { ok: false, errors: [{ code: "files_too_large", file: null, item: null }], info: null };
  }

  const errors: ReadError[] = [];
  const read = <T>(file: FileName, reader: (root: Node) => T): T | null => {
    const content = files.get(file);
    if (!content) {
      errors.push({ code: "file_missing", file, item: null });
      return null;
    }
    if (isTooDeep(content)) {
      errors.push({ code: "unexpected_form", file, item: null });
      return null;
    }
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content));
    } catch {
      // The error's own message quotes the file.
      errors.push({ code: "invalid_json", file, item: null });
      return null;
    }
    try {
      return reader(new Node(value));
    } catch (error) {
      if (!(error instanceof FormError)) throw error;
      errors.push({ code: "unexpected_form", file, item: error.item });
      return null;
    }
  };

  const info = read("info.json", readInfo);
  const categories = read("categories.json", readCategories);
  const competitors = read("competitors.json", readCompetitors);
  const results = read("results.json", readResults);
  const matches = read("matches.json", readMatches);
  if (!info || !categories || !competitors || !results || !matches) {
    return { ok: false, errors, info };
  }

  const numbers = new Set(categories.map((one) => one.ix));
  const names = new Set(categories.map((one) => one.category));
  const lostResult = results.findIndex((one) => !names.has(one.category));
  const lostMatch = matches.findIndex((one) => !numbers.has(one.category));
  if (lostResult >= 0) {
    errors.push({ code: "unknown_class", file: "results.json", item: lostResult + 1 });
  }
  if (lostMatch >= 0) {
    errors.push({ code: "unknown_class", file: "matches.json", item: lostMatch + 1 });
  }
  return errors.length > 0
    ? { ok: false, errors, info }
    : { ok: true, files: { info, categories, competitors, results, matches } };
}
