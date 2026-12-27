// A competitor's record from their matches, placements and entries
// (features/competitor-record.md BR-REC-013 to BR-REC-020). Pure: repository.ts reads the facts.

import {
  matchResult,
  otherReason,
  winningScore,
  type ResultMatch,
  type ResultsSide,
  type TechniqueType,
  type WinningScore,
  type WinReason,
} from "@judokisa/results";

/** The competition and category a match, placement or entry belongs to. */
export interface ResultPlace {
  readonly competitionId: string;
  readonly competitionSlug: string;
  readonly competitionName: string;
  /** The competition's first day, YYYY-MM-DD. */
  readonly date: string;
  readonly competitionStatus: string;
  /** Of the category, or of the received class when it matches no category (BR-RES-022). */
  readonly categoryId: string;
  /** The class's name as received when it matches no category, as is the Finnish name. */
  readonly categoryCode: string;
  readonly categoryNameFi: string;
  readonly categoryNameEn: string | null;
  readonly entryType: string;
  readonly weightClass: string | null;
  /** The key of the class page of the shown results; null for a row that is of none. */
  readonly classKey: string | null;
}

/** One contestant of a match, as received. Everything is null when there is nobody. */
export interface Contestant {
  /** Someone whom the source doesn't name has only this (BR-RES-019); a seeded one has none. */
  readonly ref: string | null;
  readonly personId: string | null;
  readonly entryId: string | null;
  readonly name: string | null;
  readonly club: string | null;
}

export interface MatchFacts
  extends
    ResultPlace,
    Pick<ResultMatch, "winner" | "winReason" | "techniqueType" | "isBye" | "score"> {
  readonly matchId: string;
  readonly status: string;
  readonly round: string | null;
  readonly sequence: number | null;
  readonly contestants: Readonly<Record<ResultsSide, Contestant>>;
  /** The side of the person whose record this is. */
  readonly ownSide: ResultsSide;
}

export interface PlacementFacts extends ResultPlace {
  readonly position: number;
  readonly club: string | null;
}

export interface EntryFacts extends ResultPlace {
  readonly entryStatus: string;
  /** The club at registration. */
  readonly club: string | null;
  /** Whether the competition has any match or placement, of anyone. */
  readonly competitionHasResults: boolean;
}

export interface RecordFacts {
  readonly matches: readonly MatchFacts[];
  readonly placements: readonly PlacementFacts[];
  readonly entries: readonly EntryFacts[];
}

export type MatchResult = "win" | "loss";

export interface RecordCompetition {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface RecordCategory {
  readonly code: string;
  readonly nameFi: string;
  readonly nameEn: string | null;
}

export interface WinsByScore {
  readonly ippon: number;
  readonly wazaAri: number;
  readonly yuko: number;
  readonly other: number;
  readonly notAvailable: number;
}

/** Everything here may be shown to anyone (BR-REC-001). Never add to it what tells of a loss. */
export interface PublicRecord {
  readonly summary: {
    readonly competitions: number;
    readonly firstPlaces: number;
    readonly secondPlaces: number;
    readonly thirdPlaces: number;
    readonly winsByScore: WinsByScore;
  };
  /** Newest first. */
  readonly history: readonly PublicHistoryRow[];
}

/** One category of one competition, or one class of its results. */
export interface PublicHistoryRow {
  readonly date: string;
  readonly competition: RecordCompetition;
  readonly category: RecordCategory;
  readonly weightClass: string | null;
  /** BR-REC-023. */
  readonly classKey: string | null;
  readonly club: string | null;
  readonly placement: number | null;
}

export interface PrivateHistoryRow extends PublicHistoryRow {
  readonly wins: number;
  readonly losses: number;
}

export interface CountedMatch {
  readonly matchId: string;
  readonly date: string;
  readonly competition: RecordCompetition;
  readonly category: RecordCategory;
  readonly weightClass: string | null;
  readonly classKey: string | null;
  readonly round: string | null;
  /** Null when neither won. */
  readonly result: MatchResult | null;
  /** How it was won, by either side. Null when neither won. */
  readonly winningScore: WinningScore | null;
  /** With "other", why; null if unknown. */
  readonly otherReason: WinReason | null;
  readonly techniqueType: TechniqueType | null;
  readonly opponent: {
    readonly name: string | null;
    readonly club: string | null;
    /**
     * Internal only, never in an answer: for linking the name to a public page
     * (BR-REC-021, loadPublicPageIds).
     */
    readonly internalPersonId: string | null;
  };
}

/** What only those with competitor_record.view_full may see, beside the public record. */
export interface PrivateRecord {
  readonly summary: {
    readonly wins: number;
    readonly losses: number;
    /** Null without wins and losses. */
    readonly winPercentage: number | null;
  };
  /** The public history's rows, in its order, with each one's wins and losses. */
  readonly history: readonly PrivateHistoryRow[];
  /** Newest first. */
  readonly matches: readonly CountedMatch[];
}

export interface CompetitorRecord {
  readonly publicRecord: PublicRecord;
  readonly privateRecord: PrivateRecord;
}

const isShown = (at: ResultPlace) =>
  (at.competitionStatus === "published" || at.competitionStatus === "completed") &&
  at.entryType === "individual";

const isPresent = ({ ref, personId, entryId, name }: Contestant) =>
  ref !== null || personId !== null || entryId !== null || name !== null;

/** BR-REC-013. */
export function isCountedMatch(match: MatchFacts): boolean {
  return (
    isShown(match) &&
    match.status === "finished" &&
    !match.isBye &&
    isPresent(match.contestants.blue) &&
    isPresent(match.contestants.white)
  );
}

const ownResult = (match: MatchFacts) => matchResult(match, match.ownSide);

/** BR-REC-017: wins of wins and losses as a whole percentage, halves up. */
export function winPercentage(wins: number, losses: number): number | null {
  return wins + losses === 0 ? null : Math.round((100 * wins) / (wins + losses));
}

const competitionOf = (at: ResultPlace): RecordCompetition => ({
  id: at.competitionId,
  slug: at.competitionSlug,
  name: at.competitionName,
});

const categoryOf = (at: ResultPlace): RecordCategory => ({
  code: at.categoryCode,
  nameFi: at.categoryNameFi,
  nameEn: at.categoryNameEn,
});

const names = new Intl.Collator("fi", { numeric: true });
const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

// Orders the matches of one category that have no sequence number.
const ROUNDS = [
  "final",
  "bronze",
  "semi_final",
  "repechage",
  "quarter_final",
  "round_2",
  "round_1",
];
const roundRank = (round: string | null) => {
  const rank = ROUNDS.indexOf(round ?? "");
  return rank === -1 ? ROUNDS.length : rank;
};

/** Newest competition first; within a category, the last match of the day first. */
function byMatchOrder(a: MatchFacts, b: MatchFacts): number {
  return (
    newestFirst(a, b) ||
    a.competitionId.localeCompare(b.competitionId) ||
    a.categoryId.localeCompare(b.categoryId) ||
    (b.sequence ?? -1) - (a.sequence ?? -1) ||
    roundRank(a.round) - roundRank(b.round) ||
    a.matchId.localeCompare(b.matchId)
  );
}

function countedMatch(match: MatchFacts): CountedMatch {
  const result = ownResult(match);
  // Lost by both, when both were disqualified: there is a reason, but no winner with a score.
  const score = winningScore(match) ?? (result === null ? null : "other");
  const scored = score === "ippon" || score === "waza_ari" || score === "yuko";
  const opponent = match.contestants[match.ownSide === "blue" ? "white" : "blue"];
  return {
    matchId: match.matchId,
    date: match.date,
    competition: competitionOf(match),
    category: categoryOf(match),
    weightClass: match.weightClass,
    classKey: match.classKey,
    round: match.round,
    result,
    winningScore: score,
    otherReason: score === "other" ? otherReason(match) : null,
    techniqueType: scored ? match.techniqueType : null,
    opponent: { name: opponent.name, club: opponent.club, internalPersonId: opponent.personId },
  };
}

const rowKey = (at: ResultPlace) =>
  JSON.stringify([at.competitionId, at.categoryId, at.weightClass, at.classKey]);

/**
 * BR-REC-018 and BR-REC-019: a row for each category the person competed in, and for each class of
 * the results where one category has several (BR-REC-023).
 */
function historyRows(
  matches: readonly MatchFacts[],
  placements: readonly PlacementFacts[],
  entries: readonly EntryFacts[],
): PrivateHistoryRow[] {
  // An entry is in the history only when its competition has no results to say more.
  const unresulted = entries.filter(
    (entry) =>
      isShown(entry) &&
      entry.entryStatus === "registered" &&
      entry.competitionStatus === "completed" &&
      !entry.competitionHasResults,
  );
  const matchesBy = Map.groupBy(matches, rowKey);
  const placementsBy = Map.groupBy(placements, rowKey);
  const places = new Map<string, ResultPlace>(
    [...unresulted, ...matches, ...placements].map((at) => [rowKey(at), at]),
  );
  return [...places]
    .sort(
      ([, a], [, b]) =>
        newestFirst(a, b) ||
        names.compare(a.competitionName, b.competitionName) ||
        names.compare(a.categoryCode, b.categoryCode) ||
        names.compare(a.weightClass ?? "", b.weightClass ?? "") ||
        names.compare(a.classKey ?? "", b.classKey ?? ""),
    )
    .map(([key, at]) => {
      const placed = placementsBy.get(key)?.[0];
      const fought = matchesBy.get(key) ?? [];
      const results = fought.map(ownResult);
      const entry = unresulted.find((candidate) => rowKey(candidate) === key);
      return {
        date: at.date,
        competition: competitionOf(at),
        category: categoryOf(at),
        weightClass: at.weightClass,
        classKey: at.classKey,
        club: placed?.club ?? fought[0]?.contestants[fought[0].ownSide].club ?? entry?.club ?? null,
        placement: placed?.position ?? null,
        wins: results.filter((result) => result === "win").length,
        losses: results.filter((result) => result === "loss").length,
      };
    });
}

export function calculateRecord(facts: RecordFacts): CompetitorRecord {
  const counted = facts.matches.filter(isCountedMatch).sort(byMatchOrder);
  const placements = facts.placements.filter(isShown);
  const matches = counted.map(countedMatch);
  const history = historyRows(counted, placements, facts.entries);

  const won = matches.filter((match) => match.result === "win");
  const wins = won.length;
  const losses = matches.filter((match) => match.result === "loss").length;
  const by = (score: WinningScore) => won.filter((match) => match.winningScore === score).length;
  const placed = (position: number) =>
    placements.filter((placement) => placement.position === position).length;

  return {
    publicRecord: {
      summary: {
        competitions: new Set([...counted, ...placements].map((at) => at.competitionId)).size,
        firstPlaces: placed(1),
        secondPlaces: placed(2),
        thirdPlaces: placed(3),
        winsByScore: {
          ippon: by("ippon"),
          wazaAri: by("waza_ari"),
          yuko: by("yuko"),
          other: by("other"),
          notAvailable: by("not_available"),
        },
      },
      // Built field by field, so that a private field can't come along.
      history: history.map((row) => ({
        date: row.date,
        competition: row.competition,
        category: row.category,
        weightClass: row.weightClass,
        classKey: row.classKey,
        club: row.club,
        placement: row.placement,
      })),
    },
    privateRecord: {
      summary: { wins, losses, winPercentage: winPercentage(wins, losses) },
      history,
      matches,
    },
  };
}
