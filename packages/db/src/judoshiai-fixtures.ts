// The files that JudoShiai's "Print All" would write for Savon Judo 2026, with made-up results.
// The format is described in packages/db/seed/judoshiai/README.md; it was written from the
// observed format, checked against a real run on 26.12.2026, and contains no JudoShiai code.
// Deterministic: the same files on every run. The "trial-run" folders are not made here: they are
// what the real program wrote. "demo" is one of them, moved to the competition for trying the
// results (sample-data.md §2.8).
//
// Competitors with an entry come from the seed. The three that sample-data.md §6.3 names but the
// seed has no entry for are "added at the venue", so they have no entry ID.
import { encodeEntryId } from "@judokisa/format";
import { demoCompetition, generateEntries } from "./seed-entries.ts";
import type { SeedFile, SeedRow } from "./seed.ts";

export const fixtureCompetition = "savon-judo-2026";

const FIRST_COMPETITOR = 10;
const FIRST_CATEGORY = 10_001;
/** Stands in a match where there is nobody: a bye. */
const NOBODY = 1;
const MALE = 0x80;
const FEMALE = 0x100;
const GOLDEN_SCORE = 0x100;
const IPPON = 1 << 16;
const WAZA_ARI = 1 << 12;
const YUKO = 1 << 8;
/** Exists, has results, has real matches, system chosen; no unplayed matches. */
const CATEGORY_FINISHED = 1 | 2 | 16 | 32;

/** Positions in the technique list that JudoTimer and JudoShiai show (README, "legend"). */
const legends = {
  none: 0,
  throwIppon: 1,
  holdIppon: 2,
  choke: 3,
  armlock: 4,
  fusenGachi: 9,
  hansokuMake: 10,
  throwScore: 14,
  holdScore: 15,
};

interface Result {
  winner: 1 | 2;
  /** Packed scores and points of the winner and the loser. */
  score: [winner: number, loser: number];
  points: number;
  /** Length of the regular time, or of golden score alone. */
  seconds: number;
  legend: number;
}

const win =
  (score: [number, number], points: number, legend: number) =>
  (winner: 1 | 2, seconds: number, goldenScore = false): Result => ({
    winner,
    score,
    points,
    seconds,
    legend: legend | (goldenScore ? GOLDEN_SCORE : 0),
  });

const ipponThrow = win([IPPON, 0], 10, legends.throwIppon);
const ipponHold = win([IPPON, 1], 10, legends.holdIppon);
const ipponChoke = win([IPPON, YUKO], 10, legends.choke);
const ipponArmlock = win([IPPON, 0], 10, legends.armlock);
const wazaAriThrow = win([WAZA_ARI, 0], 7, legends.throwScore);
const wazaAriHold = win([WAZA_ARI + YUKO, YUKO + 1], 7, legends.holdScore);
const yukoThrow = win([YUKO, 1], 5, legends.throwScore);
/** Referees' decision: no score and one point. */
const decision = win([0, 0], 1, legends.none);
/** Hansoku-make from the timer's menu: nothing in the loser's score, only the code chosen by hand. */
const hansokuMake = win([IPPON, 0], 10, legends.hansokuMake);
/** The loser got a third shido: no other mark, and nobody chose a technique. */
const thirdShido = win([IPPON, 3], 10, legends.none);
const walkover = (winner: 1 | 2) => win([IPPON, 0], 10, legends.fusenGachi)(winner, 0);

/** comp1, comp2, result. `null` is a bye. */
type Bout = [first: string | null, second: string | null, result?: Result];

interface CategoryPlan {
  code: string;
  weight: string;
  gender: "men" | "women";
  tatami: number;
  matchSeconds: number;
  /** In drawing order. */
  competitors: string[];
  bouts: Bout[];
  /** In the order JudoShiai lists them. */
  placements: [position: number, competitor: string][];
}

/** Named in sample-data.md §6.3 as Aino Koskinen's opponents; no entry in the seed. */
export const addedAtVenue: Record<string, string> = {
  "Milla Hyvönen": "Oulun JK",
  "Pinja Kallio": "Lahden JS",
  "Ronja Saarinen": "JS Sakura, Kuopio",
};

const completedPlans: CategoryPlan[] = [
  {
    // Knock-out of 8 with double repechage. Aino's matches are those of sample-data.md §6.3.
    code: "T18",
    weight: "-57",
    gender: "women",
    tatami: 1,
    matchSeconds: 240,
    competitors: [
      "Aino Koskinen",
      "Milla Hyvönen",
      "Pinja Kallio",
      "Ilona Petäjäsalo",
      "Ronja Saarinen",
      "Kaisla Koskenniska",
      "Matilda Karhulampi",
      "Nelli Rantakallio",
    ],
    bouts: [
      ["Aino Koskinen", "Milla Hyvönen", ipponHold(1, 95)],
      ["Pinja Kallio", "Ilona Petäjäsalo", wazaAriHold(1, 240)],
      ["Ronja Saarinen", "Kaisla Koskenniska", yukoThrow(1, 240)],
      ["Matilda Karhulampi", "Nelli Rantakallio", wazaAriThrow(2, 71, true)],
      ["Aino Koskinen", "Pinja Kallio", wazaAriThrow(1, 240)],
      ["Ronja Saarinen", "Nelli Rantakallio", ipponArmlock(1, 188)],
      ["Milla Hyvönen", "Ilona Petäjäsalo", ipponThrow(2, 64)],
      ["Kaisla Koskenniska", "Matilda Karhulampi", walkover(1)],
      ["Ilona Petäjäsalo", "Nelli Rantakallio", yukoThrow(2, 240)],
      ["Kaisla Koskenniska", "Pinja Kallio", ipponChoke(2, 152)],
      ["Aino Koskinen", "Ronja Saarinen", ipponThrow(1, 117)],
    ],
    placements: [
      [1, "Aino Koskinen"],
      [2, "Ronja Saarinen"],
      [3, "Nelli Rantakallio"],
      [3, "Pinja Kallio"],
      [5, "Ilona Petäjäsalo"],
      [5, "Kaisla Koskenniska"],
      [7, "Milla Hyvönen"],
      [7, "Matilda Karhulampi"],
    ],
  },
  {
    // Pool of 4.
    code: "T15",
    weight: "-36",
    gender: "women",
    tatami: 1,
    matchSeconds: 180,
    competitors: ["Oona Vuorensola", "Unna Koivuranta", "Vilma Kaislaranta", "Enni Kuusimäki"],
    bouts: [
      ["Oona Vuorensola", "Unna Koivuranta", ipponThrow(1, 48)],
      ["Vilma Kaislaranta", "Enni Kuusimäki", wazaAriThrow(1, 180)],
      ["Oona Vuorensola", "Vilma Kaislaranta", decision(1, 60, true)],
      ["Unna Koivuranta", "Enni Kuusimäki", yukoThrow(2, 180)],
      ["Oona Vuorensola", "Enni Kuusimäki", ipponHold(1, 133)],
      ["Unna Koivuranta", "Vilma Kaislaranta", wazaAriHold(2, 180)],
    ],
    placements: [
      [1, "Oona Vuorensola"],
      [2, "Vilma Kaislaranta"],
      [3, "Enni Kuusimäki"],
      [4, "Unna Koivuranta"],
    ],
  },
  {
    // Seven competitors in a knock-out of 8: one bye, which goes on into the repechage.
    code: "P15",
    weight: "-50",
    gender: "men",
    tatami: 2,
    matchSeconds: 180,
    competitors: [
      "Oskari Tervaoja",
      "Rasmus Kantolahti",
      "Tuukka Vaahterasalo",
      "Väinö Kivisalmi",
      "Aapo Saarikoski",
      "Eino Hiekkaniemi",
      "Jesse Suolahti",
    ],
    bouts: [
      ["Oskari Tervaoja", null],
      ["Rasmus Kantolahti", "Tuukka Vaahterasalo", wazaAriHold(1, 180)],
      ["Väinö Kivisalmi", "Aapo Saarikoski", hansokuMake(2, 87)],
      ["Eino Hiekkaniemi", "Jesse Suolahti", thirdShido(2, 141)],
      ["Oskari Tervaoja", "Rasmus Kantolahti", ipponThrow(2, 39)],
      ["Aapo Saarikoski", "Jesse Suolahti", yukoThrow(2, 52, true)],
      [null, "Tuukka Vaahterasalo"],
      ["Väinö Kivisalmi", "Eino Hiekkaniemi", wazaAriThrow(2, 180)],
      ["Tuukka Vaahterasalo", "Aapo Saarikoski", wazaAriThrow(1, 180)],
      ["Eino Hiekkaniemi", "Oskari Tervaoja", ipponHold(2, 109)],
      ["Rasmus Kantolahti", "Jesse Suolahti", ipponThrow(2, 156)],
    ],
    placements: [
      [1, "Jesse Suolahti"],
      [2, "Rasmus Kantolahti"],
      [3, "Tuukka Vaahterasalo"],
      [3, "Oskari Tervaoja"],
      [5, "Aapo Saarikoski"],
      [5, "Eino Hiekkaniemi"],
      // One 7th place only: the other belongs to the bye.
      [7, "Väinö Kivisalmi"],
    ],
  },
  {
    // Two pools of 3, crossed semi-finals and a final: only four get a placement.
    code: "P11",
    weight: "-50",
    gender: "men",
    tatami: 2,
    matchSeconds: 120,
    competitors: [
      "Iivari Pajuoja",
      "Kaarlo Sammalkorpi",
      "Niklas Pihlajamaa",
      "Paavo Vesakoski",
      "Toivo Saarikoski",
      "Vilho Hiekkaniemi",
    ],
    bouts: [
      ["Iivari Pajuoja", "Kaarlo Sammalkorpi", yukoThrow(1, 120)],
      ["Paavo Vesakoski", "Toivo Saarikoski", ipponHold(1, 58)],
      ["Iivari Pajuoja", "Niklas Pihlajamaa", ipponThrow(1, 22)],
      ["Paavo Vesakoski", "Vilho Hiekkaniemi", wazaAriThrow(1, 120)],
      ["Kaarlo Sammalkorpi", "Niklas Pihlajamaa", wazaAriHold(1, 120)],
      ["Toivo Saarikoski", "Vilho Hiekkaniemi", ipponThrow(2, 77)],
      ["Iivari Pajuoja", "Vilho Hiekkaniemi", ipponHold(1, 91)],
      ["Paavo Vesakoski", "Kaarlo Sammalkorpi", wazaAriThrow(2, 120)],
      ["Iivari Pajuoja", "Kaarlo Sammalkorpi", yukoThrow(2, 120)],
    ],
    placements: [
      [1, "Kaarlo Sammalkorpi"],
      [2, "Iivari Pajuoja"],
      [3, "Vilho Hiekkaniemi"],
      [3, "Paavo Vesakoski"],
    ],
  },
  {
    // Two competitors, best of three: the third match is emptied when it isn't needed.
    code: "T13",
    weight: "-40",
    gender: "women",
    tatami: 3,
    matchSeconds: 120,
    competitors: ["Eeva Tervaoja", "Lotta Vesakoski"],
    bouts: [
      ["Eeva Tervaoja", "Lotta Vesakoski", ipponHold(1, 83)],
      ["Eeva Tervaoja", "Lotta Vesakoski", wazaAriThrow(1, 120)],
      [null, null],
    ],
    placements: [
      [1, "Eeva Tervaoja"],
      [2, "Lotta Vesakoski"],
    ],
  },
];

/** The age categories of JudoShiai's Finnish defaults, which statistics.json lists every time. */
const ageCategories = "P11 T11 T13 P13 T15 P15 T18 P18 N21 M21 N M".split(" ");

/** `kyu6` as `6.kyu`; `?` when the grade isn't known. */
const beltOf = (grade: string | undefined) => grade?.replace(/^(kyu|dan)(\d+)$/, "$2.$1") ?? "?";

interface Competitor {
  ix: number;
  id: string;
  pos: number;
  gender: "men" | "women";
  last: string;
  first: string;
  club: string;
  category: string;
  belt: string;
}

interface Match {
  category: number;
  number: number;
  comp1: number;
  comp2: number;
  score1: number;
  score2: number;
  points1: number;
  points2: number;
  time: number;
  flags: number;
  date: number;
  legend: number;
}

/** A category as the trial run's categories.json has it, with what is read here. */
interface TrialCategory {
  ix: number;
  category: string;
  mtime: number;
}

interface Category {
  ix: number;
  name: string;
  plan: CategoryPlan;
  matches: Match[];
}

interface Competition {
  name: string;
  date: string;
  place: string;
  competitors: Competitor[];
  categories: Category[];
}

function found<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`JudoShiai fixtures: ${what} not found`);
  return value;
}

/** The entry ID, club and grade of everyone entered in a competition, by category, weight and name. */
function seededEntries(files: SeedFile[], competitionId: SeedRow[string]) {
  const all = [...files, ...generateEntries(files)];
  const rowsOf = (table: string) =>
    all.filter((file) => file.table === table).flatMap((file) => file.rows);
  const byId = (table: string) => new Map(rowsOf(table).map((row) => [row["id"], row]));
  const [persons, clubs, categories] = [byId("persons"), byId("clubs"), byId("categories")];
  const personOf = new Map(
    rowsOf("entry_participants").map((row) => [row["entry_id"], persons.get(row["person_id"])]),
  );
  return new Map(
    rowsOf("entries")
      .filter((row) => row["competition_id"] === competitionId && row["status"] === "registered")
      .map((row) => {
        const person = personOf.get(row["id"]);
        const code = categories.get(row["category_id"])?.["code"];
        const name = `${String(person?.["first_name"])} ${String(person?.["last_name"])}`;
        return [
          `${String(code)}${String(row["weight_class"])} ${name}`,
          {
            id: encodeEntryId(String(row["id"])),
            club: String(clubs.get(row["club_id"])?.["display_name"]),
            grade: person?.["judo_grade"]?.toString(),
          },
        ];
      }),
  );
}

function resultFields(result: Result) {
  const [winner, loser] = result.score;
  const first = result.winner === 1;
  return {
    score1: first ? winner : loser,
    score2: first ? loser : winner,
    points1: first ? result.points : 0,
    points2: first ? 0 : result.points,
    legend: result.legend,
  };
}

/**
 * Two corrections made after the first export:
 * - P15 -50, match 9 (bronze): the wrong winner had been recorded. Corrected in JudoShiai's own
 *   window, which leaves the time and date of the match as they were. 3rd and 5th change places.
 * - T15 -36, match 2: ippon instead of waza-ari. Sent again from JudoTimer, so the time and date
 *   change too (`resent`). No placement changes.
 */
const correctedPlans = completedPlans.map((plan): CategoryPlan => {
  if (plan.code !== "P15") return plan;
  return {
    ...plan,
    bouts: plan.bouts.map((bout, index): Bout =>
      index === 8 ? [bout[0], bout[1], wazaAriThrow(2, 180)] : bout,
    ),
    placements: [
      [1, "Jesse Suolahti"],
      [2, "Rasmus Kantolahti"],
      [3, "Aapo Saarikoski"],
      [3, "Oskari Tervaoja"],
      [5, "Tuukka Vaahterasalo"],
      [5, "Eino Hiekkaniemi"],
      [7, "Väinö Kivisalmi"],
    ],
  };
});
const resent = { category: "T15-36", number: 2, result: ipponThrow(1, 171), later: 900 };

/** What JudoShiai's database would hold when everything has been fought. */
function competitionOf(files: SeedFile[], corrected: boolean): Competition {
  const plans = corrected ? correctedPlans : completedPlans;
  const event = found(
    files
      .filter((file) => file.table === "competitions")
      .flatMap((file) => file.rows)
      .find((row) => row["slug"] === fixtureCompetition),
    fixtureCompetition,
  );
  const entries = seededEntries(files, event["id"] ?? null);
  const competitors: Competitor[] = [];
  const indexes = new Map<string, number>();

  // The imported competitors get their indexes first, then those added at the venue.
  const everyone = plans.flatMap((plan) => plan.competitors.map((name) => ({ plan, name })));
  const imported = everyone.filter(({ name }) => !(name in addedAtVenue));
  const added = everyone.filter(({ name }) => name in addedAtVenue);
  for (const { plan, name } of [...imported, ...added]) {
    const category = `${plan.code}${plan.weight}`;
    const venueClub = addedAtVenue[name];
    const { id, club, grade } =
      venueClub === undefined
        ? found(entries.get(`${category} ${name}`), `the entry of ${name} in ${category}`)
        : { id: "", club: venueClub, grade: undefined };
    const [first = "", last = ""] = name.split(" ");
    const ix = FIRST_COMPETITOR + competitors.length;
    indexes.set(`${category} ${name}`, ix);
    competitors.push({
      ix,
      id,
      pos: plan.placements.find(([, placed]) => placed === name)?.[0] ?? 0,
      gender: plan.gender,
      last: last.toUpperCase(),
      first,
      club,
      category,
      belt: beltOf(grade),
    });
  }

  const startsAt = Date.parse(`${String(event["starts_on"])}T07:00:00Z`) / 1000;
  const clocks = new Map<number, number>();
  const categories = plans.map((plan, index): Category => {
    const ix = FIRST_CATEGORY + index;
    const name = `${plan.code}${plan.weight}`;
    const indexOf = (who: string | null) =>
      who === null ? NOBODY : found(indexes.get(`${name} ${who}`), who);
    let matches = plan.bouts.map(([first, second, result], bout): Match => {
      const sides = {
        category: ix,
        number: bout + 1,
        comp1: indexOf(first),
        comp2: indexOf(second),
      };
      if (!result) {
        const nothing = { score1: 0, score2: 0, points1: 0, points2: 0 };
        return { ...sides, ...nothing, time: 0, flags: 0, date: 0, legend: 0 };
      }
      // The clock goes on in golden score, so its time includes the regular time.
      const time = result.seconds + (result.legend & GOLDEN_SCORE ? plan.matchSeconds : 0);
      // Two minutes from one match to the next on the same tatami, plus the match itself.
      const date = (clocks.get(plan.tatami) ?? startsAt) + time + 120;
      clocks.set(plan.tatami, date);
      return { ...sides, ...resultFields(result), time, flags: 0, date };
    });
    if (corrected && name === resent.category) {
      const { seconds: time } = resent.result;
      matches = matches.map((match) =>
        match.number === resent.number
          ? { ...match, ...resultFields(resent.result), time, date: match.date + resent.later }
          : match,
      );
    }
    return { ix, name, plan, matches };
  });

  return {
    name: String(event["name"]),
    date: String(event["starts_on"]),
    place: String(event["city"]),
    competitors,
    categories,
  };
}

const COUNTRY = "FIN";
const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);
const fullName = ({ first, last }: Competitor) => `${first} ${last}`;
const shownName = (name: string) => {
  const [first = "", last = ""] = name.split(" ");
  return `${first} ${last.toUpperCase()}`;
};

function competitorsJson({ competitors }: Competition) {
  const order = (one: string, other: string) => (one < other ? -1 : one > other ? 1 : 0);
  return [...competitors]
    .sort((a, b) => order(a.last, b.last) || order(a.first, b.first))
    .map(({ ix, id, pos, gender, last, first, club, category, belt }) => ({
      ix,
      id,
      coachid: "",
      pos,
      flags: gender === "men" ? MALE : FEMALE,
      last,
      first,
      club,
      country: COUNTRY,
      category,
      belt,
      // The next match: none. The real program leaves other numbers here too.
      tatami: 0,
      waittime: -1,
      matchnum: 0,
      round: 0,
    }));
}

/** Youngest first, then women before men, then by weight: the order of JudoShiai's own list. */
function inListOrder(categories: Category[]) {
  const age = ({ plan }: Category) => Number(plan.code.slice(1));
  const weight = ({ plan }: Category) => Math.abs(Number(plan.weight));
  const men = ({ plan }: Category) => (plan.gender === "men" ? 1 : 0);
  return [...categories].sort(
    (a, b) => age(a) - age(b) || men(a) - men(b) || weight(a) - weight(b),
  );
}

function resultsJson({ categories, competitors }: Competition) {
  return inListOrder(categories).map(({ name, plan }) => ({
    category: name,
    numcomp: plan.competitors.length,
    clubtext: 1,
    nameord: 1,
    competitors: plan.placements.map(([pos, who]) => {
      const { ix, first, last, club } = found(
        competitors.find((one) => one.category === name && fullName(one) === shownName(who)),
        who,
      );
      return { ix, pos, first, last, club, country: COUNTRY };
    }),
  }));
}

function categoriesJson({ categories }: Competition) {
  const queues = [...categories].sort((a, b) => a.plan.tatami - b.plan.tatami || a.ix - b.ix);
  return {
    categories: queues.map(({ ix, name, plan, matches }) => {
      const real = matches.filter(({ comp1, comp2 }) => comp1 !== NOBODY && comp2 !== NOBODY);
      return {
        ix,
        category: name,
        tatami: plan.tatami,
        group: 0,
        match_status: CATEGORY_FINISHED,
        flags: 0,
        mtime: plan.matchSeconds,
        mul: 1,
        // Tatami 0 stands for the category's own tatami.
        matches: [{ tatami: 0, matches: real.length, matched: real.length }],
      };
    }),
  };
}

function matchesJson({ categories }: Competition) {
  return categories
    .flatMap(({ matches }) => matches)
    .map((match) => ({
      category: match.category,
      number: match.number,
      comp1: match.comp1,
      comp2: match.comp2,
      score1: match.score1,
      score2: match.score2,
      points1: match.points1,
      points2: match.points2,
      time: match.time,
      flags: match.flags,
      date: match.date,
      legend: match.legend,
    }));
}

function medalsJson({ competitors }: Competition) {
  const clubs = [...new Set(competitors.map(({ club }) => club))]
    .sort((a, b) => a.localeCompare(b, "fi"))
    .map((club) => {
      const members = competitors.filter((one) => one.club === club);
      const medals = (pos: number) => members.filter((one) => one.pos === pos).length;
      return { club, p1: medals(1), p2: medals(2), p3: medals(3), numcompetitors: members.length };
    })
    .sort((a, b) => b.p1 - a.p1 || b.p2 - a.p2 || b.p3 - a.p3);
  return clubs.map(({ club, p1, p2, p3, numcompetitors }) => {
    const first = clubs.findIndex((one) => one.p1 === p1 && one.p2 === p2 && one.p3 === p3);
    return { club, pos: first + 1, p1, p2, p3, numcompetitors };
  });
}

function statisticsJson({ categories }: Competition) {
  const row = (cat: string, counted: Category[]) => {
    const played = counted
      .flatMap(({ matches }) => matches)
      .filter(({ points1, points2 }) => points1 > 0 || points2 > 0);
    const wonWith = (points: number) =>
      played.filter((match) => Math.max(match.points1, match.points2) === points).length;
    return {
      cat,
      competitors: sum(counted.map(({ plan }) => plan.competitors.length)),
      matches: played.length,
      ippons: wonWith(10),
      wazaaris: wonWith(7),
      // Yuko wins are not in the file. With equal scores a decision counts as a shido win.
      shidowins: wonWith(1),
      goldenscores: played.filter(({ legend }) => (legend & GOLDEN_SCORE) !== 0).length,
      time: played.length > 0 ? Math.trunc(sum(played.map(({ time }) => time)) / played.length) : 0,
    };
  };
  return [
    ...ageCategories.map((age) =>
      row(
        age,
        categories.filter(({ plan }) => plan.code === age),
      ),
    ),
    row("total", categories),
  ];
}

type FileSet = Record<string, unknown>;

/** "Print All" with "Create Statistics" ticked. */
function printAll(competition: Competition): FileSet {
  const { name, date, place } = competition;
  return {
    "info.json": { name, date, place },
    "categories.json": categoriesJson(competition),
    "results.json": resultsJson(competition),
    "competitors.json": competitorsJson(competition),
    "medals.json": medalsJson(competition),
    "statistics.json": statisticsJson(competition),
    "matches.json": matchesJson(competition),
  };
}

/** The files of the "trial-run" folder that "demo" is made from: those that Judokisa reads. */
export const trialRunFiles = [
  "info.json",
  "categories.json",
  "competitors.json",
  "results.json",
  "matches.json",
] as const;
/** The content of each. */
export type TrialRun = Readonly<Record<(typeof trialRunFiles)[number], string>>;

/** In the trial run and in the demo. Aino's whole record is in sample-data.md §6. */
const replaced = { first: "Aino", last: "KOSKINEN", by: "Oona Pihlajamaa" };

/** The match time of an age category, in seconds, by the Finnish competition rules. */
const matchTime = (category: string) =>
  /^[PT](11|13)/.test(category) ? 120 : /^[PT]15/.test(category) ? 180 : 240;

/**
 * The trial run was not fought with the rules' match times: its hall used 3 minutes, also for
 * classes of 2 and 4, and 4 in P18 avoin; and JudoShiai gave no time (0) to the two classes whose
 * names it didn't know. This gives each category its time and moves its matches to it: one fought
 * to the end of regular time still is, one that ended earlier ends proportionally earlier when the
 * new time is shorter (so the order of the durations is kept), and golden score keeps its length.
 */
function atMatchTimes(categories: TrialCategory[], matches: Match[]) {
  const times = new Map(
    categories.map(({ ix, category }) => [
      ix,
      { now: matchTime(category), hall: category === "P18 avoin" ? 240 : 180 },
    ]),
  );
  return {
    categories: categories.map((one) => ({ ...one, mtime: times.get(one.ix)?.now })),
    matches: matches.map((match) => {
      const { now, hall } = found(times.get(match.category), `category ${String(match.category)}`);
      const { time, legend } = match;
      if (time === 0) return match;
      if (legend & GOLDEN_SCORE) {
        // A time shorter than the regular time is golden score's alone.
        return { ...match, time: now + (time > hall ? time - hall : time) };
      }
      if (time >= hall) return { ...match, time: now };
      return { ...match, time: now < hall ? Math.round((time * now) / hall) : time };
    }),
  };
}

/**
 * What the trial run wrote, as results of the demo competition: its name, place and date, the
 * entry IDs of the same people there, someone else in Aino's place, and the match times of the
 * rules (`atMatchTimes`). Everything else that was fought is as it was.
 */
function demoFiles(files: SeedFile[], trialRun: TrialRun): FileSet {
  const demo = found(
    files
      .filter((file) => file.table === "competitions")
      .flatMap((file) => file.rows)
      .find((row) => row["slug"] === demoCompetition),
    demoCompetition,
  );
  const entries = new Map(
    [...seededEntries(files, demo["id"] ?? null)].map(([key, entry]) => [
      // Without the class: it may have been joined at the venue.
      key.slice(key.indexOf(" ") + 1).toUpperCase(),
      entry,
    ]),
  );

  interface Named {
    first: string;
    last: string;
    club: string;
  }
  const entryOf = ({ first, last }: Named) => entries.get(`${first} ${last}`.toUpperCase());
  const renamed = <T extends Named>(one: T): T => {
    if (one.first !== replaced.first || one.last !== replaced.last) return one;
    const [first = "", last = ""] = replaced.by.split(" ");
    const named = { ...one, first, last: last.toUpperCase() };
    return { ...named, club: found(entryOf(named), replaced.by).club };
  };
  const read = (name: (typeof trialRunFiles)[number]): unknown => JSON.parse(trialRun[name]);
  const { categories } = read("categories.json") as { categories: TrialCategory[] };
  const timed = atMatchTimes(categories, read("matches.json") as Match[]);

  return {
    "info.json": {
      name: String(demo["name"]),
      date: String(demo["starts_on"]),
      place: String(demo["city"]),
    },
    "categories.json": { categories: timed.categories },
    "competitors.json": (read("competitors.json") as (Named & { id: string; belt: string })[]).map(
      (received) => {
        const one = renamed(received);
        // The three added at the venue have no entry here either.
        const entry = entryOf(one);
        return { ...one, id: entry?.id ?? "", belt: entry ? beltOf(entry.grade) : one.belt };
      },
    ),
    "results.json": (read("results.json") as { competitors: Named[] }[]).map((one) => ({
      ...one,
      competitors: one.competitors.map(renamed),
    })),
    "matches.json": timed.matches,
  };
}

/** Folder/file name and exact content of every fixture. README.md says what each folder tests. */
export function judoshiaiFixtures(files: SeedFile[], trialRun: TrialRun): Map<string, string> {
  const completed = printAll(competitionOf(files, false));
  const corrected = printAll(competitionOf(files, true));
  const without = (set: FileSet, ...names: string[]): FileSet =>
    Object.fromEntries(Object.entries(set).filter(([name]) => !names.includes(name)));

  const [firstMatch, ...otherMatches] = matchesJson(competitionOf(files, false));
  const sets: Record<string, FileSet> = {
    completed,
    corrected,
    demo: demoFiles(files, trialRun),
    "invalid-no-matches": without(completed, "medals.json", "statistics.json", "matches.json"),
    // The files that need "Create Statistics" are left from the first export.
    "invalid-stale-matches": {
      ...corrected,
      "medals.json": completed["medals.json"],
      "statistics.json": completed["statistics.json"],
      "matches.json": completed["matches.json"],
    },
    "invalid-unknown-competitor": {
      ...completed,
      "matches.json": [{ ...firstMatch, comp2: 999 }, ...otherMatches],
    },
  };
  return new Map(
    Object.entries(sets).flatMap(([folder, set]) =>
      // One line, no line break at the end, letters like Ä as they are: as JudoShiai writes.
      Object.entries(set).map(([name, content]): [string, string] => [
        `${folder}/${name}`,
        JSON.stringify(content),
      ]),
    ),
  );
}
