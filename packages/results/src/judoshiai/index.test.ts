import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  describeStructure,
  otherReason,
  prepareResults,
  standingsPoints,
  winningScore,
  type ResultClass,
  type ResultMatch,
} from "../index.ts";
import { randomFrom } from "../test/neutral.ts";
import { FILE_NAMES, MAX_BYTES, readJudoshiaiFiles, type ReadOptions } from "./index.ts";

const FIXTURES = join(import.meta.dirname, "..", "..", "..", "db", "seed", "judoshiai");
const SAVON = { dates: { first: "2026-10-17", last: "2026-10-17" } };

async function folder(name: string): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const file of await readdir(join(FIXTURES, name))) {
    files.set(file, await readFile(join(FIXTURES, name, file)));
  }
  return files;
}

function read(files: ReadonlyMap<string, Uint8Array>, options?: ReadOptions) {
  const answer = readJudoshiaiFiles(files, options);
  assert.ok(answer.ok, JSON.stringify(answer));
  const { results, warnings } = prepareResults(answer.results);
  return { classes: results.classes, warnings: [...answer.warnings, ...warnings] };
}

function classOf(classes: readonly ResultClass[], name: string): ResultClass {
  const found = classes.find((one) => one.name === name);
  assert.ok(found, name);
  return found;
}
const lastNameOf = (one: ResultClass, ref: string | null) =>
  one.competitors.find((each) => each.ref === ref)?.lastName ?? null;
const matchOf = (one: ResultClass, number: number): ResultMatch => {
  const found = one.matches.find((match) => match.number === number);
  assert.ok(found);
  return found;
};
/** Winner, loser, winning score, reason, seconds and golden score. */
function told(one: ResultClass, number: number) {
  const match = matchOf(one, number);
  const loser = match.winner === "blue" ? match.white : match.blue;
  return [
    lastNameOf(one, match.winner && match[match.winner]),
    lastNameOf(one, loser),
    winningScore(match),
    otherReason(match),
    match.durationSeconds,
    match.goldenScore,
  ];
}
const warned = (
  classes: readonly ResultClass[],
  warnings: { code: string; classKey: string | null }[],
) =>
  warnings
    .filter((one) => one.code !== "unfinished_class")
    .map((one) => [one.code, classes.find((each) => each.key === one.classKey)?.name]);

// Everything below is a made-up class of three, changed one value at a time.
type Row = Record<string, unknown>;
interface Sources {
  info: Row;
  categories: { categories: Row[] };
  competitors: Row[];
  results: { category: string; competitors: Row[] }[];
  matches: Row[];
}
const person = (ix: number, extra: Row = {}): Row => ({
  ix,
  id: "",
  flags: 0,
  last: `L${String(ix)}`,
  first: `F${String(ix)}`,
  club: "Club",
  category: "T15-36",
  ...extra,
});
const fight = (number: number, comp1: number, comp2: number, extra: Row = {}): Row => ({
  category: 10_001,
  number,
  comp1,
  comp2,
  score1: 1 << 16,
  score2: 0,
  points1: 10,
  points2: 0,
  time: 60,
  legend: 1,
  ...extra,
});
const sources = (change: (files: Sources) => void = () => undefined): Sources => {
  const files: Sources = {
    info: { name: "Savon Judo 2026", date: "2026-10-17", place: "Kuopio" },
    categories: {
      categories: [{ ix: 10_001, category: "T15-36", match_status: 51, mtime: 180 }],
    },
    competitors: [person(10), person(11), person(12)],
    results: [
      {
        category: "T15-36",
        competitors: [10, 11, 12].map((ix, index) => ({ ...person(ix), pos: index + 1 })),
      },
    ],
    matches: [fight(1, 10, 11), fight(2, 10, 12), fight(3, 11, 12)],
  };
  change(files);
  return files;
};
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const written = (files: Sources) =>
  new Map(Object.entries(files).map(([name, value]) => [`${name}.json`, encode(value)]));
const errorsOf = (files: ReadonlyMap<string, Uint8Array>, options?: ReadOptions) => {
  const answer = readJudoshiaiFiles(files, options);
  return answer.ok ? [] : answer.errors.map((one) => [one.code, one.file, one.item]);
};
/** The first match of the class with these values. */
const decoded = (extra: Row, mtime = 180) => {
  const files = sources(({ matches, categories }) => {
    Object.assign(matches[0] ?? {}, extra);
    Object.assign(categories.categories[0] ?? {}, { mtime });
  });
  const [one] = read(written(files)).classes;
  assert.ok(one);
  return matchOf(one, 1);
};

describe("the completed files", () => {
  it("BR-RES-014: give the five classes with their structures and no warning", async () => {
    const { classes, warnings } = read(await folder("completed"), SAVON);
    assert.deepEqual(warnings, []);
    assert.deepEqual(
      classes.map((one) => [one.name, one.status, one.structure, one.competitors.length]),
      [
        ["T18-57", "finished", "knockout", 8],
        ["T15-36", "finished", "pool", 4],
        ["P15-50", "finished", "knockout", 7],
        ["P11-50", "finished", "two_pools", 6],
        ["T13-40", "finished", "best_of_three", 2],
      ],
    );
    assert.deepEqual(describeStructure(classOf(classes, "P15-50")), {
      kind: "knockout",
      rounds: [
        { name: "quarter_final", matches: [1, 2, 3, 4] },
        { name: "semi_final", matches: [5, 6] },
        { name: "final", matches: [11] },
      ],
      repechage: [{ matches: [7, 8] }],
      bronze: [9, 10],
    });
    // The third match of best of three has nobody on either side.
    assert.equal(classOf(classes, "T13-40").matches.length, 2);
  });

  it("BR-RES-009, BR-RES-010, BR-RES-034: give the pool tables", async () => {
    const { classes } = read(await folder("completed"));
    const rows = (name: string) => {
      const one = classOf(classes, name);
      return describeStructure(one).pools?.map((pool) =>
        pool.rows.map((row) => [lastNameOf(one, row.ref), row.wins, row.points, row.rank]),
      );
    };
    assert.deepEqual(rows("T15-36"), [
      [
        ["VUORENSOLA", 3, 200, 1],
        ["KAISLARANTA", 2, 20, 2],
        ["KUUSIMÄKI", 1, 1, 3],
        ["KOIVURANTA", 0, 0, 4],
      ],
    ]);
    assert.deepEqual(rows("P11-50")?.[0]?.[0], ["PAJUOJA", 2, 101, 1]);
  });

  it("BR-RES-012, BR-RES-020: tell how matches were won", async () => {
    const { classes } = read(await folder("completed"));
    const [t18, p15, t15] = ["T18-57", "P15-50", "T15-36"].map((name) => classOf(classes, name));
    assert.ok(t18 && p15 && t15);
    assert.deepEqual(told(t18, 11), ["KOSKINEN", "SAARINEN", "ippon", null, 117, false]);
    assert.deepEqual(told(t18, 4), ["RANTAKALLIO", "KARHULAMPI", "waza_ari", null, 71, true]);
    assert.deepEqual(told(t18, 8), ["KOSKENNISKA", "KARHULAMPI", "other", "walkover", null, false]);
    assert.deepEqual(told(p15, 4), [
      "SUOLAHTI",
      "HIEKKANIEMI",
      "other",
      "hansoku_make",
      141,
      false,
    ]);
    const shidos = matchOf(p15, 4);
    assert.equal(shidos.score?.[shidos.winner === "blue" ? "white" : "blue"].shido, 3);
    assert.equal(told(t15, 3)[3], "decision");
    assert.equal(standingsPoints(matchOf(t15, 3)), 0);
  });

  it("BR-RES-021, BR-RES-036: hold entry IDs, and null for someone added at the venue", async () => {
    const { classes } = read(await folder("completed"));
    const all = classes.flatMap((one) => one.competitors);
    assert.equal(all.filter((one) => one.entryId === null).length, 3);
    for (const { entryId } of all) {
      if (entryId !== null) assert.match(entryId, /^0193a5c0-0000-7000-8000-\d{12}$/);
    }
  });

  it("BR-RES-030: have the same keys after a correction, each once", async () => {
    const keys = async (name: string) =>
      read(await folder(name)).classes.flatMap((one) => [
        one.key,
        ...one.matches.map((match) => match.key),
      ]);
    const before = await keys("completed");
    assert.equal(new Set(before).size, before.length);
    assert.deepEqual(await keys("corrected"), before);
    assert.deepEqual(read(await folder("corrected")).warnings, []);
  });

  it("BR-RES-029: hold no number, code or field name of JudoShiai", async () => {
    const own = new Set<string>();
    const collect = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(collect);
      else if (typeof value === "object" && value !== null) {
        for (const [key, inner] of Object.entries(value)) {
          own.add(key);
          collect(inner);
        }
      }
    };
    collect(read(await folder("completed")).classes);
    const foreign = ["ix", "comp1", "score1", "points1", "legend", "flags", "pos", "mtime", "time"];
    assert.deepEqual(
      foreign.filter((name) => own.has(name)),
      [],
    );
    assert.deepEqual(
      foreign.filter((name) => own.has(name.replace("1", "2"))),
      [],
    );
  });
});

describe("the files of the trial run", () => {
  it("BR-RES-014, BR-RES-038: every finished class gets its structure", async () => {
    const { classes, warnings } = read(await folder("trial-run"), SAVON);
    assert.deepEqual(
      Object.fromEntries(classes.map((one) => [one.name, [one.status, one.structure]])),
      {
        "P13 avoin": ["finished", "knockout"],
        "P13-50": ["finished", "pool"],
        "P15-50": ["finished", "knockout"],
        "T18-57": ["finished", "knockout"],
        "T15-48": ["in_progress", "pool"],
        "P18 avoin": ["finished", "knockout"],
        "T13-52": ["finished", "best_of_three"],
        "T13-40": ["finished", "best_of_three"],
        "T15-36": ["finished", "pool"],
        "T18-44": ["finished", "pool"],
        "P15-38": ["in_progress", "unknown"],
        "N21-57": ["finished", "pool"],
        "P11-50": ["finished", "two_pools"],
        "P11-27": ["scheduled", "unknown"],
        "T11-25/36": ["finished", "pool"],
        "T15-63": ["finished", "pool"],
        "P15-66": ["finished", "two_pools"],
        "N-48": ["finished", "unknown"],
      },
    );
    // Two didn't come to their matches there, but JudoShiai counted the walkovers as wins.
    assert.deepEqual(warned(classes, warnings), [["placements_disagree", "T11-25/36"]]);
    assert.equal(warnings.filter((one) => one.code === "unfinished_class").length, 3);
  });

  it("BR-RES-014: a bracket of 17 has its repechage by rounds", async () => {
    const one = classOf(read(await folder("trial-run")).classes, "P13 avoin");
    const structure = describeStructure(one);
    assert.deepEqual(
      structure.rounds?.map((round) => [round.name, round.matches.length]),
      [
        ["round_1", 16],
        ["round_2", 8],
        ["quarter_final", 4],
        ["semi_final", 2],
        ["final", 1],
      ],
    );
    assert.deepEqual(
      structure.repechage?.map((round) => round.matches),
      [
        [29, 30, 31, 32],
        [33, 34, 35, 36],
        [39, 40],
      ],
    );
    assert.deepEqual(structure.bronze, [41, 42]);
  });

  it("BR-RES-035, BR-RES-036: a withdrawal voids matches, and a cut ID is no entry ID", async () => {
    const one = classOf(read(await folder("trial-run")).classes, "T15-63");
    const marked = one.competitors.filter((each) => each.withdrawn);
    assert.equal(marked.length, 1);
    assert.equal(marked[0]?.entryId, null);
    const rows = describeStructure(one).pools?.[0]?.rows;
    assert.deepEqual(
      rows?.map((row) => [row.wins, row.rank, row.withdrew]),
      [
        [2, 1, false],
        [1, 2, false],
        [0, 3, false],
        [0, null, true],
      ],
    );
    assert.equal(rows[3]?.ref, marked[0].ref);
  });

  it("BR-RES-020: a golden score has no length when the regular time isn't known", async () => {
    const { classes } = read(await folder("trial-run"));
    const golden = (name: string) =>
      classOf(classes, name).matches.filter((one) => one.goldenScore);
    assert.ok(golden("P13 avoin").length > 0);
    assert.ok(golden("P13 avoin").every((one) => one.durationSeconds === null));
    assert.deepEqual(told(classOf(classes, "P15-66"), 3).slice(2), [
      "other",
      "decision",
      180,
      true,
    ]);
    // Entered with a shorter regular time than the class has.
    assert.equal(matchOf(classOf(classes, "T18-57"), 11).durationSeconds, null);
  });

  it("BR-RES-037: cancelled matches weren't fought, and the class has no bracket", async () => {
    const { classes, warnings } = read(await folder("trial-run-disqualified"));
    const bracket = classOf(classes, "P15-50");
    assert.deepEqual([bracket.status, bracket.structure], ["in_progress", "unknown"]);
    const cancelled = matchOf(bracket, 11);
    assert.deepEqual(
      [cancelled.status, cancelled.winner, cancelled.score, cancelled.durationSeconds],
      ["scheduled", null, null, null],
    );
    assert.equal(matchOf(bracket, 8).isBye, true);
    const pool = classOf(classes, "T11-25/36");
    assert.deepEqual(
      pool.placements.map((one) => one.position),
      [1, 2, 3, 5],
    );
    assert.deepEqual(warned(classes, warnings), [["placements_disagree", "T11-25/36"]]);
  });

  it("BR-RES-034: other points in the hall change the places, not Judokisa's points", async () => {
    const rows = async (name: string) => {
      const one = classOf(read(await folder(name)).classes, "T15-36");
      return describeStructure(one).pools?.[0]?.rows ?? [];
    };
    const [before, after] = [await rows("trial-run"), await rows("trial-run-points")];
    const byRef = (list: typeof before) =>
      Object.fromEntries(list.map((row) => [row.ref, [row.wins, row.points]]));
    assert.deepEqual(byRef(after), byRef(before));
    assert.notDeepEqual(
      after.map((row) => row.ref),
      before.map((row) => row.ref),
    );
    assert.deepEqual(
      after.map((row) => row.rank),
      [1, 2, 3, 4],
    );
  });

  it("BR-RES-019: those whom the privacy setting hides have no name, and leave gaps", async () => {
    const { classes, warnings } = read(await folder("trial-run-privacy"));
    const shown = classOf(classes, "P15-50");
    assert.equal(shown.structure, "knockout");
    assert.deepEqual(
      shown.placements.map((one) => one.position),
      [1, 3, 5],
    );
    const nameless = shown.competitors.filter((one) => one.lastName === null);
    assert.equal(nameless.length, 4);
    for (const one of nameless) {
      assert.deepEqual([one.firstName, one.club, one.entryId], [null, null, null]);
    }
    // A hidden class has its matches, but no name or place.
    const hidden = classOf(classes, "P11-50");
    assert.equal(hidden.structure, "two_pools");
    assert.deepEqual(hidden.placements, []);
    assert.ok(hidden.competitors.every((one) => one.lastName === null));
    assert.ok(warnings.some((one) => one.code === "unknown_competitor" && one.count === 4));
    assert.ok(warnings.every((one) => one.code !== "placements_disagree"));
  });
});

describe("the files of the trial run with Judokisa's own export", () => {
  const LAHTI = { dates: { first: "2026-11-22", last: "2026-11-22" } };
  const all = async (name: string) => read(await folder(name), LAHTI);

  it("BR-RES-036: the short ID comes back whole for everyone, also after JudoShiai's dialog", async () => {
    for (const name of ["", "-corrected", "-early"]) {
      const { classes } = await all(`trial-run-own-export${name}`);
      const ids = classes.flatMap((one) => one.competitors.map(({ entryId }) => entryId));
      assert.equal(new Set(ids).size, 164);
      assert.ok(!ids.includes(null));
    }
  });

  it("BR-RES-014: all 61 classes are finished, and all with matches get their structure", async () => {
    const { classes, warnings } = await all("trial-run-own-export");
    assert.deepEqual(warnings, []);
    assert.equal(classes.length, 61);
    for (const one of classes) {
      assert.equal(one.status, "finished", one.name);
      assert.equal(one.structure === "unknown", one.competitors.length === 1, one.name);
    }
  });

  it("BR-RES-035: a withdrawal ticked at once voids a pool's matches and gives a bracket a bye", async () => {
    const { classes } = await all("trial-run-own-export");
    const pool = classOf(classes, "T18-57");
    const [drawn] = describeStructure(pool).pools ?? [];
    assert.deepEqual(
      drawn?.rows.map((row) => [lastNameOf(pool, row.ref), row.wins, row.points, row.withdrew]),
      [
        ["KANTOLAHTI", 3, 21, false],
        ["MUURAINNIEMI", 2, 110, false],
        ["JOKIVARSI", 1, 100, false],
        ["PIHLAJAMAA", 0, 0, false],
        ["KIVISALMI", 0, 0, true],
      ],
    );
    const bracket = classOf(classes, "P11-38");
    assert.equal(bracket.structure, "knockout");
    assert.equal(matchOf(bracket, 6).status, "scheduled");
    assert.equal(matchOf(bracket, 9).isBye, true);
  });

  it("BR-RES-035: who missed a pool match but went on to the semi-finals didn't withdraw", async () => {
    const { classes } = await all("trial-run-own-export");
    const drawn = classOf(classes, "P15-66");
    const rows = (describeStructure(drawn).pools ?? []).map((pool) =>
      pool.rows.map((row) => [lastNameOf(drawn, row.ref), row.wins, row.withdrew]),
    );
    assert.deepEqual(rows, [
      [
        ["KANTOLAHTI", 2, false],
        ["KOIVURANTA", 2, false],
        ["KAISLARANTA", 2, false],
        ["VAAHTERASALO", 0, false],
      ],
      [
        ["HONKAHARJU", 1, false],
        ["VUORENSOLA", 0, false],
        ["TERVAOJA", 0, true],
      ],
    ]);
  });

  it("BR-RES-038: classes that went on after Print All are unfinished, whatever categories.json says", async () => {
    const files = await folder("trial-run-own-export-early");
    const { categories } = JSON.parse(new TextDecoder().decode(files.get("categories.json"))) as {
      categories: { match_status: number }[];
    };
    assert.ok(categories.every((one) => (one.match_status & 4) === 0));
    const { classes, warnings } = read(files, LAHTI);
    assert.deepEqual(
      classes.filter((one) => one.status !== "finished").map((one) => [one.name, one.status]),
      [
        ["P15-66", "scheduled"],
        ["P11-38", "in_progress"],
        ["T15-48", "scheduled"],
        ["T18-57", "in_progress"],
      ],
    );
    assert.equal(warnings.filter((one) => one.code === "unfinished_class").length, 4);
  });
});

describe("BR-RES-017: refused files", () => {
  it("a missing file", async () => {
    for (const name of ["invalid-no-matches", "trial-run-no-statistics"]) {
      assert.deepEqual(errorsOf(await folder(name)), [["file_missing", "matches.json", null]]);
    }
    assert.deepEqual(
      errorsOf(new Map()),
      FILE_NAMES.map((file) => ["file_missing", file, null]),
    );
  });

  it("too much data, counting also the files that aren't used", () => {
    const files = written(sources());
    files.set("medals.json", new Uint8Array(MAX_BYTES));
    assert.deepEqual(errorsOf(files), [["files_too_large", null, null]]);
  });

  it("something else than JSON in UTF-8", () => {
    const files = written(sources());
    files.set("info.json", new TextEncoder().encode('{"date": KOSKINEN'));
    files.set("matches.json", new Uint8Array([0x22, 0xc4, 0x22]));
    files.set("results.json", new TextEncoder().encode("[1"));
    assert.deepEqual(errorsOf(files), [
      ["invalid_json", "info.json", null],
      ["invalid_json", "results.json", null],
      ["invalid_json", "matches.json", null],
    ]);
  });

  it("another form, told by the item and never by a value or field name", () => {
    const cases: [change: (files: Sources) => void, file: string, item: number | null][] = [
      [(files) => (files.info = {}), "info.json", null],
      [(files) => (files.categories = { categories: [{}] }), "categories.json", 1],
      [
        (files) => files.categories.categories.push({ ix: 2, category: "T15-36" }),
        "categories.json",
        2,
      ],
      [(files) => (files.competitors = { KOSKINEN: 1 } as never), "competitors.json", null],
      [(files) => files.competitors.push(person(10)), "competitors.json", 4],
      [
        (files) => files.competitors.push(person(13, { last: "KOSKINEN".repeat(30) })),
        "competitors.json",
        4,
      ],
      [(files) => files.competitors.push(person(13, { first: 7 })), "competitors.json", 4],
      [(files) => files.results.push({ category: "T15-36", competitors: [] }), "results.json", 2],
      [(files) => (files.matches[1] = fight(1, 10, 12)), "matches.json", 2],
      [(files) => (files.matches[2] = fight(3, 11, 11)), "matches.json", 3],
      ...["KOSKINEN", 1.5, -1, 2 ** 40, null].map((value): (typeof cases)[number] => [
        (files) => (files.matches[2] = fight(3, 11, 12, { score1: value })),
        "matches.json",
        3,
      ]),
    ];
    for (const [change, file, item] of cases) {
      const errors = errorsOf(written(sources(change)));
      assert.deepEqual(errors, [["unexpected_form", file, item]]);
      assert.doesNotMatch(JSON.stringify(errors), /KOSKINEN/);
    }
  });

  it("far more than a competition has, or nested deeper than JudoShiai writes", () => {
    const many = (length: number, one: (number: number) => Row) =>
      Array.from({ length }, (_, n) => one(n));
    const cases: [change: (files: Sources) => void, file: string][] = [
      [
        (files) =>
          (files.categories.categories = many(501, (n) => ({
            ...files.categories.categories[0],
            ix: n,
            category: `C${String(n)}`,
          }))),
        "categories.json",
      ],
      [(files) => (files.competitors = many(10_001, person)), "competitors.json"],
      [(files) => (files.matches = many(10_001, (n) => fight(n, 10, 11))), "matches.json"],
    ];
    for (const [change, file] of cases) {
      assert.deepEqual(errorsOf(written(sources(change))), [["unexpected_form", file, null]]);
    }

    const files = written(sources());
    files.set("results.json", new TextEncoder().encode("[".repeat(1_000_000)));
    assert.deepEqual(errorsOf(files), [["unexpected_form", "results.json", null]]);
    // Brackets in a text aren't levels, also after an escaped quote.
    const named = sources(
      (one) => (one.competitors[0] = person(10, { last: `\\"${"[".repeat(50)}` })),
    );
    assert.deepEqual(errorsOf(written(named)), []);
  });

  it("a match or placement of a class that is in no file", () => {
    const files = sources(({ matches, results }) => {
      matches.push(fight(1, 10, 11, { category: 10_002 }));
      results.push({ category: "T15-40", competitors: [] });
    });
    assert.deepEqual(errorsOf(written(files)), [
      ["unknown_class", "results.json", 2],
      ["unknown_class", "matches.json", 4],
    ]);
  });

  it("another day than the competition's; a date that can't be read is a warning", () => {
    const dated = (date: string) => written(sources((files) => (files.info["date"] = date)));
    const weekend = { dates: { first: "2026-10-17", last: "2026-10-18" } };
    assert.deepEqual(errorsOf(dated("18.10.2026"), weekend), []);
    for (const date of ["2026-10-16", "19.10.2026"]) {
      assert.deepEqual(errorsOf(dated(date), weekend), [["wrong_date", "info.json", null]]);
      assert.deepEqual(errorsOf(dated(date)), []);
    }
    // Told at once with what else is wrong, not only when that has been corrected.
    const withoutMatches = dated("19.10.2026");
    withoutMatches.delete("matches.json");
    assert.deepEqual(errorsOf(withoutMatches, weekend), [
      ["file_missing", "matches.json", null],
      ["wrong_date", "info.json", null],
    ]);
    assert.deepEqual(read(dated("17.-18.10.2026"), weekend).warnings, [
      { code: "date_unreadable", classKey: null, count: 1 },
    ]);
  });
});

describe("BR-RES-017: any values", () => {
  it("are read or refused without an exception, and errors hold none of them", async () => {
    const random = randomFrom(17);
    const parsed = [...(await folder("trial-run"))].map(
      ([name, content]) => [name, new TextDecoder().decode(content)] as const,
    );
    let accepted = 0;
    for (let run = 0; run < 400; run += 1) {
      const files = new Map(
        parsed.map(([name, text]) => {
          // Some numbers become others, and now and then something is not a number at all.
          const changed = text.replace(/(?<=":)\d+/g, (number) => {
            if (random() > 0.01) return number;
            if (random() < 0.002) return '"KOSKINEN"';
            return String(Math.floor(random() * 2 ** Math.floor(random() * 20)));
          });
          return [name, new TextEncoder().encode(changed)] as const;
        }),
      );
      const answer = readJudoshiaiFiles(files);
      if (answer.ok) {
        accepted += 1;
        prepareResults(answer.results).results.classes.forEach(describeStructure);
      } else {
        // BR-RES-029: also no name of a field.
        for (const { item, ...error } of answer.errors) {
          assert.ok(item === null || Number.isInteger(item));
          assert.deepEqual(Object.keys(error), ["code", "file"]);
          assert.ok(error.file === null || FILE_NAMES.includes(error.file));
          assert.match(error.code, /^(unexpected_form|unknown_class)$/);
        }
      }
    }
    assert.ok(accepted > 0 && accepted < 400, String(accepted));
  });
});

describe("BR-RES-018: accepted files with something to warn about", () => {
  it("old matches with new placements", async () => {
    const { classes, warnings } = read(await folder("invalid-stale-matches"));
    assert.deepEqual(warned(classes, warnings), [["placements_disagree", "P15-50"]]);
    assert.equal(classOf(classes, "P15-50").structure, "unknown");
  });

  it("a competitor who is in no file", async () => {
    const { classes, warnings } = read(await folder("invalid-unknown-competitor"));
    assert.ok(warnings.some((one) => one.code === "unknown_competitor" && one.count === 1));
    const one = classOf(classes, "T18-57");
    assert.equal(one.competitors.filter((each) => each.lastName === null).length, 1);
  });
});

describe("BR-RES-020, BR-RES-037: decoding a match", () => {
  const summary = (match: ResultMatch) => [match.winner, match.winReason, match.techniqueType];

  it("contestant 1 wears white and 2 blue", () => {
    const match = decoded({ score2: 2 });
    assert.deepEqual([match.white, match.blue, match.winner], ["c1", "c2", "white"]);
    assert.deepEqual([match.score?.white.ippon, match.score?.blue.shido], [1, 2]);
    assert.equal(decoded({ points1: 0, points2: 10 }).winner, "blue");
  });

  it("scores are unpacked, and the reason comes from them", () => {
    const score1 = (2 << 12) | (3 << 8) | 1;
    const match = decoded({ score1, score2: 1 << 12, points1: 7, legend: 8 });
    assert.deepEqual(match.score?.white, {
      ippon: 0,
      wazaAri: 2,
      yuko: 3,
      shido: 1,
      hansokuMake: false,
    });
    assert.deepEqual(summary(match), ["white", "score", null]);
    assert.equal(winningScore(match), "ippon");
  });

  it("techniques only by the codes that mean the same everywhere", () => {
    const technique = (legend: number) => decoded({ legend }).techniqueType;
    assert.deepEqual([1, 2, 3, 4, 5, 8, 14].map(technique), [
      "throw",
      "hold",
      "choke",
      "armlock",
      null,
      null,
      null,
    ]);
    assert.equal(decoded({ legend: 258, time: 200 }).techniqueType, "hold");
  });

  it("walkovers", () => {
    for (const legend of [9, 12]) {
      const match = decoded({ time: 0, legend });
      assert.deepEqual(summary(match), ["white", "walkover", null]);
      assert.equal(match.durationSeconds, null);
      assert.deepEqual(summary(decoded({ time: 5, legend })), ["white", "score", null]);
    }
    assert.equal(decoded({ time: 0, legend: 9, score1: 256, points1: 5 }).winReason, "score");
  });

  it("hansoku-make by three shidos, by its mark, or by its code with an ippon", () => {
    for (const extra of [{ score2: 3 }, { score2: 8 }, { legend: 10 }]) {
      assert.deepEqual(summary(decoded(extra)), ["white", "hansoku_make", null]);
    }
    assert.equal(decoded({ legend: 10, score1: 1 << 12, points1: 7 }).winReason, "score");
    // The disqualified one has lost, whatever the points say.
    assert.equal(decoded({ score1: 8 }).winner, "blue");
    assert.deepEqual(summary(decoded({ score1: 8, score2: 8 })), [null, "hansoku_make", null]);
  });

  it("a decision, or unknown when nothing tells", () => {
    const equal = { score1: 0, score2: 0 };
    assert.equal(decoded({ ...equal, points1: 1 }).winReason, "decision");
    assert.equal(decoded({ ...equal, points1: 7 }).winReason, "unknown");
    const draw = decoded({ ...equal, points1: 11, points2: 11 });
    assert.deepEqual([draw.status, ...summary(draw)], ["finished", null, null, null]);
  });

  it("golden score is timed alone when the regular time is known", () => {
    const seconds = (extra: Row, mtime?: number) => decoded(extra, mtime).durationSeconds;
    assert.equal(seconds({ time: 215, legend: 257 }), 35);
    assert.equal(seconds({ time: 215, legend: 257 }, 0), null);
    assert.equal(seconds({ time: 180, legend: 257 }), null);
    assert.equal(seconds({ time: 215, legend: 1 }), 215);
    assert.equal(decoded({ time: 215, legend: 257 }).goldenScore, true);
    assert.equal(decoded({ time: 215, legend: 0x301 }).goldenScore, false);
  });

  it("without points a match wasn't fought, whatever else it holds", () => {
    const match = decoded({ points1: 0 });
    assert.deepEqual(
      [match.status, ...summary(match), match.score],
      ["scheduled", null, null, null, null],
    );
  });

  it("nobody is a bye, 0 is not known yet, and nobody twice is no match", () => {
    const byes = [decoded({ comp2: 1 }), decoded({ comp1: 1 })];
    assert.deepEqual(
      byes.map((one) => [one.isBye, one.status, one.white, one.blue, one.winner, one.score]),
      [
        [true, "finished", "c1", null, null, null],
        [true, "finished", null, "c2", null, null],
      ],
    );
    const open = decoded({ comp2: 0 });
    assert.deepEqual([open.isBye, open.status, open.blue], [false, "scheduled", null]);
    const files = sources(({ matches }) => matches.push(fight(4, 1, 1)));
    assert.equal(read(written(files)).classes[0]?.matches.length, 3);
  });
});

describe("BR-RES-019, BR-RES-038: classes and competitors", () => {
  const only = (change: (files: Sources) => void) => {
    const [one] = read(written(sources(change))).classes;
    assert.ok(one);
    return one;
  };
  const status = (match_status: number, isFought = true) =>
    only((files) => {
      Object.assign(files.categories.categories[0] ?? {}, { match_status });
      if (!isFought) files.matches.forEach((match) => (match["points1"] = 0));
    }).status;

  it("the state of a class", () => {
    assert.deepEqual(
      [0, 55, 51, 32].map((one) => status(one)),
      ["scheduled", "in_progress", "finished", "finished"],
    );
    assert.equal(status(55, false), "scheduled");
  });

  it("finished, but the placements and matches are from before that", () => {
    const early = (change: (files: Sources) => void = () => undefined) =>
      only((files) => {
        files.results.forEach((one) => (one.competitors = []));
        Object.assign(files.matches[2] ?? {}, { points1: 0 });
        change(files);
      }).status;
    assert.equal(early(), "in_progress");
    // An unfought match isn't waiting if someone in it withdrew, or is hidden from the files.
    assert.equal(
      early((files) => (files.competitors[2] = person(12, { flags: 2 }))),
      "finished",
    );
    assert.equal(
      early((files) => files.competitors.pop()),
      "finished",
    );
    assert.equal(
      early((files) => Object.assign(files.matches[2] ?? {}, { comp1: 0, comp2: 0 })),
      "in_progress",
    );
  });

  it("a mark of disqualification or withdrawal", () => {
    const marks = [0, 2, 4, 128, 130].map(
      (flags) =>
        only((files) => (files.competitors[0] = person(10, { flags }))).competitors[0]?.withdrawn,
    );
    assert.deepEqual(marks, [false, true, true, false, true]);
  });

  it("names come from the placements when competitors.json lacks someone", () => {
    const one = only((files) => files.competitors.shift());
    assert.equal(one.competitors[0]?.lastName, "L10");
    assert.equal(one.competitors[0].entryId, null);
  });

  it("someone moved to another class is still in the match they fought", () => {
    const one = only((files) => (files.competitors[2] = person(12, { category: "T15-40" })));
    assert.deepEqual(
      one.competitors.map((each) => each.lastName),
      ["L10", "L11", "L12"],
    );
  });

  it("text can't hold what a database refuses", () => {
    const one = only(
      (files) => (files.competitors[0] = person(10, { last: " A\u0000B\ud800 ", club: "\n" })),
    );
    assert.deepEqual([one.competitors[0]?.lastName, one.competitors[0]?.club], ["A B\ufffd", null]);
  });
});
