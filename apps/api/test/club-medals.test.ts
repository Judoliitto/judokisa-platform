// The medal table by club (features/results-interface.md BR-RES-028).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clubMedals, type MedalFact } from "../src/results/club-medals.ts";

// Clubs of sample-data.md.
const medal = (position: number, club: string | null, entryClub: string | null = null) =>
  ({ position, club, entryClub }) satisfies MedalFact;

describe("AC-RES-023: medal table by club", () => {
  it("AC-RES-023: clubs that share 3rd both get a bronze, and equal clubs share a rank", () => {
    assert.deepEqual(clubMedals([medal(3, "Oulun JK"), medal(3, "Espoon JK")]), [
      { rank: 1, name: "Espoon JK", gold: 0, silver: 0, bronze: 1 },
      { rank: 1, name: "Oulun JK", gold: 0, silver: 0, bronze: 1 },
    ]);
  });

  it("AC-RES-023: gold before silver before bronze, and a rank is skipped after a shared one", () => {
    const table = clubMedals([
      medal(3, "Tampereen Judo"),
      medal(3, "Tampereen Judo"),
      medal(2, "Lahden JS"),
      medal(1, "Oulun JK"),
      medal(1, "Espoon JK"),
    ]);
    assert.deepEqual(
      table.map((one) => [one.rank, one.name]),
      [
        [1, "Espoon JK"],
        [1, "Oulun JK"],
        [3, "Lahden JS"],
        [4, "Tampereen Judo"],
      ],
    );
  });

  it("BR-RES-028: case and spacing don't make another club, and the register's spelling wins", () => {
    const [club, ...others] = clubMedals([
      medal(1, "OULUN  JK"),
      medal(2, " oulun jk "),
      medal(3, "Muu nimi", "Oulun JK"),
    ]);
    assert.deepEqual(club, { rank: 1, name: "Oulun JK", gold: 1, silver: 1, bronze: 1 });
    assert.deepEqual(others, []);
  });

  it("BR-RES-028: only places 1–3 with a club name count", () => {
    assert.deepEqual(clubMedals([medal(5, "Oulun JK"), medal(1, null), medal(1, "  ")]), []);
  });
});
