// The medal table by club (features/results-interface.md BR-RES-028). Pure functions.

/** One placement among the first three, with what is known of the club. */
export interface MedalFact {
  readonly position: number;
  /** The club of a linked competitor's entry, from the club register. */
  readonly entryClub: string | null;
  /** The club name as received. */
  readonly club: string | null;
}

export interface ClubMedals {
  /** Shared by clubs with the same numbers; the next rank is skipped. */
  readonly rank: number;
  readonly name: string;
  readonly gold: number;
  readonly silver: number;
  readonly bronze: number;
}

const collator = new Intl.Collator("fi");

const tidy = (name: string | null) => name?.normalize("NFC").trim().replace(/\s+/g, " ") ?? "";

/**
 * Names that differ only in case or spacing are one club, shown as the register writes it, or else
 * as most often received. A placement without any club name is in no club's row.
 */
export function clubMedals(facts: readonly MedalFact[]): ClubMedals[] {
  const clubs = new Map<
    string,
    { medals: [number, number, number]; register: string | null; spellings: Map<string, number> }
  >();
  for (const fact of facts) {
    const register = tidy(fact.entryClub) || null;
    const name = register ?? tidy(fact.club);
    if (name === "" || fact.position < 1 || fact.position > 3) continue;
    const key = name.toLocaleLowerCase("fi");
    const club = clubs.get(key) ?? {
      medals: [0, 0, 0],
      register: null,
      spellings: new Map<string, number>(),
    };
    club.medals[(fact.position - 1) as 0 | 1 | 2] += 1;
    club.register ??= register;
    club.spellings.set(name, (club.spellings.get(name) ?? 0) + 1);
    clubs.set(key, club);
  }

  const rows = [...clubs.values()].map(
    ({ medals: [gold, silver, bronze], register, spellings }) => {
      const [received = ""] = [...spellings]
        .sort(([a, many], [b, few]) => few - many || collator.compare(a, b))
        .map(([spelling]) => spelling);
      return { name: register ?? received, gold, silver, bronze };
    },
  );
  const byMedals = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze;
  rows.sort((a, b) => byMedals(a, b) || collator.compare(a.name, b.name));

  let rank = 0;
  return rows.map((row, index) => {
    const before = rows[index - 1];
    if (!before || byMedals(before, row) !== 0) rank = index + 1;
    return { rank, ...row };
  });
}
