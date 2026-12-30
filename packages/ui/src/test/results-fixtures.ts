// The classes of packages/db/seed/judoshiai/completed in the neutral shape of
// results-interface.md §3.2, and the texts in Finnish and English. Made-up people only
// (specs/sample-data.md).
import type {
  ClassResultsData,
  ResultsLabels,
  ResultsMatch,
  ResultsSide,
  ResultsSideScore,
} from "../results/index.ts";

type Result = Pick<
  ResultsMatch,
  "winner" | "winningScore" | "otherReason" | "goldenScore" | "durationSeconds" | "score"
>;

const NONE: ResultsSideScore = { ippon: 0, wazaAri: 0, yuko: 0, shido: 0, hansokuMake: false };

function result(
  winner: ResultsSide,
  winningScore: ResultsMatch["winningScore"],
  seconds: number | null,
  won: Partial<ResultsSideScore> = {},
  lost: Partial<ResultsSideScore> = {},
  extra: Partial<Result> = {},
): Result {
  const sides = [
    { ...NONE, ...won },
    { ...NONE, ...lost },
  ] as const;
  return {
    winner,
    winningScore,
    otherReason: null,
    goldenScore: false,
    durationSeconds: seconds,
    score:
      winner === "blue" ? { blue: sides[0], white: sides[1] } : { blue: sides[1], white: sides[0] },
    ...extra,
  };
}

export const ippon = (side: ResultsSide, seconds: number, lost?: Partial<ResultsSideScore>) =>
  result(side, "ippon", seconds, { ippon: 1 }, lost);
export const wazaAri = (side: ResultsSide, seconds: number, golden = false) =>
  result(side, "waza_ari", seconds, { wazaAri: 1 }, {}, { goldenScore: golden });
export const yuko = (side: ResultsSide, seconds: number, golden = false) =>
  result(side, "yuko", seconds, { yuko: 1 }, { shido: 1 }, { goldenScore: golden });
export const decision = (side: ResultsSide, seconds: number) =>
  result(side, "other", seconds, {}, {}, { otherReason: "decision", goldenScore: true });
export const hansokuMake = (side: ResultsSide, seconds: number, shidos = 0) =>
  result(side, "other", seconds, { ippon: 1 }, shidos ? { shido: shidos } : { hansokuMake: true }, {
    otherReason: "hansoku_make",
  });
export const walkover = (side: ResultsSide) =>
  result(side, "other", null, {}, {}, { otherReason: "walkover", score: null });

export const match = (
  number: number,
  blue: string | null,
  white: string | null,
  outcome?: Result,
): ResultsMatch => ({
  number,
  status: outcome ? "finished" : "scheduled",
  blue,
  white,
  isBye: false,
  ...(outcome ?? {
    winner: null,
    winningScore: null,
    otherReason: null,
    goldenScore: false,
    durationSeconds: null,
    score: null,
  }),
});

const bye = (number: number, blue: string | null): ResultsMatch => ({
  ...match(number, blue, null),
  status: "finished",
  isBye: true,
});

/** "Name|Club", with "|-" for a name that isn't linked. */
const competitors = (list: string) =>
  list.split(";").map((entry, index) => {
    const [name = "", club = "", unlinked] = entry.split("|");
    const ref = `c${String(index + 1)}`;
    return { ref, name, club, ...(!unlinked && { publicPageId: `p-${ref}` }) };
  });

const placements = (...refs: [number, string][]) =>
  refs.map(([position, ref]) => ({ position, ref }));

const row = (ref: string, rank: number, wins: number, points: number) => ({
  ref,
  rank,
  wins,
  points,
  withdrew: false,
});

export const T18_57: ClassResultsData = {
  key: "t18-57",
  name: "T18 -57",
  status: "finished",
  competitors: competitors(
    "Aino Koskinen|Seinäjoen JS;Milla Hyvönen|Oulun JK|-;Pinja Kallio|Lahden JS|-;Ilona Petäjäsalo|Kouvolan JS;Ronja Saarinen|JS Sakura, Kuopio|-;Kaisla Koskenniska|Espoon JK;Matilda Karhulampi|Orimattilan JS;Nelli Rantakallio|Hyvinkään Judoseura",
  ),
  placements: placements(
    [1, "c1"],
    [2, "c5"],
    [3, "c8"],
    [3, "c3"],
    [5, "c4"],
    [5, "c6"],
    [7, "c2"],
    [7, "c7"],
  ),
  matches: [
    match(1, "c1", "c2", ippon("blue", 95, { shido: 1 })),
    match(2, "c3", "c4", wazaAri("blue", 240)),
    match(3, "c5", "c6", yuko("blue", 240)),
    match(4, "c7", "c8", wazaAri("white", 71, true)),
    match(5, "c1", "c3", wazaAri("blue", 240)),
    match(6, "c5", "c8", ippon("blue", 188)),
    match(7, "c2", "c4", ippon("white", 64)),
    match(8, "c6", "c7", walkover("blue")),
    match(9, "c4", "c8", yuko("white", 240)),
    match(10, "c6", "c3", ippon("white", 152, { wazaAri: 1 })),
    match(11, "c1", "c5", ippon("blue", 117)),
  ],
  structure: {
    kind: "knockout",
    rounds: [
      { name: "quarter_final", matches: [1, 2, 3, 4] },
      { name: "semi_final", matches: [5, 6] },
      { name: "final", matches: [11] },
    ],
    repechage: [{ matches: [7, 8] }],
    bronze: [9, 10],
  },
};

export const P15_50: ClassResultsData = {
  key: "p15-50",
  name: "P15 -50",
  status: "finished",
  competitors: competitors(
    "Oskari Tervaoja|Espoon JK;Rasmus Kantolahti|Vantaan Jukara;Tuukka Vaahterasalo|Tampereen Judo;Väinö Kivisalmi|Oulun JK;Aapo Saarikoski|Meido-Kan, H:ki;Eino Hiekkaniemi|Kirkkonummen JS;Jesse Suolahti|JS Sakura, Kuopio",
  ),
  placements: placements(
    [1, "c7"],
    [2, "c2"],
    [3, "c6"],
    [3, "c4"],
    [5, "c3"],
    [5, "c5"],
    [7, "c1"],
  ),
  matches: [
    bye(1, "c1"),
    match(2, "c2", "c3", wazaAri("blue", 180)),
    match(3, "c4", "c5", hansokuMake("white", 87)),
    match(4, "c6", "c7", hansokuMake("white", 141, 3)),
    match(5, "c1", "c2", ippon("white", 39)),
    match(6, "c5", "c7", yuko("white", 52, true)),
    bye(7, "c3"),
    match(8, "c4", "c6", wazaAri("white", 180)),
    match(9, "c3", "c5", wazaAri("blue", 180)),
    match(10, "c6", "c1", ippon("white", 109, { shido: 1 })),
    match(11, "c2", "c7", ippon("white", 156)),
  ],
  structure: {
    kind: "knockout",
    rounds: [
      { name: "quarter_final", matches: [1, 2, 3, 4] },
      { name: "semi_final", matches: [5, 6] },
      { name: "final", matches: [11] },
    ],
    repechage: [{ matches: [7, 8] }],
    bronze: [9, 10],
  },
};

export const T15_36: ClassResultsData = {
  key: "t15-36",
  name: "T15 -36",
  status: "finished",
  competitors: competitors(
    "Oona Vuorensola|Lahden JS;Unna Koivuranta|Jyväskylä Jigotai;Vilma Kaislaranta|Joen Yawara, Joensuu;Enni Kuusimäki|Hämeenlinnan JS",
  ),
  placements: placements([1, "c1"], [2, "c3"], [3, "c4"], [4, "c2"]),
  matches: [
    match(1, "c1", "c2", ippon("blue", 48)),
    match(2, "c3", "c4", wazaAri("blue", 180)),
    match(3, "c1", "c3", decision("blue", 60)),
    match(4, "c2", "c4", yuko("white", 180)),
    match(5, "c1", "c4", ippon("blue", 133, { shido: 1 })),
    match(6, "c2", "c3", wazaAri("white", 180)),
  ],
  structure: {
    kind: "pool",
    pools: [
      {
        name: "A",
        matches: [1, 2, 3, 4, 5, 6],
        rows: [row("c1", 1, 3, 200), row("c3", 2, 2, 20), row("c4", 3, 1, 1), row("c2", 4, 0, 0)],
      },
    ],
  },
};

export const P11_50: ClassResultsData = {
  key: "p11-50",
  name: "P11 -50",
  status: "finished",
  competitors: competitors(
    "Iivari Pajuoja|Chikara, H:ki;Kaarlo Sammalkorpi|Turun Judoseura;Niklas Pihlajamaa|Shinrai, Pirkkala;Paavo Vesakoski|Orimattilan JS;Toivo Saarikoski|Lahden JS;Vilho Hiekkaniemi|Jyväskylä Jigotai",
  ),
  placements: placements([1, "c2"], [2, "c1"], [3, "c6"], [3, "c4"]),
  matches: [
    match(1, "c1", "c2", yuko("blue", 120)),
    match(2, "c4", "c5", ippon("blue", 58, { shido: 1 })),
    match(3, "c1", "c3", ippon("blue", 22)),
    match(4, "c4", "c6", wazaAri("blue", 120)),
    match(5, "c2", "c3", wazaAri("blue", 120)),
    match(6, "c5", "c6", ippon("white", 77)),
    match(7, "c1", "c6", ippon("blue", 91, { shido: 1 })),
    match(8, "c4", "c2", wazaAri("white", 120)),
    match(9, "c1", "c2", yuko("white", 120)),
  ],
  structure: {
    kind: "two_pools",
    rounds: [
      { name: "semi_final", matches: [7, 8] },
      { name: "final", matches: [9] },
    ],
    pools: [
      {
        name: "A",
        matches: [1, 3, 5],
        rows: [row("c1", 1, 2, 101), row("c2", 2, 1, 10), row("c3", 3, 0, 0)],
      },
      {
        name: "B",
        matches: [2, 4, 6],
        rows: [row("c4", 1, 2, 110), row("c6", 2, 1, 100), row("c5", 3, 0, 0)],
      },
    ],
  },
};

export const T13_40: ClassResultsData = {
  key: "t13-40",
  name: "T13 -40",
  status: "finished",
  competitors: competitors("Eeva Tervaoja|Chikara, H:ki;Lotta Vesakoski|Judo-Kan, Espoo"),
  placements: placements([1, "c1"], [2, "c2"]),
  matches: [
    match(1, "c1", "c2", ippon("blue", 83, { shido: 1 })),
    match(2, "c1", "c2", wazaAri("blue", 120)),
  ],
  structure: { kind: "best_of_three" },
};

/** BR-RES-034, as the results code works it out. */
export const standingsPoints = (one: ResultsMatch): number | null => {
  if (one.winningScore === "ippon") return 100;
  if (one.winningScore === "waza_ari") return 10;
  if (one.winningScore === "yuko") return 1;
  if (one.winningScore !== "other") return null;
  return one.otherReason === "decision" ? 0 : 100;
};

const terms = {
  ippon: "ippon",
  wazaAri: "waza-ari",
  yuko: "yuko",
  shido: "shido",
  hansokuMake: "hansoku-make",
};
const short = { shido: "S", hansokuMake: "H" };

export const FI: ResultsLabels = {
  placements: "Sijoitukset",
  place: (place) => `${String(place)}. sija`,
  otherCompetitors: (count) => `Muut kilpailijat (${String(count)})`,
  noResults: "Ei tuloksia.",
  unfinished: "Kesken",
  singleCompetitor: "Painoluokassa oli yksi kilpailija, joten otteluita ei käyty.",
  unnamed: "Nimi ei saatavilla",
  matches: "Ottelut",
  matchNumber: (number) => `Ottelu ${String(number)}`,
  matchShort: (number) => `Ott. ${String(number)}`,
  blue: "Sininen",
  white: "Valkoinen",
  blueGi: "Sininen judopuku",
  whiteGi: "Valkoinen judopuku",
  winner: "Voittaja",
  notKnown: "Ei vielä tiedossa",
  inProgress: "Käynnissä",
  notFought: "Ei vielä oteltu",
  neverFought: "Ei oteltu",
  showMatch: "Näytä ottelun tiedot",
  close: "Sulje",
  rounds: { quarter_final: "Puolivälierä", semi_final: "Välierä", final: "Finaali" },
  roundGroups: { quarter_final: "Puolivälierät", semi_final: "Välierät", final: "Finaali" },
  round: "Kierros",
  medalMatches: "Mitaliottelut",
  repechage: "Keräily",
  repechageRound: (round) => `Keräily, ${String(round)}. kierros`,
  bronzeMatch: "Pronssiottelu",
  repechageAndBronze: "Keräily ja pronssiottelut",
  repechageBracket: (bronze) => `Keräily, ${String(bronze)}. pronssiottelu`,
  bracket: "Ottelukaavio, voi vierittää sivusuunnassa",
  view: "Näkymä",
  byRound: "Kierroksittain",
  chart: "Kaavio",
  byes: (count) =>
    `Suoraan jatkoon: ${String(count)} ${count === 1 ? "kilpailija" : "kilpailijaa"}`,
  bye: "suoraan jatkoon",
  winnerTo: (number, round) => `Voittaja: ottelu ${String(number)}, ${round}`,
  loserTo: (number, round) => `Häviäjä: ottelu ${String(number)}, ${round}`,
  winningScores: {
    ippon: "Ippon",
    waza_ari: "Waza-ari",
    yuko: "Yuko",
    other: "Muu",
    not_available: "Tietoja ei saatavilla",
  },
  reasons: {
    walkover: "Luovutus",
    hansoku_make: "Hansoku-make",
    decision: "Tuomariäänestys",
  },
  threeShidos: "3 shidoa",
  goldenScore: "jatkoaika",
  scoreShort: short,
  scoreTerms: { ...terms, ippon: "Ippon", wazaAri: "Waza-ari", yuko: "Yuko", shido: "Shido" },
  competitor: "Kilpailija",
  scores: "Pisteet",
  decision: "Ratkaisu",
  duration: "Kesto",
  pool: "Pooli",
  poolName: (name) => `Pooli ${name}`,
  pools: "Poolit",
  poolMatches: "Pooliottelut",
  playoff: "Jatko-ottelut",
  poolTableCaption: (name) => `Pooli ${name}, taulukko`,
  rank: "Sija poolissa",
  noRank: "Ei sijaa",
  versus: (name) => `Vastaan ${name}`,
  wins: "Voitot",
  points: "Pist.",
  pointsLong: "Pisteet",
  win: "voitto",
  loss: "Tappio",
  standingsPoints: (points) => `${String(points)} sijoituspistettä`,
  notCounted: "Ei lasketa",
  withdrew: "Keskeytti",
  advanced: "Jatkoon",
  poolKey: {
    cells: { term: "Ruudut", text: "Voitosta saadut sijoituspisteet, ei ottelun tulos." },
    points: {
      term: "Pisteet",
      text: "Ippon, hansoku-make ja luovutus 100 · waza-ari 10 · yuko 1 · tuomariäänestys 0",
    },
    order: { term: "Järjestys", text: "Voitot, pisteet, keskinäinen ottelu." },
  },
  orderFromSource: "Sijoitus tulospalvelun mukaan",
  orderCalculated: "Poolien järjestys on laskettu otteluista.",
  unknownStructure: "Ottelukaaviota ei ole saatavilla. Ottelut ovat numerojärjestyksessä.",
  bestOfThree: (name, wins, losses) =>
    `Paras kolmesta: ${name} voitti ${String(wins)}–${String(losses)}`,
  thirdNotNeeded: "Kolmatta ottelua ei tarvittu.",
};

export const EN: ResultsLabels = {
  placements: "Placements",
  place: (place) => `Place ${String(place)}`,
  otherCompetitors: (count) => `Other competitors (${String(count)})`,
  noResults: "No results.",
  unfinished: "Not finished",
  singleCompetitor: "There was one competitor in the class, so no matches were fought.",
  unnamed: "Name not available",
  matches: "Matches",
  matchNumber: (number) => `Match ${String(number)}`,
  matchShort: (number) => `M. ${String(number)}`,
  blue: "Blue",
  white: "White",
  blueGi: "Blue judogi",
  whiteGi: "White judogi",
  winner: "Winner",
  notKnown: "Not known yet",
  inProgress: "In progress",
  notFought: "Not fought yet",
  neverFought: "Not fought",
  showMatch: "Show match details",
  close: "Close",
  rounds: { quarter_final: "Quarter-final", semi_final: "Semi-final", final: "Final" },
  roundGroups: { quarter_final: "Quarter-finals", semi_final: "Semi-finals", final: "Final" },
  round: "Round",
  medalMatches: "Medal matches",
  repechage: "Repechage",
  repechageRound: (round) => `Repechage, round ${String(round)}`,
  bronzeMatch: "Bronze match",
  repechageAndBronze: "Repechage and bronze matches",
  repechageBracket: (bronze) => `Repechage, bronze match ${String(bronze)}`,
  bracket: "Bracket, can be scrolled sideways",
  view: "View",
  byRound: "By round",
  chart: "Bracket",
  byes: (count) => `Byes: ${String(count)}`,
  bye: "bye",
  winnerTo: (number, round) => `Winner: match ${String(number)}, ${round}`,
  loserTo: (number, round) => `Loser: match ${String(number)}, ${round}`,
  winningScores: {
    ippon: "Ippon",
    waza_ari: "Waza-ari",
    yuko: "Yuko",
    other: "Other",
    not_available: "Not available",
  },
  reasons: { walkover: "Walkover", hansoku_make: "Hansoku-make", decision: "Referees' decision" },
  threeShidos: "3 shidos",
  goldenScore: "golden score",
  scoreShort: short,
  scoreTerms: { ...terms, ippon: "Ippon", wazaAri: "Waza-ari", yuko: "Yuko", shido: "Shido" },
  competitor: "Competitor",
  scores: "Scores",
  decision: "Decided by",
  duration: "Time",
  pool: "Pool",
  poolName: (name) => `Pool ${name}`,
  pools: "Pools",
  poolMatches: "Pool matches",
  playoff: "Final stage",
  poolTableCaption: (name) => `Pool ${name}, table`,
  rank: "Place in the pool",
  noRank: "No place",
  versus: (name) => `Against ${name}`,
  wins: "Wins",
  points: "Pts",
  pointsLong: "Points",
  win: "win",
  loss: "Loss",
  standingsPoints: (points) => `${String(points)} standings points`,
  notCounted: "Not counted",
  withdrew: "Withdrew",
  advanced: "Advanced",
  poolKey: {
    cells: { term: "Cells", text: "The standings points of a win, not the match score." },
    points: {
      term: "Points",
      text: "Ippon, hansoku-make and walkover 100 · waza-ari 10 · yuko 1 · decision 0",
    },
    order: { term: "Order", text: "Wins, points, the match between the two." },
  },
  orderFromSource: "Order as given by the results service",
  orderCalculated: "The order of the pools is calculated from the matches.",
  unknownStructure: "The bracket is not available. The matches are in number order.",
  bestOfThree: (name, wins, losses) =>
    `Best of three: ${name} won ${String(wins)}–${String(losses)}`,
  thirdNotNeeded: "A third match was not needed.",
};
