// BR-RES-014: the structure of a class from its own matches, by the steps of
// results-interface.md §6.1. Written from the general rules of pools and knock-outs. Whatever
// doesn't fit exactly is "unknown": a bracket is never guessed (BR-RES-011).
import {
  contestants,
  inNumberOrder,
  isDecided,
  lastMatches,
  loserOf,
  Places,
  winnerOf,
} from "./matches.ts";
import type {
  ClassPool,
  ClassStructure,
  MatchPlace,
  PoolRow,
  ResultClass,
  ResultMatch,
  RoundName,
  StructureKind,
} from "./neutral.ts";
import { calculatedOrder, standings, withdrawnFrom, type Standing } from "./pool.ts";

const MAX_FIRST_ROUND = 16;
const MAX_POOL = 7;
/** The names of the rounds from the final back. */
const ROUNDS: readonly RoundName[] = ["final", "semi_final", "quarter_final", "round_2", "round_1"];

type MatchPlaces = ReadonlyMap<number, MatchPlace>;

interface Found {
  kind: StructureKind;
  places: MatchPlaces;
  /** False when the matches form the structure but the placements are of other results. */
  isConfirmed: boolean;
}

export interface WorkedOutStructure {
  /** The class with its structure and the place of each match. */
  resultClass: ResultClass;
  /** BR-RES-018. */
  placementsDisagree: boolean;
}

const roundName = (round: number, rounds: number): RoundName =>
  // From two rounds before the quarter-finals; one before them is the first round.
  (rounds === 4 && round === 0 ? "round_1" : ROUNDS[rounds - 1 - round]) ?? "round_1";

const pairKey = (match: ResultMatch) => contestants(match).sort().join(" ");

/** Every pair of the contestants has exactly one match, fought or not. */
function isRoundRobin(matches: readonly ResultMatch[], fewest: number): boolean {
  const refs = new Set(matches.flatMap(contestants));
  return (
    refs.size >= fewest &&
    refs.size <= MAX_POOL &&
    matches.length === (refs.size * (refs.size - 1)) / 2 &&
    matches.every((match) => contestants(match).length === 2) &&
    new Set(matches.map(pairKey)).size === matches.length
  );
}

const inPool = (pool: string, matches: readonly ResultMatch[]): [number, MatchPlace][] =>
  matches.map((match) => [match.number, { phase: "pool", pool, round: null, slot: null }]);

function bestOfThree(matches: readonly ResultMatch[], places: Places): Found | null {
  if (matches.length < 2 || matches.length > 3) return null;
  const [first] = matches;
  if (!first || matches.some((match) => contestants(match).length !== 2)) return null;
  if (new Set(matches.map(pairKey)).size !== 1) return null;
  const [a = "", b = ""] = contestants(first);
  const wins = (ref: string) => matches.filter((match) => winnerOf(match) === ref).length;
  const [winner, loser] = wins(a) >= wins(b) ? [a, b] : [b, a];
  const isConfirmed =
    wins(a) === wins(b) || (places.of(loser) ?? Infinity) >= (places.of(winner) ?? Infinity);
  return {
    kind: "best_of_three",
    places: new Map(),
    isConfirmed: isConfirmed || places.isExcused(winner),
  };
}

function singlePool(matches: readonly ResultMatch[]): Found | null {
  if (!isRoundRobin(matches, 3)) return null;
  // Another order than the matches give is only warned about: the received one is shown.
  return { kind: "pool", places: new Map(inPool("A", matches)), isConfirmed: true };
}

/** The matches as groups of those who met each other, in the order of their first match. */
function groupsOf(matches: readonly ResultMatch[]): ResultMatch[][] {
  let groups: { refs: Set<string>; matches: ResultMatch[] }[] = [];
  for (const match of matches) {
    const refs = contestants(match);
    const own = groups.filter((group) => refs.some((ref) => group.refs.has(ref)));
    const [first] = own;
    if (!first) {
      groups.push({ refs: new Set(refs), matches: [match] });
      continue;
    }
    for (const group of own.slice(1)) {
      for (const ref of group.refs) first.refs.add(ref);
      first.matches.push(...group.matches);
    }
    for (const ref of refs) first.refs.add(ref);
    first.matches.push(match);
    groups = groups.filter((group) => group === first || !own.includes(group));
  }
  return groups.map((group) => inNumberOrder(group.matches));
}

const areBetween = (match: ResultMatch, refs: readonly (string | null)[]) =>
  match.blue !== match.white && contestants(match).every((ref) => refs.includes(ref));

function twoPools(matches: readonly ResultMatch[], places: Places): Found | null {
  // Two pools of seven, two semi-finals, a bronze match and a final.
  if (matches.length > MAX_POOL * (MAX_POOL - 1) + 4) return null;
  // The last stage is two semi-finals and a final, perhaps with a bronze match.
  for (const count of [3, 4]) {
    const pools = groupsOf(matches.slice(0, -count));
    const last = matches.slice(-count);
    const [semi1, semi2, ...ends] = last;
    const [poolA, poolB] = pools;
    if (pools.length !== 2 || !poolA || !poolB || !semi1 || !semi2) continue;
    if (!pools.every((pool) => isRoundRobin(pool, 2)) || !last.every(isDecided)) continue;

    const semis = [semi1, semi2];
    const inA = new Set(poolA.flatMap(contestants));
    const inB = new Set(poolB.flatMap(contestants));
    const isAcross = (match: ResultMatch) => {
      const refs = contestants(match);
      return refs.some((ref) => inA.has(ref)) && refs.some((ref) => inB.has(ref));
    };
    if (!semis.every(isAcross) || new Set(semis.flatMap(contestants)).size !== 4) continue;

    const final = ends.find((match) => areBetween(match, semis.map(winnerOf)));
    const bronze = ends.find((match) => areBetween(match, semis.map(loserOf)));
    if (!final || (ends.length === 2 && !bronze)) continue;

    const thirds = bronze ? [winnerOf(bronze)] : semis.map(loserOf);
    const main = (round: RoundName, slot: number): MatchPlace => ({
      phase: "main",
      pool: null,
      round,
      slot,
    });
    return {
      kind: "two_pools",
      places: new Map([
        ...inPool("A", poolA),
        ...inPool("B", poolB),
        [semi1.number, main("semi_final", 1)],
        [semi2.number, main("semi_final", 2)],
        [final.number, main("final", 1)],
        ...(bronze ? [[bronze.number, bronzePlace(1)] as const] : []),
      ]),
      isConfirmed:
        places.allows(winnerOf(final), 1) &&
        places.allows(loserOf(final), 2) &&
        thirds.every((ref) => places.allows(ref, 3, thirds.length)) &&
        !(bronze && places.isReversed(bronze)),
    };
  }
  return null;
}

const bronzePlace = (slot: number): MatchPlace => ({
  phase: "bronze",
  pool: null,
  round: "bronze",
  slot,
});

/** Those whom the source marks as withdrawn or disqualified. */
const markedIn = ({ competitors }: Pick<ResultClass, "competitors">): ReadonlySet<string> =>
  new Set(competitors.filter((one) => one.withdrawn).map((one) => one.ref));

/**
 * Who goes on from a match of a bracket: also from one that was not fought because the source
 * marks the other as withdrawn (BR-RES-035).
 */
function advancing(match: ResultMatch, marked: ReadonlySet<string>): string | null {
  const refs = contestants(match);
  if (match.isBye) return refs.length === 1 ? (refs[0] ?? null) : null;
  if (match.status === "finished") return isDecided(match) ? winnerOf(match) : null;
  const present = refs.filter((ref) => !marked.has(ref));
  return refs.length === 2 && present.length === 1 ? (present[0] ?? null) : null;
}

/**
 * The main bracket is where everyone is unbeaten. Its rounds, each from the top down, and the
 * other matches; null when the matches form no whole bracket.
 */
function mainBracket(matches: readonly ResultMatch[], marked: ReadonlySet<string>) {
  const rounds: Map<number, ResultMatch>[] = [];
  const others: ResultMatch[] = [];
  const beaten = new Set<string>();
  /** The slot, from 0, of the match that each unbeaten one won last, and their wins. */
  const won = new Map<string, { slot: number; wins: number }>();

  for (const match of matches) {
    const refs = contestants(match);
    const winner = advancing(match, marked);
    if (winner === null) return null;
    if (refs.every((ref) => beaten.has(ref))) {
      others.push(match);
      continue;
    }
    if (refs.some((ref) => beaten.has(ref))) return null;

    const before = refs.map((ref) => won.get(ref));
    const round = before[0]?.wins ?? 0;
    if (before.some((one) => (one?.wins ?? 0) !== round)) return null;
    let slot = rounds[0]?.size ?? 0;
    if (round > 0) {
      // Fed by two matches next to each other: 0 and 1, 2 and 3 and so on.
      const one = before[0]?.slot ?? 0;
      let two = before[1]?.slot;
      if (match.isBye) {
        // The one who won the match next to it withdrew after that.
        two = one % 2 === 0 ? one + 1 : one - 1;
        const absent = [...won].find(([, last]) => last.slot === two && last.wins === round)?.[0];
        if (absent === undefined || !marked.has(absent) || beaten.has(absent)) return null;
        beaten.add(absent);
      }
      if (two === undefined || one === two) return null;
      slot = Math.floor(one / 2);
      if (slot !== Math.floor(two / 2)) return null;
    }
    const own = (rounds[round] ??= new Map<number, ResultMatch>());
    if (own.has(slot)) return null;
    own.set(slot, match);
    won.set(winner, { slot, wins: round + 1 });
    for (const ref of refs) if (ref !== winner) beaten.add(ref);
  }

  const size = rounds[0]?.size ?? 0;
  if (size === 0 || size > MAX_FIRST_ROUND || !Number.isInteger(Math.log2(size))) return null;
  if (rounds.length !== Math.log2(size) + 1) return null;
  if (rounds.some((round, index) => round.size !== size / 2 ** index)) return null;
  return {
    rounds: rounds.map((round) => [...round].sort(([a], [b]) => a - b).map(([, match]) => match)),
    others,
  };
}

function knockout(
  matches: readonly ResultMatch[],
  places: Places,
  marked: ReadonlySet<string>,
): Found | null {
  const bracket = mainBracket(matches, marked);
  const final = bracket?.rounds.at(-1)?.[0];
  if (!bracket || !final || !isDecided(final)) return null;
  const last = lastMatches(matches);
  const [champion, second] = [winnerOf(final), loserOf(final)];
  if ([champion, second].some((ref) => ref === null || last.get(ref) !== final.number)) return null;

  const { rounds, others } = bracket;
  const isLast = (match: ResultMatch) =>
    contestants(match).every((ref) => last.get(ref) === match.number);
  const isBronze = (match: ResultMatch) => {
    const winner = advancing(match, marked);
    return winner !== null && isLast(match) && places.of(winner) === 3;
  };
  const bronzes = others.filter(isBronze);
  const eliminated = matches.filter((match) => {
    const loser = loserOf(match);
    return loser !== null && last.get(loser) === match.number;
  });
  return {
    kind: "knockout",
    places: new Map<number, MatchPlace>([
      ...rounds.flatMap((round, index) =>
        round.map((match, slot): [number, MatchPlace] => [
          match.number,
          { phase: "main", pool: null, round: roundName(index, rounds.length), slot: slot + 1 },
        ]),
      ),
      ...others.map((match): [number, MatchPlace] => [
        match.number,
        bronzes.includes(match)
          ? bronzePlace(bronzes.indexOf(match) + 1)
          : { phase: "repechage", pool: null, round: "repechage", slot: null },
      ]),
    ]),
    // Whoever is out of the competition can't be placed before the one they lost to.
    isConfirmed:
      places.allows(champion, 1) &&
      places.allows(second, 2) &&
      !eliminated.some((match) => places.isReversed(match)),
  };
}

/** BR-RES-018: someone with fewer counted wins is placed before someone with more. */
function isPoolReversed(resultClass: ResultClass, matches: readonly ResultMatch[]): boolean {
  const places = new Places(resultClass);
  const placed = standings(matches, withdrawnFrom(matches, resultClass, places))
    .filter((row) => !row.withdrew && places.of(row.ref) !== null)
    .map((row) => ({ wins: row.wins, place: places.of(row.ref) ?? 0 }));
  return placed.some((a) => placed.some((b) => a.place < b.place && a.wins < b.wins));
}

/** Gives a class without a structure the one that its matches show, or "unknown". */
export function workOutStructure(resultClass: ResultClass): WorkedOutStructure {
  if (resultClass.structure !== null) return { resultClass, placementsDisagree: false };
  const matches = inNumberOrder(resultClass.matches);
  const places = new Places(resultClass);
  const isOver = resultClass.status === "finished";
  const isUnique = new Set(matches.map((match) => match.number)).size === matches.length;

  // An unfinished bracket needs matches that aren't known yet (ADR-0006).
  const found = isUnique
    ? (bestOfThree(matches, places) ??
      singlePool(matches) ??
      (isOver
        ? (twoPools(matches, places) ?? knockout(matches, places, markedIn(resultClass)))
        : null))
    : null;
  // Without placements yet, there is nothing to disagree with.
  const isConfirmed = found !== null && (found.isConfirmed || !isOver);
  return {
    resultClass: {
      ...resultClass,
      structure: isConfirmed ? found.kind : "unknown",
      matches: matches.map((match) => ({
        ...match,
        place: (isConfirmed ? found.places.get(match.number) : null) ?? null,
      })),
    },
    placementsDisagree:
      found !== null &&
      isOver &&
      (!found.isConfirmed || (found.kind === "pool" && isPoolReversed(resultClass, matches))),
  };
}

const numbers = (matches: readonly ResultMatch[]) => matches.map((match) => match.number);

/** The repechage by rounds: each match by the repechage wins, byes included, behind it. */
function repechageRounds(matches: readonly ResultMatch[], marked: ReadonlySet<string>): number[][] {
  const wins = new Map<string, number>();
  const rounds: number[][] = [];
  for (const match of matches) {
    const refs = contestants(match);
    const round = Math.max(0, ...refs.map((ref) => wins.get(ref) ?? 0));
    (rounds[round] ??= []).push(match.number);
    const winner = advancing(match, marked);
    if (winner !== null) wins.set(winner, round + 1);
  }
  return rounds;
}

const toRow = (row: Standing, rank: number | null): PoolRow => ({
  ref: row.ref,
  wins: row.wins,
  points: row.points,
  rank,
  withdrew: row.withdrew,
});

/** BR-RES-009: the received places; those without one after them, without a rank. */
function receivedRows(groups: readonly Standing[][], out: readonly Standing[], places: Places) {
  const rows = [...groups.flat(), ...out];
  const place = (row: Standing) => places.of(row.ref) ?? Infinity;
  return rows
    .toSorted((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)))
    .map((row) => toRow(row, places.of(row.ref)));
}

/** BR-RES-010: the calculated order, but those who went on to the semi-finals first. */
function calculatedRows(
  groups: readonly Standing[][],
  out: readonly Standing[],
  advanced: ReadonlySet<string>,
): PoolRow[] {
  const split = [
    ...groups.map((group) => group.filter((row) => advanced.has(row.ref))),
    ...groups.map((group) => group.filter((row) => !advanced.has(row.ref))),
  ].filter((group) => group.length > 0);
  let ahead = 0;
  const rows = split.flatMap((group) => {
    const rank = ahead + 1;
    ahead += group.length;
    return group.map((row) => toRow(row, rank));
  });
  return [...rows, ...out.map((row) => toRow(row, null))];
}

/**
 * The structure as results-interface.md §3.2 gives it, from the class's structure and the places
 * of its matches: the same from an adapter's results and from stored ones.
 */
export function describeStructure(resultClass: ResultClass): ClassStructure {
  const kind = resultClass.structure ?? "unknown";
  if (kind === "unknown" || kind === "best_of_three") return { kind };
  const matches = inNumberOrder(resultClass.matches);
  const inPhase = (phase: MatchPlace["phase"]) =>
    matches.filter((match) => match.place?.phase === phase);
  const bySlot = (list: readonly ResultMatch[]) =>
    list.toSorted((a, b) => (a.place?.slot ?? 0) - (b.place?.slot ?? 0));

  const main = inPhase("main");
  const rounds = ROUNDS.toReversed().flatMap((name) => {
    const own = bySlot(main.filter((match) => match.place?.round === name));
    return own.length > 0 ? [{ name, matches: numbers(own) }] : [];
  });
  const repechage = repechageRounds(inPhase("repechage"), markedIn(resultClass)).map((own) => ({
    matches: own,
  }));
  const bronze = numbers(bySlot(inPhase("bronze")));

  const places = new Places(resultClass);
  const advanced = new Set(main.flatMap(contestants));
  const pools = Map.groupBy(inPhase("pool"), (match) => match.place?.pool ?? "A");
  const described = [...pools].map(([name, own]): ClassPool => {
    const rows = standings(own, withdrawnFrom(own, resultClass, places, advanced));
    const groups = calculatedOrder(rows, own);
    const out = rows.filter((row) => row.withdrew);
    return {
      name,
      matches: numbers(own),
      rows:
        kind === "pool" ? receivedRows(groups, out, places) : calculatedRows(groups, out, advanced),
    };
  });
  return {
    kind,
    ...(rounds.length > 0 && { rounds }),
    ...(repechage.length > 0 && { repechage }),
    ...(bronze.length > 0 && { bronze }),
    ...(described.length > 0 && { pools: described }),
  };
}
