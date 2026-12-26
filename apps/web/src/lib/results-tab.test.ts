import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tabLinks } from "./competition.ts";
import {
  ALL,
  OTHER,
  categoryGroups,
  classTitle,
  isSearch,
  medalPlacements,
  searchResults,
  selectedGroup,
  type ListedClass,
} from "./results-tab.ts";

// People and clubs from sample-data.md.
const person = (name: string, club: string, position: number) => ({ name, club, position });

function listed(
  name: string,
  code: string | null,
  weightClass: string | null,
  people: ReturnType<typeof person>[],
  competitorCount = people.length,
): ListedClass {
  return {
    key: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    category: code === null ? null : { code, name: { fi: `${code} sarja`, en: null } },
    weightClass,
    status: "finished",
    competitorCount,
    competitors: people.map((one, index) => ({
      ref: `c${String(index + 1)}`,
      name: one.name,
      club: one.club,
    })),
    placements: people.map((one, index) => ({
      position: one.position,
      ref: `c${String(index + 1)}`,
    })),
  };
}

const classes = [
  listed("P15 -50", "P15", "-50", [person("Jesse Suolahti", "Espoon JK", 1)], 7),
  listed(
    "T18 -57",
    "T18",
    "-57",
    [
      person("Aino Koskinen", "Seinäjoen JS", 1),
      person("Ronja Saarinen", "Oulun JK", 2),
      person("Nelli Rantakallio", "Oulun JK", 3),
      person("Pinja Kallio", "Tampereen Judo", 3),
      person("Matilda Karhulampi", "Judo-Kan, Espoo", 5),
    ],
    8,
  ),
  listed("P11 -25/36", null, null, [person("Milja Mäntyharju", "Oulun JK", 1)]),
];

describe("AC-RES-001 — Placements of every class", () => {
  it("AC-RES-001: a card shows places 1–3, both thirds included, and no fifth", () => {
    const [, t18] = classes;
    assert.ok(t18);
    assert.deepEqual(
      medalPlacements(t18).map(({ position }) => position),
      [1, 2, 3, 3],
    );
  });

  it("AC-RES-001: every class is in one category group, in the received order", () => {
    const groups = categoryGroups(classes);
    assert.deepEqual(
      groups.map((group) => [group.key, group.classes.length]),
      [
        ["P15", 1],
        ["T18", 1],
        [OTHER, 1],
      ],
    );
    assert.equal(selectedGroup(groups, "T18"), "T18");
    assert.equal(selectedGroup(groups, ALL), ALL);
  });

  it("BR-CMP-005: all classes are chosen unless the address names a category", () => {
    const groups = categoryGroups(classes);
    for (const param of [null, "", "M", ALL]) assert.equal(selectedGroup(groups, param), ALL);
    assert.equal(selectedGroup(groups, OTHER), OTHER);
  });

  it("AC-RES-001: the tab is listed when the API lists it", () => {
    const links = tabLinks(
      { slug: "savon-judo-2026", tabs: ["overview", "results"] },
      "fi",
      "results",
    );
    assert.deepEqual(links[1], {
      tab: "results",
      href: "/kilpailut/savon-judo-2026/tulokset",
      current: true,
    });
  });
});

describe("AC-RES-017 — A class that Judokisa doesn't know", () => {
  it("AC-RES-017: it keeps the name as received", () => {
    const joined = classes[2];
    assert.ok(joined);
    assert.equal(classTitle(joined, "avoin"), "P11 -25/36");
  });

  it("titles a known class by its category and weight class", () => {
    const category = { code: "M", name: { fi: "Miehet", en: null } };
    const title = (weightClass: string | null) =>
      classTitle({ name: "x", category, weightClass }, "avoin");
    assert.equal(title("-60"), "M −60 kg");
    assert.equal(title("+100"), "M +100 kg");
    assert.equal(title("open"), "M avoin");
    assert.equal(title(null), "M");
  });
});

describe("the search of the Tulokset tab (BR-RES-002)", () => {
  const search = (query: string) => searchResults(classes, query, "avoin");

  it("starts at two characters", () => {
    assert.equal(isSearch(" a "), false);
    assert.equal(isSearch("ai"), true);
  });

  it("finds a competitor by the starts of their names, in any order, at any place", () => {
    assert.deepEqual(
      search("kosk ai").competitors.map(({ position, listed: one }) => [position, one.name]),
      [[1, "T18 -57"]],
    );
    assert.equal(search("Matilda").competitors[0]?.position, 5);
    assert.equal(search("oskinen").competitors.length, 0);
  });

  it("lists a club's competitors by place, across classes", () => {
    const [club, ...others] = search("Oulun JK").clubs;
    assert.equal(others.length, 0);
    assert.deepEqual(
      club?.found.map(({ position, listed: one }) => [position, one.name]),
      [
        [1, "P11 -25/36"],
        [2, "T18 -57"],
        [3, "T18 -57"],
      ],
    );
    assert.equal(search("kan").clubs[0]?.club, "Judo-Kan, Espoo");
  });

  it("finds classes by code, weight and name", () => {
    const names = (query: string) => search(query).classes.map((one) => one.name);
    assert.deepEqual(names("P15"), ["P15 -50"]);
    assert.deepEqual(names("t18 −57"), ["T18 -57"]);
    assert.deepEqual(names("T18-57"), ["T18 -57"]);
    assert.deepEqual(names("T18 sarja"), ["T18 -57"]);
    assert.deepEqual(names("Virtahepo"), []);
  });

  it("finds someone without a place, after the placed ones", () => {
    const one = listed("P13 -42", "P13", "-42", [person("Eino Hiekkaniemi", "Oulun JK", 1)], 2);
    one.competitors.push({ ref: "c2", name: "Aino Koskinen", club: "Oulun JK" });
    const places = (query: string) =>
      searchResults([...classes, one], query, "avoin").competitors.map((hit) => [
        hit.position,
        hit.listed.name,
      ]);
    assert.deepEqual(places("aino kosk"), [
      [1, "T18 -57"],
      [null, "P13 -42"],
    ]);
    const club = searchResults([one], "Oulun JK", "avoin").clubs[0];
    assert.deepEqual(
      club?.found.map((hit) => [hit.position, hit.ref]),
      [
        [1, "c1"],
        [null, "c2"],
      ],
    );
    assert.deepEqual(medalPlacements(one), [{ position: 1, ref: "c1" }]);
  });

  it("handles 66 classes and 600 competitors", () => {
    const many = Array.from({ length: 66 }, (_, index) =>
      listed(
        `P15 -${String(index)}`,
        `S${String(index % 12)}`,
        `-${String(index)}`,
        Array.from({ length: 9 }, (__, at) => person(`Aino Koskinen`, "Seinäjoen JS", at + 1)),
      ),
    );
    assert.equal(categoryGroups(many).length, 12);
    assert.equal(searchResults(many, "koskinen", "avoin").competitors.length, 594);
  });
});
