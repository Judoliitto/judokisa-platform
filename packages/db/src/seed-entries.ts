// The made-up competitors that fill each category up to its counted entries
// (specs/sample-data.md §2.7). Everything here is described there first (hard rule 3); the unit
// test checks that the names and clubs are. Deterministic: the same rows on every run.
import type { SeedFile, SeedRow } from "./seed.ts";

const words = (list: string) => list.split(" ");

export const firstNames = {
  men: words(
    "Aapo Arttu Eemil Eino Elmeri Iivari Jesse Julius Kaarlo Lenni Matias Niklas Oskari Otso " +
      "Paavo Rasmus Samuli Toivo Tuukka Valtteri Vilho Väinö Akseli Aleksi",
  ),
  women: words(
    "Aada Alina Eeva Elli Fanni Helmi Iiris Ilona Janna Kaisla Lotta Matilda Milja Nelli Oona " +
      "Pihla Tuuli Unna Vanamo Veera Vilma Vuokko Aino-Kaisa Enni",
  ),
};

export const surnames = words(
  "Haapakoski Hiekkaniemi Honkaharju Kalliovaara Kantolahti Karhulampi Kivisalmi Koivuranta " +
    "Korpijoki Kuusimäki Lehtoniemi Leppäkoski Louhivaara Mäntyharju Metsälampi Niittysaari " +
    "Pajuoja Petäjäsalo Pihlajamaa Rantakallio Saarikoski Salmensuo Suolahti Tervaoja " +
    "Tuomikoski Vaahterasalo Vuorensola Lepistöniemi Kaislaranta Hallamaa Jokivarsi " +
    "Koskenniska Muurainniemi Notkola Ojanperä Paloharju Riihisuo Sammalkorpi Tammivaara " +
    "Vesakoski",
);

export const clubNames = [
  "Budokan, Vaasa",
  "Chikara, H:ki",
  "Espoon JK",
  "Gladiator Turku Judo-Samboseura",
  "Hämeenlinnan JS",
  "Helsingin Judosport",
  "Hyvinkään Judoseura",
  "Joen Yawara, Joensuu",
  "JS Sakura, Kuopio",
  "Judo-Kan, Espoo",
  "Jyväskylä Jigotai",
  "Kirkkonummen JS",
  "Kouvolan JS",
  "Lahden JS",
  "Meido-Kan, H:ki",
  "Nokian Judo",
  "Orimattilan JS",
  "Oulun JK",
  "Seinäjoen JS",
  "Shinrai, Pirkkala",
  "Tampereen Judo",
  "Tikkurilan Judokat",
  "Turun Judoseura",
  "Vantaan Jukara",
];

const LAHTI = "lahden-marraskuun-judo-2026";
const VANTAA = "vantaan-kesajudo-2027";

/** [competition, category code, weight class, first name, last name, club] */
export const longNames: [string, string, string, string, string, string][] = [
  [LAHTI, "M", "-60", "Maximilian-Alexander", "Kuusikoski-Hämäläinen", "Hyvinkään Judoseura"],
  [LAHTI, "T15", "-44", "Wilhelmiina-Katariina", "Uusitalo-Kuusikallio", "Hämeenlinnan JS"],
  [
    LAHTI,
    "P15",
    "-46",
    "Venkatasubramanian",
    "Ratnasingamoorthy",
    "Gladiator Turku Judo-Samboseura",
  ],
  [LAHTI, "N", "-57", "Anna-Sofia", "Järvenpää-Lindqvist", "Vantaan Jukara"],
  [LAHTI, "P11", "-30", "Kristian-Valdemar", "Vanhanen-Rautiainen", "Kirkkonummen JS"],
  [
    VANTAA,
    "M",
    "-81",
    "Juhani-Aleksanteri",
    "Korkeakoski-Pitkäranta",
    "Gladiator Turku Judo-Samboseura",
  ],
  [VANTAA, "N", "-63", "Aurora-Josefiina", "Niemelä-Vainionpää", "Lempäälän Syokonkan Judo"],
  [VANTAA, "P15", "-55", "Benjamin-Oliver", "Ahlström-Myllykoski", "Loimaan Kamppailu-Urheilijat"],
  [VANTAA, "P13", "-42", "Konsta-Aleksanteri", "Pöyhönen-Hiltunen", "Nokian Judo"],
  [VANTAA, "T15", "-44", "Lakshmipriya", "Balasubramaniyan", "Gladiator Turku Judo-Samboseura"],
];

/** When the first generated entry of a competition was made; the next ones follow hourly. */
const registrationStarts: Record<string, string> = {
  [LAHTI]: "2026-10-01",
  "tampereen-talvijudo-2026": "2026-11-01",
  "rovaniemen-joulujudo-2026": "2026-10-01",
  "pohjoisen-judokisat-2027": "2026-10-01",
  "savon-judo-2026": "2026-09-01",
  [VANTAA]: "2026-11-01",
  "aurajoen-judo-open-2027": "2026-11-01",
  "porvoon-jokijudo-2027": "2026-11-01",
};

/** Ages in the competition year, and the grades of that age (null: not recorded). */
const ages: Record<string, [number, number]> = {
  M: [22, 34],
  N: [22, 34],
  M21: [18, 20],
  N21: [18, 20],
  P18: [15, 17],
  T18: [15, 17],
  P15: [13, 14],
  T15: [13, 14],
  P13: [11, 12],
  T13: [11, 12],
  P11: [9, 10],
  T11: [9, 10],
};

function gradesAt(age: number): string[] {
  if (age <= 10) return words("kyu6 kyu5");
  if (age <= 12) return words("kyu5 kyu4 kyu3");
  if (age <= 14) return words("kyu4 kyu3 kyu2");
  if (age <= 17) return words("kyu3 kyu2 kyu1");
  return words("kyu2 kyu1 dan1 dan1 dan2 dan3");
}

/** Kaisa Nieminen, the Administrator who enters these as staff (§1, §2.7). */
const ENTERED_BY_PERSON = "0193a5c0-0000-7000-8000-000000004008";

// Below the IDs that tests give their own rows (999999), above the hand-written ones.
const rowId = (base: number, n: number) =>
  `0193a5c0-0000-7000-8000-${String(base + n).padStart(12, "0")}`;

const email = (first: string, last: string) =>
  `${first}.${last}@example.com`.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

function item<T>(list: readonly T[], index: number): T {
  const value = list[index % list.length];
  if (value === undefined) throw new Error("Nothing to generate seed data from");
  return value;
}

/** The competition for trying the results (sample-data.md §2.8). Its results are imported. */
export const demoCompetition = "turun-syysjudo-2026";

/**
 * Who competed there: numbers of the generated competitors below, from and to. They are those that
 * the trial run of seed/judoshiai has results for, and Oona Pihlajamaa (128) in the place of Aino
 * Koskinen, whose whole record is in §6.
 */
const demoEntrants: readonly (readonly [number, number])[] = [
  [128, 128],
  [647, 704],
  [706, 707],
  [709, 710],
  [712, 713],
  [715, 716],
  [718, 719],
  [721, 721],
  [727, 727],
  [729, 729],
  [731, 752],
  [759, 761],
  [763, 764],
  [766, 767],
];
/** Added to a competitor's number for their second entry. */
const DEMO_OFFSET = 50_000;

/** The entry of each demo entrant: as their other one, in the same category of the demo. */
function demoEntries(
  { competitions, categories }: Record<"competitions" | "categories", SeedRow[]>,
  entries: readonly SeedRow[],
  participants: readonly SeedRow[],
): { entries: SeedRow[]; participants: SeedRow[] } {
  const demo = competitions.find((row) => row["slug"] === demoCompetition);
  if (!demo) return { entries: [], participants: [] };
  const codes = new Map(categories.map((row) => [row["id"], row["code"]]));
  const inDemo = new Map(
    categories
      .filter((row) => row["competition_id"] === demo["id"])
      .map((row) => [row["code"], row["id"]]),
  );
  const numbers = demoEntrants.flatMap(([from, to]) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index),
  );
  const rows = numbers.map((n, index) => {
    const [entry, participant] = [entries[n - 1], participants[n - 1]];
    const category = inDemo.get(codes.get(entry?.["category_id"] ?? null) ?? null);
    if (!entry || !participant || category === undefined) {
      throw new Error("A demo entrant is not generated");
    }
    const at = new Date(Date.parse("2026-08-01T06:00:00Z") + index * 3_600_000)
      .toISOString()
      .replace(".000Z", "Z");
    const times = { created_at: at, updated_at: at };
    const id = rowId(200_000 + DEMO_OFFSET, n);
    return {
      entry: { ...entry, id, competition_id: demo["id"] ?? null, category_id: category, ...times },
      participant: {
        ...participant,
        id: rowId(300_000 + DEMO_OFFSET, n),
        entry_id: id,
        ...times,
      },
    };
  });
  return {
    entries: rows.map((row) => row.entry),
    participants: rows.map((row) => row.participant),
  };
}

/** The rows of the competitors that the hand-written seed files count but don't list. */
export function generateEntries(files: SeedFile[]): SeedFile[] {
  const rowsOf = (table: string): SeedRow[] =>
    files.filter((file) => file.table === table).flatMap((file) => file.rows);
  const byId = (rows: SeedRow[]) => new Map(rows.map((row) => [row["id"], row]));

  const competitions = byId(rowsOf("competitions"));
  const clubs = new Map(rowsOf("clubs").map((row) => [row["display_name"], row["id"]]));
  const weights = rowsOf("category_weight_classes");
  const registered = new Map<unknown, number>();
  for (const entry of rowsOf("entries")) {
    if (entry["status"] !== "registered") continue;
    registered.set(entry["category_id"], (registered.get(entry["category_id"]) ?? 0) + 1);
  }
  const enteredBy = rowsOf("accounts").find((row) => row["person_id"] === ENTERED_BY_PERSON)?.[
    "id"
  ];

  const persons: SeedRow[] = [];
  const entries: SeedRow[] = [];
  const participants: SeedRow[] = [];
  const named = { men: 0, women: 0 };
  const inCompetition = new Map<string, number>();

  // By competition and position, so the order doesn't depend on the order of the files' rows.
  const categories = rowsOf("categories").sort(
    (a, b) =>
      String(a["competition_id"]).localeCompare(String(b["competition_id"])) ||
      Number(a["position"]) - Number(b["position"]),
  );
  for (const category of categories) {
    if (competitions.get(category["competition_id"])?.["slug"] === demoCompetition) continue;
    const missing = Number(category["registered_count"]) - (registered.get(category["id"]) ?? 0);
    if (missing <= 0) continue;
    const competition = competitions.get(category["competition_id"]);
    const slug = String(competition?.["slug"]);
    const start = registrationStarts[slug];
    const code = String(category["code"]);
    const range = ages[code];
    const labels = weights
      .filter((row) => row["category_id"] === category["id"])
      .map((row) => String(row["label"]));
    if (!competition || !start || !range || enteredBy === undefined) {
      throw new Error(`Can't generate entries for ${slug} ${code}`);
    }
    const gender = category["gender"] === "women" ? "women" : "men";
    const long = longNames.filter((row) => row[0] === slug && row[1] === code);
    for (let index = 0; index < missing; index++) {
      const n = persons.length + 1;
      let [, , weight, first, last, club] = long[index] ?? [];
      if (first === undefined || last === undefined) {
        // A different pair for every k below firstNames × surnames.
        const k = named[gender]++;
        const list = firstNames[gender];
        if (k >= list.length * surnames.length) throw new Error("Out of generated names");
        first = item(list, k);
        last = item(surnames, Math.floor(k / list.length) + 7 * (k % list.length));
        weight = item(labels, index * 3 + Number(category["position"]));
        club = item(clubNames, n * 7);
      }
      const clubId = clubs.get(club);
      if (clubId === undefined) throw new Error("A generated entry's club is not seeded");
      const age = range[0] + (n % (range[1] - range[0] + 1));
      const year = Number(String(competition["starts_on"]).slice(0, 4)) - age;
      const two = (value: number) => String(value).padStart(2, "0");
      const grade = n % 17 === 0 ? null : item(gradesAt(age), n);
      const sequence = inCompetition.get(slug) ?? 0;
      inCompetition.set(slug, sequence + 1);
      const at = new Date(Date.parse(`${start}T06:00:00Z`) + sequence * 3_600_000)
        .toISOString()
        .replace(".000Z", "Z");

      persons.push({
        id: rowId(100_000, n),
        first_name: first,
        last_name: last,
        date_of_birth: `${String(year)}-${two(1 + ((n * 5) % 12))}-${two(1 + ((n * 11) % 28))}`,
        gender: gender === "women" ? "woman" : "man",
        judo_grade: grade,
      });
      entries.push({
        id: rowId(200_000, n),
        competition_id: category["competition_id"] ?? null,
        category_id: category["id"] ?? null,
        weight_class: weight ?? null,
        status: "registered",
        club_id: clubId,
        contact_email: email(first, last),
        registered_by_account_id: enteredBy,
        registered_via: "staff",
        created_at: at,
        updated_at: at,
      });
      participants.push({
        id: rowId(300_000, n),
        entry_id: rowId(200_000, n),
        person_id: rowId(100_000, n),
        position: 1,
        club_id_snapshot: clubId,
        grade_snapshot: grade,
        license_status: "valid",
        created_at: at,
        updated_at: at,
      });
    }
  }

  const demo = demoEntries(
    { competitions: rowsOf("competitions"), categories },
    entries,
    participants,
  );
  const source = "specs/sample-data.md §2.7, §2.8";
  return [
    { file: "generated-persons", source, table: "persons", rows: persons },
    { file: "generated-entries", source, table: "entries", rows: [...entries, ...demo.entries] },
    {
      file: "generated-entry-participants",
      source,
      table: "entry_participants",
      rows: [...participants, ...demo.participants],
    },
  ].filter(({ rows }) => rows.length > 0);
}
