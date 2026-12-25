// A competitor's record from their matches, placements and entries
// (features/competitor-record.md BR-REC-013 to BR-REC-020). Pure: repository.ts reads the facts.

/** The competition and category a match, placement or entry belongs to. */
export interface ResultPlace {
  readonly competitionId: string;
  readonly competitionSlug: string;
  readonly competitionName: string;
  /** The competition's first day, YYYY-MM-DD. */
  readonly date: string;
  readonly competitionStatus: string;
  readonly categoryId: string;
  readonly categoryCode: string;
  readonly categoryNameFi: string;
  readonly categoryNameEn: string | null;
  readonly entryType: string;
  readonly weightClass: string | null;
}

/** One contestant of a match, as received. The scores are null without score data. */
export interface Contestant {
  readonly personId: string | null;
  readonly entryId: string | null;
  readonly name: string | null;
  readonly club: string | null;
  readonly points: number | null;
  readonly ippon: number | null;
  readonly wazaAri: number | null;
  readonly yuko: number | null;
  readonly hansokuMake: boolean | null;
}

export interface MatchFacts extends ResultPlace {
  readonly matchId: string;
  readonly status: string;
  readonly isBye: boolean;
  readonly round: string | null;
  readonly sequence: number | null;
  /** JudoShiai's win code. It only adds detail: it decides neither winner nor score. */
  readonly winCode: string | null;
  /** The person whose record this is. */
  readonly own: Contestant;
  readonly opponent: Contestant;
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
export type WinningScore = "ippon" | "waza_ari" | "yuko" | "other" | "not_available";
export type TechniqueType = "throw" | "hold" | "choke" | "armlock";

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

/** One category of one competition. */
export interface PublicHistoryRow {
  readonly date: string;
  readonly competition: RecordCompetition;
  readonly category: RecordCategory;
  readonly weightClass: string | null;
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
  readonly round: string | null;
  /** Null when neither won. */
  readonly result: MatchResult | null;
  /** How it was won, by either side. Null when neither won. */
  readonly winningScore: WinningScore | null;
  /** With "other", why: a JudoShiai win code, "walkover" or "hansoku_make"; null if unknown. */
  readonly otherReason: string | null;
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

const isPresent = ({ personId, entryId, name }: Contestant) =>
  personId !== null || entryId !== null || name !== null;

/** BR-REC-013. */
export function isCountedMatch(match: MatchFacts): boolean {
  return (
    isShown(match) &&
    match.status === "finished" &&
    !match.isBye &&
    isPresent(match.own) &&
    isPresent(match.opponent)
  );
}

/**
 * BR-REC-014: a disqualified contestant has lost, so both can, and the other one has won whatever
 * the points; otherwise the points decide. Null when neither won, also in a walkover whose points
 * don't tell who did.
 */
export function matchResult(own: Contestant, opponent: Contestant): MatchResult | null {
  if (own.hansokuMake) return "loss";
  if (opponent.hansokuMake) return "win";
  const difference = (own.points ?? 0) - (opponent.points ?? 0);
  if (difference === 0) return null;
  return difference > 0 ? "win" : "loss";
}

// JudoShiai's win codes that are not a score (domain-model.md §7).
const WALKOVER = "fusen_gachi";
const HANSOKU_MAKE_CODES = ["hansoku_make", "direct_hansoku_make", "double_hansoku_make"];
const OTHER_CODES = [
  ...HANSOKU_MAKE_CODES,
  "sogo_gachi",
  "kiken_gachi",
  "decision",
  "gs_decision",
  "golden_score_one_point",
  "shido",
  "both_no_show",
];

/** BR-REC-015: the scores decide, and the win code only marks a walkover. */
export function winningScore(
  winner: Contestant,
  loser: Contestant,
  winCode: string | null,
): WinningScore {
  if (loser.hansokuMake || winCode === WALKOVER) return "other";
  const { ippon, wazaAri, yuko } = winner;
  if (ippon === null || wazaAri === null || yuko === null) return "not_available";
  if (loser.wazaAri === null || loser.yuko === null) return "not_available";
  if (ippon >= 1 || wazaAri >= 2) return "ippon";
  if (wazaAri > loser.wazaAri) return "waza_ari";
  if (yuko > loser.yuko) return "yuko";
  return "other";
}

function otherReason(loser: Contestant, winCode: string | null): string | null {
  if (winCode === WALKOVER) return "walkover";
  if (loser.hansokuMake) {
    return winCode !== null && HANSOKU_MAKE_CODES.includes(winCode) ? winCode : "hansoku_make";
  }
  return winCode !== null && OTHER_CODES.includes(winCode) ? winCode : null;
}

function techniqueType(winCode: string | null): TechniqueType | null {
  const technique = /^(throw|hold|choke|armlock)_/.exec(winCode ?? "")?.[1];
  return (technique as TechniqueType | undefined) ?? null;
}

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
  const { own, opponent, winCode } = match;
  const result = matchResult(own, opponent);
  const [winner, loser] = result === "win" ? [own, opponent] : [opponent, own];
  const score = result === null ? null : winningScore(winner, loser, winCode);
  const scored = score === "ippon" || score === "waza_ari" || score === "yuko";
  return {
    matchId: match.matchId,
    date: match.date,
    competition: competitionOf(match),
    category: categoryOf(match),
    weightClass: match.weightClass,
    round: match.round,
    result,
    winningScore: score,
    otherReason: score === "other" ? otherReason(loser, winCode) : null,
    techniqueType: scored ? techniqueType(winCode) : null,
    opponent: { name: opponent.name, club: opponent.club, internalPersonId: opponent.personId },
  };
}

const rowKey = (at: ResultPlace) =>
  JSON.stringify([at.competitionId, at.categoryId, at.weightClass]);

/** BR-REC-018 and BR-REC-019: a row for each category the person competed in. */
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
        names.compare(a.weightClass ?? "", b.weightClass ?? ""),
    )
    .map(([key, at]) => {
      const placed = placementsBy.get(key)?.[0];
      const fought = matchesBy.get(key) ?? [];
      const results = fought.map(({ own, opponent }) => matchResult(own, opponent));
      const entry = unresulted.find((candidate) => rowKey(candidate) === key);
      return {
        date: at.date,
        competition: competitionOf(at),
        category: categoryOf(at),
        weightClass: at.weightClass,
        club: placed?.club ?? fought[0]?.own.club ?? entry?.club ?? null,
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
