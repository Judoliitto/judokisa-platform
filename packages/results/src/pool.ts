// The standings of a pool from its own matches (BR-RES-009, BR-RES-010, BR-RES-034, BR-RES-035).
import { contestants, lastMatches, loserOf, winnerOf, type Places } from "./matches.ts";
import type { ResultClass, ResultMatch } from "./neutral.ts";
import { standingsPoints } from "./scoring.ts";

export interface Standing {
  ref: string;
  wins: number;
  points: number | null;
  withdrew: boolean;
}

/**
 * BR-RES-035: who withdrew from the pool, so that none of their matches count. A walkover in
 * someone's last match doesn't void the others. In a pool that isn't finished only the source's
 * mark tells that a match won't be fought. Whoever went on from the pool didn't withdraw from it.
 */
export function withdrawnFrom(
  matches: readonly ResultMatch[],
  { status, competitors }: Pick<ResultClass, "status" | "competitors">,
  places: Places,
  wentOn: ReadonlySet<string> = new Set(),
): ReadonlySet<string> {
  const marked = new Set(competitors.filter((one) => one.withdrawn).map((one) => one.ref));
  const isOver = status === "finished";
  const last = lastMatches(matches);
  const withdrawn = new Set<string>();

  for (const match of matches) {
    if (match.status === "finished") {
      const absent =
        match.winReason === "both_no_show"
          ? contestants(match)
          : match.winReason === "walkover"
            ? [loserOf(match)]
            : [];
      for (const ref of absent) {
        if (ref === null || wentOn.has(ref) || !(isOver || marked.has(ref))) continue;
        if (match.number < (last.get(ref) ?? 0)) withdrawn.add(ref);
      }
    } else {
      for (const ref of contestants(match)) {
        if (marked.has(ref) && !wentOn.has(ref)) withdrawn.add(ref);
      }
    }
  }
  if (!isOver) return withdrawn;

  // A match that was never fought, with nothing to tell which of the two was away: the one with
  // the most of them, then the one without a place, otherwise both.
  for (;;) {
    const missed = new Map<string, number>();
    for (const match of matches) {
      const refs = contestants(match);
      if (match.status === "finished" || refs.some((ref) => withdrawn.has(ref))) continue;
      for (const ref of refs) {
        if (!wentOn.has(ref)) missed.set(ref, (missed.get(ref) ?? 0) + 1);
      }
    }
    if (missed.size === 0) return withdrawn;
    const most = Math.max(...missed.values());
    const likely = [...missed].filter(([, count]) => count === most).map(([ref]) => ref);
    const unplaced = likely.filter((ref) => places.of(ref) === null);
    for (const ref of unplaced.length > 0 ? unplaced : likely) withdrawn.add(ref);
  }
}

export function standings(
  matches: readonly ResultMatch[],
  withdrawn: ReadonlySet<string>,
): Standing[] {
  const refs = [...new Set(matches.flatMap(contestants))];
  const counted = matches.filter(
    (match) => match.status === "finished" && !contestants(match).some((ref) => withdrawn.has(ref)),
  );
  return refs.map((ref) => {
    const points = counted.filter((match) => winnerOf(match) === ref).map(standingsPoints);
    return {
      ref,
      wins: points.length,
      points: points.reduce<number | null>(
        (sum, one) => (sum === null || one === null ? null : sum + one),
        0,
      ),
      withdrew: withdrawn.has(ref),
    };
  });
}

/**
 * BR-RES-010: the calculated order of those who didn't withdraw, as groups of who are equal:
 * wins, points, then the match between two who are still equal.
 */
export function calculatedOrder(rows: readonly Standing[], matches: readonly ResultMatch[]) {
  const counted = rows.filter((row) => !row.withdrew);
  // Points that aren't known for everyone put nobody before another.
  const usesPoints = counted.every((row) => row.points !== null);
  const value = (row: Standing) => (usesPoints ? (row.points ?? 0) : 0);
  const sorted = counted.toSorted((a, b) => b.wins - a.wins || value(b) - value(a));
  const groups: Standing[][] = [];
  for (const row of sorted) {
    const group = groups.at(-1);
    const [first] = group ?? [];
    if (group && first?.wins === row.wins && value(first) === value(row)) group.push(row);
    else groups.push([row]);
  }
  return groups.flatMap((group) => {
    const [first, second, third] = group;
    if (!first || !second || third) return [group];
    const mutual = matches.find((match) =>
      [first.ref, second.ref].every((ref) => contestants(match).includes(ref)),
    );
    const winner = mutual ? winnerOf(mutual) : null;
    if (winner === null) return [group];
    return winner === first.ref ? [[first], [second]] : [[second], [first]];
  });
}
