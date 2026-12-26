import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ResultClass, ResultMatch } from "./neutral.ts";
import { prepareResults } from "./prepare.ts";
import { describeStructure, workOutStructure } from "./structure.ts";
import {
  bye,
  competitor,
  hidden,
  randomFrom,
  resultClass,
  scheduled,
  won,
} from "./test/neutral.ts";

const structureOf = (one: ResultClass) => describeStructure(workOutStructure(one).resultClass);
const rowsOf = (one: ResultClass, pool = 0) =>
  structureOf(one).pools?.[pool]?.rows.map((row) => [
    row.ref,
    row.wins,
    row.points,
    row.rank,
    row.withdrew,
  ]);
const isDisputed = (one: ResultClass) => workOutStructure(one).placementsDisagree;
const marking = (one: ResultClass, ...refs: string[]): ResultClass => ({
  ...one,
  competitors: one.competitors.map((each) =>
    refs.includes(each.ref) ? { ...each, withdrawn: true } : each,
  ),
});
const hiding = (one: ResultClass, ...refs: string[]): ResultClass => ({
  ...one,
  competitors: one.competitors.map((each) => (refs.includes(each.ref) ? hidden(each.ref) : each)),
  placements: one.placements.filter((each) => !refs.includes(each.ref)),
});

const poolOf3 = [won(1, "a", "b"), won(2, "a", "c", "wazaAri"), won(3, "b", "c", "yuko")];
const poolOf4 = [
  won(1, "a", "b"),
  won(2, "c", "d"),
  won(3, "a", "c", "decision"),
  won(4, "b", "d", "yuko"),
  won(5, "a", "d"),
  won(6, "c", "b", "wazaAri"),
];
const twoPools = [
  won(1, "a", "b"),
  won(2, "d", "e"),
  won(3, "a", "c"),
  won(4, "d", "f"),
  won(5, "b", "c"),
  won(6, "e", "f"),
  won(7, "a", "e"),
  won(8, "b", "d"),
  won(9, "a", "b"),
];
const twoPoolPlaces = [["a"], ["b"], ["e", "d"]];
/** Eight, with the quarter-final losers meeting for a bronze match. */
const eight = [
  won(1, "a", "b"),
  won(2, "c", "d"),
  won(3, "e", "f"),
  won(4, "g", "h"),
  won(5, "a", "c"),
  won(6, "e", "g"),
  won(7, "b", "d"),
  won(8, "f", "h"),
  won(9, "b", "g"),
  won(10, "f", "c"),
  won(11, "a", "e"),
];
const eightPlaces = [["a"], ["e"], ["b", "f"], [], ["g", "c"], [], ["d", "h"]];

describe("BR-RES-014: structure from the matches", () => {
  it("best of three", () => {
    const two = [won(1, "a", "b"), won(2, "a", "b")];
    const three = [won(1, "b", "a"), won(2, "a", "b"), won(3, "a", "b", "ippon", "white")];
    for (const matches of [two, three]) {
      const one = resultClass(matches, [["a"], ["b"]]);
      assert.deepEqual(structureOf(one), { kind: "best_of_three" });
      const reversed = resultClass(matches, [["b"], ["a"]]);
      assert.deepEqual(structureOf(reversed), { kind: "unknown" });
      assert.equal(isDisputed(reversed), true);
    }
  });

  it("a single match is a final", () => {
    assert.deepEqual(structureOf(resultClass([won(1, "a", "b")], [["a"], ["b"]])), {
      kind: "knockout",
      rounds: [{ name: "final", matches: [1] }],
    });
  });

  it("a pool, also when it isn't finished", () => {
    const structure = structureOf(resultClass(poolOf4, [["a"], ["c"], ["b"], ["d"]]));
    assert.equal(structure.kind, "pool");
    assert.deepEqual(structure.pools?.[0]?.matches, [1, 2, 3, 4, 5, 6]);
    const unfinished = resultClass(
      [poolOf3[0] as ResultMatch, scheduled(2, "a", "c"), scheduled(3, "b", "c")],
      [],
      {
        status: "in_progress",
      },
    );
    assert.deepEqual(rowsOf(unfinished), [
      ["a", 1, 100, null, false],
      ["b", 0, 0, null, false],
      ["c", 0, 0, null, false],
    ]);
    assert.equal(isDisputed(unfinished), false);
  });

  it("two pools, with and without a bronze match", () => {
    const structure = structureOf(resultClass(twoPools, twoPoolPlaces));
    assert.equal(structure.kind, "two_pools");
    assert.deepEqual(structure.rounds, [
      { name: "semi_final", matches: [7, 8] },
      { name: "final", matches: [9] },
    ]);
    assert.deepEqual(
      structure.pools?.map((pool) => [pool.name, pool.matches]),
      [
        ["A", [1, 3, 5]],
        ["B", [2, 4, 6]],
      ],
    );
    const withBronze = resultClass(
      [...twoPools.slice(0, 8), won(9, "d", "e"), won(10, "a", "b")],
      [["a"], ["b"], ["d"], ["e"]],
    );
    const { kind, bronze, rounds } = structureOf(withBronze);
    assert.deepEqual([kind, bronze, rounds?.at(-1)?.matches], ["two_pools", [9], [10]]);
  });

  it("a knock-out with repechage and bronze matches", () => {
    assert.deepEqual(structureOf(resultClass(eight, eightPlaces)), {
      kind: "knockout",
      rounds: [
        { name: "quarter_final", matches: [1, 2, 3, 4] },
        { name: "semi_final", matches: [5, 6] },
        { name: "final", matches: [11] },
      ],
      repechage: [{ matches: [7, 8] }],
      bronze: [9, 10],
    });
  });

  it("BR-RES-014, BR-RES-035: a knock-out where someone marked didn't come to a match", () => {
    const swapped = (...changes: ResultMatch[]) =>
      eight.map((match) => changes.find((one) => one.number === match.number) ?? match);
    const cases: Record<string, [ResultMatch[], places: string[][], marked: string]> = {
      "in the first round": [
        swapped(scheduled(1, "a", "b"), bye(7, "d"), won(9, "d", "g")),
        [["a"], ["e"], ["d", "f"], [], ["g", "c"], [], ["h"]],
        "b",
      ],
      "in the repechage": [swapped(scheduled(8, "f", "h")), eightPlaces, "h"],
      "for bronze": [swapped(scheduled(10, "f", "c")), eightPlaces, "c"],
      // c beat d and left: a goes on without an opponent, and nobody lost that semi-final.
      "after a win, so that the next match is a bye": [
        swapped(bye(5, "a"), bye(10, "f")),
        eightPlaces,
        "c",
      ],
    };
    const expected = structureOf(resultClass(eight, eightPlaces));
    for (const [name, [matches, places, marked]] of Object.entries(cases)) {
      const received = places.map((shared) => shared.filter((ref) => ref !== marked));
      const one = resultClass(matches, received);
      assert.deepEqual(structureOf(marking(one, marked)), expected, name);
      assert.equal(isDisputed(marking(one, marked)), false, name);
      // Nothing else tells who went on: without the mark, or with both marked, it is unknown.
      assert.equal(structureOf(one).kind, "unknown", name);
    }
    const both = resultClass(swapped(scheduled(1, "a", "b")), eightPlaces);
    assert.equal(structureOf(marking(both, "a", "b")).kind, "unknown");
    // The one marked is not who won the match next to it.
    const other = resultClass(swapped(bye(5, "a")), eightPlaces);
    assert.equal(structureOf(marking(other, "d")).kind, "unknown");
    const final = resultClass(swapped(scheduled(11, "a", "e")), eightPlaces);
    assert.equal(structureOf(marking(final, "e")).kind, "unknown");
  });

  it("the order in which the matches come doesn't matter, only their numbers", () => {
    const one = resultClass(eight, eightPlaces);
    assert.deepEqual(structureOf({ ...one, matches: eight.toReversed() }), structureOf(one));
  });

  it("whatever doesn't fit is unknown, and never a guessed bracket", () => {
    const replaced = (matches: ResultMatch[], ...changes: ResultMatch[]) =>
      matches.map((match) => changes.find((one) => one.number === match.number) ?? match);
    const cases: Record<string, ResultClass> = {
      "no matches": resultClass([], []),
      "only a bye": resultClass([bye(1, "a")], [["a"]]),
      "a pair missing from a pool": resultClass(poolOf4.slice(1), [["a"], ["c"]]),
      "a pair twice": resultClass([...poolOf3, won(4, "a", "b")], [["a"], ["b"], ["c"]]),
      "a round missing": resultClass(eight.slice(1), eightPlaces),
      "no final": resultClass(eight.slice(0, 10), eightPlaces),
      "two finals": resultClass([...eight, won(12, "a", "e")], eightPlaces),
      "a semi-final of matches that aren't next to each other": resultClass(
        replaced(eight, won(5, "a", "e"), won(6, "c", "g"), won(11, "a", "c")),
        [["a"], ["c"]],
      ),
      "a match that nobody won": resultClass(
        replaced(eight, { ...won(7, "b", "d"), winner: null }),
        eightPlaces,
      ),
      "a match that wasn't fought": resultClass(
        replaced(eight, scheduled(8, "f", "h")),
        eightPlaces,
      ),
      "a contestant not known": resultClass(replaced(eight, scheduled(11, "a", null)), eightPlaces),
      "the same number twice": resultClass([...eight.slice(0, 10), won(10, "a", "e")], eightPlaces),
      "two pools whose semi-final is within one": resultClass(
        [...twoPools.slice(0, 6), won(7, "a", "b"), won(8, "d", "e"), won(9, "a", "d")],
        [["a"], ["d"], ["b", "e"]],
      ),
      "a bracket that isn't finished": resultClass(eight, [], { status: "in_progress" }),
    };
    for (const [name, one] of Object.entries(cases)) {
      const { resultClass: worked, placementsDisagree } = workOutStructure(one);
      assert.equal(worked.structure, "unknown", name);
      assert.ok(
        worked.matches.every((match) => match.place === null),
        name,
      );
      assert.deepEqual(describeStructure(worked), { kind: "unknown" }, name);
      assert.equal(placementsDisagree, false, name);
    }
  });

  it("a structure that the source gives is kept", () => {
    const one = resultClass(eight, eightPlaces, { structure: "unknown" });
    assert.equal(workOutStructure(one).resultClass, one);
  });
});

describe("BR-RES-018: placements that disagree with the matches", () => {
  it("in a knock-out and two pools the structure is then unknown", () => {
    for (const one of [
      resultClass(eight, [["e"], ["a"], ["b", "f"], [], ["g", "c"]]),
      // A bronze match that was corrected afterwards.
      resultClass(eight, [["a"], ["e"], ["g", "f"], [], ["b", "c"]]),
      resultClass(eight, []),
      resultClass(twoPools, [["b"], ["a"], ["e", "d"]]),
      resultClass(twoPools, [["a"], ["b"], ["e", "f"]]),
    ]) {
      assert.deepEqual(structureOf(one), { kind: "unknown" });
      assert.equal(isDisputed(one), true);
    }
  });

  it("in a pool only fewer counted wins above more, and the pool stays", () => {
    const agreed = resultClass(poolOf3, [["a"], ["b"], ["c"]]);
    const reversed = resultClass(poolOf3, [["a"], ["c"], ["b"]]);
    assert.deepEqual([isDisputed(agreed), isDisputed(reversed)], [false, true]);
    assert.equal(structureOf(reversed).kind, "pool");
    // Three with a win each: points, time or weight can have decided.
    const equal = [won(1, "a", "b"), won(2, "b", "c", "yuko"), won(3, "c", "a", "yuko")];
    assert.equal(isDisputed(resultClass(equal, [["c"], ["b"], ["a"]])), false);
  });

  it("BR-RES-019: someone whom the source leaves out has no place, which is no disagreement", () => {
    for (const ref of ["a", "e", "b", "g"]) {
      const one = hiding(resultClass(eight, eightPlaces), ref);
      assert.equal(structureOf(one).kind, "knockout", ref);
      assert.equal(isDisputed(one), false, ref);
    }
    assert.equal(structureOf(hiding(resultClass(twoPools, twoPoolPlaces), "e")).kind, "two_pools");
    // But nobody else can have their place.
    const taken = hiding(resultClass(eight, [["c"], ["e"]]), "a");
    assert.equal(structureOf(taken).kind, "unknown");
  });
});

describe("BR-RES-009, BR-RES-010, BR-RES-034: order in a pool", () => {
  it("a single pool has the received order, whatever the points say", () => {
    assert.deepEqual(rowsOf(resultClass(poolOf4, [["a"], ["c"], ["b"], ["d"]])), [
      ["a", 3, 200, 1, false],
      ["c", 2, 110, 2, false],
      ["b", 1, 1, 3, false],
      ["d", 0, 0, 4, false],
    ]);
    const equal = [won(1, "a", "b"), won(2, "b", "c", "yuko"), won(3, "c", "a", "yuko")];
    assert.deepEqual(
      rowsOf(resultClass(equal, [["c"], ["b"], ["a"]]))?.map(([ref, , , rank]) => [ref, rank]),
      [
        ["c", 1],
        ["b", 2],
        ["a", 3],
      ],
    );
  });

  it("BR-RES-019: a missing place is a gap, not filled in", () => {
    const rows = rowsOf(hiding(resultClass(poolOf4, [["a"], ["c"], ["b"], ["d"]]), "c"));
    assert.deepEqual(
      rows?.map(([ref, , , rank]) => [ref, rank]),
      [
        ["a", 1],
        ["b", 3],
        ["d", 4],
        ["c", null],
      ],
    );
  });

  it("two pools are ordered by wins, points and the match between two equal ones", () => {
    const one = resultClass(twoPools, twoPoolPlaces);
    assert.deepEqual(rowsOf(one, 0), [
      ["a", 2, 200, 1, false],
      ["b", 1, 100, 2, false],
      ["c", 0, 0, 3, false],
    ]);
    // a and c have 2 wins and 101 points; c won their match.
    const pool = [
      won(1, "c", "a", "yuko"),
      won(2, "a", "b"),
      won(3, "a", "d", "yuko"),
      won(4, "c", "b"),
      won(5, "d", "c"),
      won(6, "b", "d"),
      won(7, "x", "y"),
      won(8, "c", "y"),
      won(9, "x", "a"),
      won(10, "x", "c"),
    ];
    assert.deepEqual(
      rowsOf(resultClass(pool, [["x"], ["c"], ["a", "y"]]))?.map(([ref, , , rank]) => [ref, rank]),
      [
        ["c", 1],
        ["a", 2],
        // b and d too are equal; b won their match.
        ["b", 3],
        ["d", 4],
      ],
    );
  });

  it("three equal ones share a rank, but those who went on are first", () => {
    const equal = [
      won(1, "a", "b"),
      won(2, "b", "c"),
      won(3, "c", "a"),
      won(4, "x", "y"),
      won(5, "c", "y"),
      won(6, "b", "x"),
      won(7, "b", "c"),
    ];
    const one = resultClass(equal, [["b"], ["c"], ["x", "y"]]);
    assert.deepEqual(
      rowsOf(one)
        ?.map(([ref, , , rank]) => [ref, rank])
        .sort(),
      [
        ["a", 3],
        ["b", 1],
        ["c", 1],
      ],
    );
  });

  it("one win without a known score leaves out the points of its winner", () => {
    const unknown = [won(1, "a", "b", "unknown"), ...poolOf3.slice(1)];
    assert.deepEqual(rowsOf(resultClass(unknown, [["a"], ["b"], ["c"]]))?.[0], [
      "a",
      2,
      null,
      1,
      false,
    ]);
  });
});

describe("BR-RES-035: withdrawing from a pool", () => {
  const places = [["a"], ["c"], ["b"]];

  it("a walkover before the last match voids all of theirs", () => {
    const matches = poolOf4.map((match) =>
      match.number === 4 ? won(4, "b", "d", "walkover") : match,
    );
    assert.deepEqual(rowsOf(resultClass(matches, places)), [
      ["a", 2, 100, 1, false],
      ["c", 1, 10, 2, false],
      ["b", 0, 0, 3, false],
      ["d", 0, 0, null, true],
    ]);
  });

  it("a walkover in the last match counts, also for someone marked", () => {
    const matches = poolOf4.map((match) =>
      match.number === 5 ? won(5, "a", "d", "walkover") : match,
    );
    const one = resultClass(matches, [...places, ["d"]]);
    for (const each of [one, marking(one, "d")]) {
      assert.deepEqual(rowsOf(each)?.[0], ["a", 3, 200, 1, false]);
      assert.deepEqual(rowsOf(each)?.at(-1), ["d", 0, 0, 4, false]);
    }
  });

  it("someone marked who fought everything counts", () => {
    const one = marking(resultClass(poolOf4, places), "d");
    assert.deepEqual(rowsOf(one)?.at(-1), ["d", 0, 0, null, false]);
    assert.deepEqual(rowsOf(one)?.[0], ["a", 3, 200, 1, false]);
  });

  it("a match that wasn't fought is of the one marked, away most often, or without a place", () => {
    const unfought = (...numbers: number[]) =>
      poolOf4.map((match) =>
        numbers.includes(match.number) ? scheduled(match.number, match.blue, match.white) : match,
      );
    const withdrew = (one: ResultClass) =>
      rowsOf(one)
        ?.filter((row) => row[4])
        .map(([ref]) => ref);
    const all = [...places, ["d"]];
    assert.deepEqual(withdrew(marking(resultClass(unfought(5), all), "d")), ["d"]);
    assert.deepEqual(withdrew(resultClass(unfought(4, 5), all)), ["d"]);
    assert.deepEqual(withdrew(resultClass(unfought(5), places)), ["d"]);
    assert.deepEqual(withdrew(resultClass(unfought(5), all)), ["a", "d"]);
    // Before the end only the mark tells.
    const running = resultClass(unfought(4, 5), [], { status: "in_progress" });
    assert.deepEqual(withdrew(running), []);
    assert.deepEqual(withdrew(marking(running, "d")), ["d"]);
  });
});

describe("prepareResults", () => {
  it("BR-RES-018: warns by class, without names", () => {
    const { results, warnings } = prepareResults({
      source: "judoshiai_files",
      classes: [
        resultClass(poolOf3, [["a"], ["b"], ["c"]], { key: "ok" }),
        resultClass(eight, [], { key: "old" }),
        hiding(resultClass(poolOf4, [["a"], ["c"]], { key: "hidden" }), "b", "d"),
        resultClass([], [], { key: "waiting", status: "scheduled" }),
        // Someone without a name or a match changes nothing.
        resultClass([], [], { key: "single", competitors: [competitor("a"), hidden("b")] }),
      ],
    });
    assert.deepEqual(warnings, [
      { code: "placements_disagree", classKey: "old", count: 1 },
      { code: "unknown_competitor", classKey: "hidden", count: 2 },
      { code: "unfinished_class", classKey: "waiting", count: 1 },
    ]);
    assert.deepEqual(
      results.classes.map((one) => one.structure),
      ["pool", "unknown", "pool", "unknown", "unknown"],
    );
  });
});

// --- Made-up competitions of every size ---

type Repechage = "none" | "quarter" | "double";

/** Plays a knock-out by its rules, with byes, and remembers how it was drawn. */
function playKnockout(size: number, repechage: Repechage, random: () => number) {
  const matches: ResultMatch[] = [];
  const last: { winner: string | null; loser: string | null }[] = [];
  const side = () => (random() < 0.5 ? "blue" : "white");
  /** null when there is nobody on either side. */
  const play = (a: string | null, b: string | null) => {
    const number = matches.length + last.filter((one) => one.winner === null).length + 1;
    const [winner, loser] = random() < 0.5 ? [a, b] : [b, a];
    if (winner !== null && loser !== null) {
      matches.push(won(number, winner, loser, "ippon", side()));
      last.push({ winner, loser });
      return { number, winner, loser };
    }
    const alone = a ?? b;
    if (alone !== null) matches.push(bye(number, alone, side()));
    last.push({ winner: alone, loser: null });
    return { number, winner: alone, loser: null };
  };
  type Played = ReturnType<typeof play>;

  const refs = Array.from({ length: size }, (_, index) => `p${String(index)}`);
  const first = 2 ** Math.max(0, Math.ceil(Math.log2(size)) - 1);
  const byes = new Set(
    Array.from({ length: first }, (_, index) => ({ index, by: random() }))
      .sort((a, b) => a.by - b.by)
      .slice(0, 2 * first - size)
      .map((one) => one.index),
  );
  let next = 0;
  const draw = () => refs[next++] ?? null;
  const rounds: Played[][] = [
    Array.from({ length: first }, (_, index) => play(draw(), byes.has(index) ? null : draw())),
  ];
  const winners = (round: Played[]) => round.map((one) => one.winner);
  const losers = (round: Played[]) => round.map((one) => one.loser);
  const pairs = (list: (string | null)[]) =>
    Array.from({ length: list.length / 2 }, (_, index): [string | null, string | null] => [
      list[2 * index] ?? null,
      list[2 * index + 1] ?? null,
    ]);
  while ((rounds.at(-1)?.length ?? 0) > 2) {
    rounds.push(pairs(winners(rounds.at(-1) ?? [])).map(([a, b]) => play(a, b)));
  }

  const rest: Played[] = [];
  const bronze: Played[] = [];
  const semis = rounds.at(-1) ?? [];
  if (first > 2 && repechage !== "none") {
    const quarter = rounds.length - 2;
    const finalists = [0, 1].map((half) => {
      const from = repechage === "quarter" ? quarter : 0;
      const ofHalf = (round: number) => {
        const all = losers(rounds[round] ?? []);
        return all.slice((half * all.length) / 2, ((half + 1) * all.length) / 2);
      };
      let left = ofHalf(from);
      for (let round = from; ; round += 1) {
        const played = pairs(left).map(([a, b]) => play(a, b));
        rest.push(...played);
        left = winners(played);
        if (round === quarter) return left[0] ?? null;
        const joined = ofHalf(round + 1);
        const met = left.map((one, index) => play(one, joined[index] ?? null));
        rest.push(...met);
        left = winners(met);
      }
    });
    bronze.push(
      play(finalists[0] ?? null, semis[1]?.loser ?? null),
      play(finalists[1] ?? null, semis[0]?.loser ?? null),
    );
  }
  if (first > 1) rounds.push([play(semis[0]?.winner ?? null, semis[1]?.winner ?? null)]);
  const final = rounds.at(-1)?.[0];

  const present = (list: (string | null | undefined)[]) => list.filter((one) => one != null);
  const thirds = bronze.length > 0 ? winners(bronze) : first > 1 ? losers(semis) : [];
  const numbers = (list: Played[]) =>
    list.filter((one) => one.winner !== null).map((one) => one.number);
  return {
    results: resultClass(matches, [
      present([final?.winner]),
      present([final?.loser]),
      present(thirds),
      [],
      present(losers(bronze)),
    ]),
    rounds: rounds.map(numbers),
    repechage: numbers(rest),
    bronze: numbers(bronze),
  };
}

describe("made-up competitions", () => {
  it("BR-RES-014: every knock-out of 2 to 32 is drawn as it was played", () => {
    const random = randomFrom(651);
    for (let size = 2; size <= 32; size += 1) {
      for (const repechage of ["none", "quarter", "double"] as const) {
        for (let run = 0; run < 15; run += 1) {
          const played = playKnockout(size, repechage, random);
          const label = `${String(size)} ${repechage} ${String(run)}`;
          const { resultClass: worked, placementsDisagree } = workOutStructure(played.results);
          const structure = describeStructure(worked);
          assert.equal(structure.kind, "knockout", label);
          assert.equal(placementsDisagree, false, label);
          assert.deepEqual(
            structure.rounds?.map((round) => round.matches),
            played.rounds,
            label,
          );
          assert.deepEqual(
            (structure.repechage ?? []).flatMap((round) => round.matches).sort((a, b) => a - b),
            played.repechage,
            label,
          );
          assert.deepEqual(structure.bronze ?? [], played.bronze, label);

          // An old file with the finalists the other way round.
          const old = played.results.placements.map((one) =>
            one.position <= 2 ? { ...one, position: 3 - one.position } : one,
          );
          const stale = workOutStructure({ ...played.results, placements: old });
          assert.deepEqual(
            [stale.resultClass.structure, stale.placementsDisagree],
            ["unknown", true],
          );

          // Any main match missing or not fought leaves no bracket to draw.
          const main = played.rounds.flat();
          const lost = main[Math.floor(random() * main.length)];
          for (const matches of [
            played.results.matches.filter((match) => match.number !== lost),
            played.results.matches.map((match) =>
              match.number === lost ? scheduled(lost, match.blue, match.white) : match,
            ),
          ]) {
            const { structure: kind } = workOutStructure({
              ...played.results,
              matches,
            }).resultClass;
            assert.equal(kind, "unknown", `${label} without ${String(lost)}`);
          }
        }
      }
    }
  });

  it("BR-RES-014: more than 32 is unknown", () => {
    const { results } = playKnockout(33, "none", randomFrom(33));
    assert.equal(workOutStructure(results).resultClass.structure, "unknown");
  });

  it("BR-RES-014: pools of 3 to 7 and two pools of 2 to 7 are found in any match order", () => {
    const random = randomFrom(35);
    const ways = ["ippon", "wazaAri", "yuko", "decision"] as const;
    /** The matches of a pool in a random order, and its competitors by wins. */
    const play = (refs: string[]) => {
      const matches = refs
        .flatMap((a, index) => refs.slice(index + 1).map((b) => (random() < 0.5 ? [a, b] : [b, a])))
        .map((pair) => ({ pair, by: random() }))
        .sort((a, b) => a.by - b.by)
        .map(({ pair: [a = "", b = ""] }) => ({
          winner: a,
          loser: b,
          way: ways[Math.floor(random() * ways.length)] ?? "ippon",
        }));
      const wins = (ref: string) => matches.filter((match) => match.winner === ref).length;
      return { matches, order: refs.toSorted((a, b) => wins(b) - wins(a)) };
    };
    const refs = (name: string, size: number) =>
      Array.from({ length: size }, (_, index) => `${name}${String(index)}`);

    for (let run = 0; run < 300; run += 1) {
      const size = 3 + (run % 5);
      const pool = play(refs("a", size));
      const single = resultClass(
        pool.matches.map((match, index) => won(index + 1, match.winner, match.loser, match.way)),
        pool.order.map((ref) => [ref]),
      );
      const structure = structureOf(single);
      assert.equal(structure.kind, "pool");
      assert.equal(isDisputed(single), false);
      assert.deepEqual(
        structure.pools?.[0]?.rows.map((row) => row.ref),
        pool.order,
      );

      const other = play(refs("b", 2 + Math.floor(random() * 6)));
      const mixed = [...pool.matches, ...other.matches]
        .map((match) => ({ ...match, by: random() }))
        .sort((a, b) => a.by - b.by);
      const [a1 = "", a2 = ""] = pool.order;
      const [b1 = "", b2 = ""] = other.order;
      const count = mixed.length;
      const two = resultClass(
        [
          ...mixed.map((match, index) => won(index + 1, match.winner, match.loser, match.way)),
          won(count + 1, a1, b2),
          won(count + 2, b1, a2),
          won(count + 3, b1, a1),
        ],
        [[b1], [a1], [b2, a2]],
      );
      const found = structureOf(two);
      assert.equal(found.kind, "two_pools");
      assert.deepEqual(
        found.rounds?.map((round) => round.matches),
        [[count + 1, count + 2], [count + 3]],
      );
      for (const described of found.pools ?? []) {
        const isA = described.rows.some((row) => row.ref === a1);
        assert.equal(described.rows.length, isA ? size : other.order.length);
        const advanced = described.rows.slice(0, 2).map((row) => row.ref);
        assert.deepEqual(advanced.sort(), (isA ? [a1, a2] : [b1, b2]).sort());
        const ranks = described.rows.map((row) => row.rank ?? 0);
        assert.deepEqual(
          ranks,
          ranks.toSorted((a, b) => a - b),
        );
      }
    }
  });
});
