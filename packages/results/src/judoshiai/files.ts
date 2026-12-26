// The form of JudoShiai's "Print All" files (specs/features/results-judoshiai-files.md §3,
// packages/db/seed/judoshiai/README.md), read as untrusted input. An error names the file and
// the field, never a value from the files.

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
  /** The field in the file, e.g. "[3].score1", without its value. */
  field: string | null;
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
  readonly field: string;
  constructor(field: string) {
    super("Unexpected form");
    this.field = field;
  }
}

/** A value of the file and where it is. */
class Node {
  readonly #value: unknown;
  readonly #path: string;

  constructor(value: unknown, path = "") {
    this.#value = value;
    this.#path = path;
  }

  fail(): never {
    throw new FormError(this.#path);
  }

  get(field: string): Node {
    const value = this.#value;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return this.fail();
    const own = Object.hasOwn(value, field) ? (value as Record<string, unknown>)[field] : undefined;
    return new Node(own, this.#path === "" ? field : `${this.#path}.${field}`);
  }

  /** The items, no two of which have the same key. */
  list<T>(read: (item: Node) => T, keyOf: (item: T) => unknown): T[] {
    if (!Array.isArray(this.#value)) return this.fail();
    const keys = new Set<unknown>();
    return this.#value.map((value: unknown, index) => {
      const node = new Node(value, `${this.#path}[${String(index)}]`);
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
      if (category === "" || names.has(category)) one.get("category").fail();
      names.add(category);
      return {
        ix: one.get("ix").number(),
        category,
        matchStatus: one.get("match_status").number(),
        mtime: one.get("mtime").number(),
      };
    },
    (one) => one.ix,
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
      if (match.comp1 === match.comp2 && match.comp1 > 1) one.get("comp2").fail();
      return match;
    },
    (match) => `${String(match.category)}/${String(match.number)}`,
  );

/** The files by name, checked, or everything that is wrong with them. */
export function parseFiles(
  files: ReadonlyMap<string, Uint8Array>,
): { ok: true; files: Files } | { ok: false; errors: ReadError[] } {
  let bytes = 0;
  for (const content of files.values()) bytes += content.byteLength;
  if (bytes > MAX_BYTES) {
    return { ok: false, errors: [{ code: "files_too_large", file: null, field: null }] };
  }

  const errors: ReadError[] = [];
  const read = <T>(file: FileName, reader: (root: Node) => T): T | null => {
    const content = files.get(file);
    if (!content) {
      errors.push({ code: "file_missing", file, field: null });
      return null;
    }
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content));
    } catch {
      // The error's own message quotes the file.
      errors.push({ code: "invalid_json", file, field: null });
      return null;
    }
    try {
      return reader(new Node(value));
    } catch (error) {
      if (!(error instanceof FormError)) throw error;
      errors.push({ code: "unexpected_form", file, field: error.field || null });
      return null;
    }
  };

  const info = read("info.json", readInfo);
  const categories = read("categories.json", readCategories);
  const competitors = read("competitors.json", readCompetitors);
  const results = read("results.json", readResults);
  const matches = read("matches.json", readMatches);
  if (!info || !categories || !competitors || !results || !matches) return { ok: false, errors };

  const numbers = new Set(categories.map((one) => one.ix));
  const names = new Set(categories.map((one) => one.category));
  const lostResult = results.findIndex((one) => !names.has(one.category));
  const lostMatch = matches.findIndex((one) => !numbers.has(one.category));
  if (lostResult >= 0) {
    const field = `[${String(lostResult)}].category`;
    errors.push({ code: "unknown_class", file: "results.json", field });
  }
  if (lostMatch >= 0) {
    const field = `[${String(lostMatch)}].category`;
    errors.push({ code: "unknown_class", file: "matches.json", field });
  }
  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, files: { info, categories, competitors, results, matches } };
}
