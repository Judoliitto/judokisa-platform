import type { ResultClass, ResultMatch, ResultPlacement } from "./neutral.ts";

export const inNumberOrder = (matches: readonly ResultMatch[]): ResultMatch[] =>
  matches.toSorted((a, b) => a.number - b.number);

export const contestants = (match: ResultMatch): string[] =>
  [match.blue, match.white].filter((ref) => ref !== null);

export const winnerOf = (match: ResultMatch): string | null =>
  match.winner === null ? null : match[match.winner];

export function loserOf(match: ResultMatch): string | null {
  if (match.winner === null) return null;
  return match.winner === "blue" ? match.white : match.blue;
}

/** Both contestants are known and one of them won. */
export const isDecided = (match: ResultMatch): boolean =>
  match.status === "finished" && winnerOf(match) !== null && loserOf(match) !== null;

/** The number of each competitor's last match. */
export function lastMatches(matches: readonly ResultMatch[]): Map<string, number> {
  const last = new Map<string, number>();
  for (const match of matches) {
    for (const ref of contestants(match)) {
      last.set(ref, Math.max(last.get(ref) ?? 0, match.number));
    }
  }
  return last;
}

/** What the placements of a class say of each competitor. */
export class Places {
  readonly #positions: ReadonlyMap<string, number>;
  readonly #excused: ReadonlySet<string>;

  constructor({ placements, competitors }: Pick<ResultClass, "placements" | "competitors">) {
    this.#positions = new Map(
      placements.map(({ ref, position }: ResultPlacement) => [ref, position]),
    );
    this.#excused = new Set(
      competitors
        .filter((one) => one.withdrawn || (one.firstName === null && one.lastName === null))
        .map((one) => one.ref),
    );
  }

  of(ref: string): number | null {
    return this.#positions.get(ref) ?? null;
  }

  /**
   * They have no place, and that says nothing of their matches: they withdrew or were
   * disqualified, or the source leaves them out (BR-RES-019).
   */
  isExcused(ref: string): boolean {
    return !this.#positions.has(ref) && this.#excused.has(ref);
  }

  /**
   * They are at the position, or could be: they are excused, and fewer than `count` others, who
   * share it, are there.
   */
  allows(ref: string | null, position: number, count = 1): boolean {
    if (ref === null) return false;
    if (this.of(ref) === position) return true;
    const taken = [...this.#positions.values()].filter((one) => one === position).length;
    return this.isExcused(ref) && taken < count;
  }

  /** The loser is placed better than the winner. */
  isReversed(match: ResultMatch): boolean {
    const [winner, loser] = [winnerOf(match), loserOf(match)];
    if (winner === null || loser === null || this.isExcused(winner)) return false;
    return (this.of(loser) ?? Infinity) < (this.of(winner) ?? Infinity);
  }
}
