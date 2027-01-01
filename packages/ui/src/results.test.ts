import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClassResultsData, ResultsLabels } from "./results/index.ts";
import { contenders, mainBracket, matchMap } from "./results/logic.ts";
import type { ResultsMatch } from "./results/types.ts";
import {
  assertAccessible,
  cleanup,
  h,
  render,
  screen,
  ui,
  user,
  waitFor,
  within,
} from "./test/dom.ts";
import {
  EN,
  FI,
  ippon,
  walkover,
  yuko,
  match,
  P11_50,
  P15_50,
  standingsPoints,
  T13_40,
  T15_36,
  T18_57,
} from "./test/results-fixtures.ts";

/** The value, which a test expects to be there. */
function must<T>(value: T | null | undefined): T {
  assert.ok(value !== null && value !== undefined);
  return value;
}

const show = (results: ClassResultsData, labels: ResultsLabels = FI) =>
  render(
    h(
      "main",
      null,
      h("h1", null, results.name),
      h(ui.ClassResults, {
        results,
        labels,
        standingsPoints,
        competitorHref: (id: string) => `/kilpailijat/${id}`,
      }),
    ),
  );

/** Before a choice a knock-out has both views in the page, so a test chooses one. */
const choose = async (name: string) => {
  await user().click(screen.getByRole("button", { name }));
};
const placementList = () =>
  within(must(screen.getByRole("heading", { name: "Sijoitukset" }).closest("section")));
const names = (elements: HTMLElement[]) => elements.map((one) => one.getAttribute("aria-label"));
const region = (name: string) => within(screen.getByRole("region", { name }));
const rowsOf = (name: string) =>
  region(name)
    .getAllByRole("row")
    .slice(1)
    .map((tableRow) => within(tableRow).getByRole("rowheader").textContent);

describe("ViewNav", () => {
  it("is a named navigation of links that marks the current view", async () => {
    render(
      h(ui.ViewNav, {
        label: "Tulosten näkymä",
        items: [
          { href: "/tulokset", label: "Sarjat", current: true },
          { href: "/tulokset?nakyma=mitalit", label: "Mitalitaulukko" },
        ],
      }),
    );
    const views = within(screen.getByRole("navigation", { name: "Tulosten näkymä" }));
    const [classes, medals] = views.getAllByRole("link");
    assert.equal(must(classes).getAttribute("aria-current"), "page");
    assert.equal(must(medals).getAttribute("aria-current"), null);
    assert.equal(must(medals).getAttribute("href"), "/tulokset?nakyma=mitalit");
    await assertAccessible();
  });
});

describe("ClassCard", () => {
  it("without placements is one heading with the status before the details", () => {
    render(
      h(ui.ClassCard, {
        title: "P15 −38 kg",
        href: "/tulokset/p15-38",
        details: "7 kilpailijaa",
        status: "Kesken",
        headingLevel: 3,
      }),
    );
    const card = screen.getByRole("article");
    assert.equal(card.childElementCount, 1);
    const heading = within(card).getByRole("heading", { level: 3 });
    assert.equal(heading.textContent, "P15 −38 kg Kesken · 7 kilpailijaa");
  });
});

describe("Results: every class", () => {
  for (const results of [T18_57, P15_50, T15_36, P11_50, T13_40]) {
    for (const [language, labels] of [
      ["fi", FI],
      ["en", EN],
    ] as const) {
      it(`BR-RES-013: ${results.name} has no accessibility violations (${language})`, async () => {
        show(results, labels);
        await assertAccessible();
      });
    }
  }

  it("BR-RES-013: each match gives its number, round, names, colours, winner and score as text", async () => {
    show(T18_57);
    await choose("Kaavio");
    const final = screen.getByRole("article", { name: "Ottelu 11, Finaali" });
    assert.match(
      final.textContent,
      /Sininen: Aino Koskinen.*Voittaja.*Valkoinen: Ronja Saarinen.*Ippon · 1:57/,
    );
    assert.ok(screen.getByText("Sininen judopuku"));
    assert.ok(screen.getByText("Valkoinen judopuku"));
  });

  it("BR-RES-003: a match shows both full scores and penalties, and no score after a walkover", () => {
    show({
      ...T13_40,
      matches: [match(1, "c1", "c2", yuko("blue", 10)), match(2, "c1", "c2", walkover("blue"))],
    });
    const text = (number: number) =>
      document.querySelector(`[data-match="${String(number)}"]`)?.textContent ?? "";
    assert.match(text(1), /001.*1 Yuko.*Voittaja.*S1.*000.*0 Yuko, 1 Shido/);
    assert.doesNotMatch(text(2), /000|0 Ippon/);
  });

  it("BR-RES-013: a match opens from the keyboard and focus returns to it", async () => {
    show(T18_57);
    await choose("Kaavio");
    const keyboard = user();
    const button = within(screen.getByRole("article", { name: "Ottelu 4, Puolivälierä" }));
    const opener = button.getByRole("button", { name: /Näytä ottelun tiedot/ });
    opener.focus();
    await keyboard.keyboard("{Enter}");
    const dialog = within(await screen.findByRole("dialog", { name: "Ottelu 4, Puolivälierä" }));
    assert.equal(dialog.getAllByRole("columnheader").length, 5);
    assert.ok(dialog.getByText("jatkoaika"));
    assert.ok(dialog.getByText("1:11"));
    await assertAccessible();
    await keyboard.keyboard("{Escape}");
    assert.ok(screen.queryByRole("dialog") === null);
    await waitFor(() => {
      assert.ok(document.activeElement === opener, "focus returns to the match");
    });
  });

  it("links only a name that has a public page", () => {
    show(T13_40);
    const list = placementList();
    assert.equal(
      list.getByRole("link", { name: "Eeva Tervaoja" }).getAttribute("href"),
      "/kilpailijat/p-c1",
    );
    const unlinked = { ref: "c2", name: "Lotta Vesakoski", club: "Judo-Kan, Espoo" };
    cleanup();
    show({ ...T13_40, competitors: [must(T13_40.competitors[0]), unlinked] });
    assert.ok(screen.queryByRole("link", { name: "Lotta Vesakoski" }) === null);
    assert.ok(screen.getAllByText("Lotta Vesakoski").length);
  });

  it("gives every medal its place number, shared places included", () => {
    show(T18_57);
    const medals = screen.getAllByRole("img").map((medal) => medal.textContent);
    assert.deepEqual(medals, ["1", "2", "3", "3", "5", "5", "7", "7"]);
    assert.equal(screen.getAllByRole("img", { name: "3. sija" }).length, 2);
  });
});

describe("Results: knock-out", () => {
  it("BR-RES-008: draws the rounds, then the repechage as a bracket to each bronze match", async () => {
    show(T18_57);
    await choose("Kaavio");
    assert.deepEqual(names(region(FI.bracket).getAllByRole("article")), [
      "Ottelu 1, Puolivälierä",
      "Ottelu 2, Puolivälierä",
      "Ottelu 5, Välierä",
      "Ottelu 3, Puolivälierä",
      "Ottelu 4, Puolivälierä",
      "Ottelu 6, Välierä",
      "Ottelu 11, Finaali",
    ]);
    assert.deepEqual(names(region("Keräily, 1. pronssiottelu").getAllByRole("article")), [
      "Ottelu 7, Keräily",
      "Ottelu 9, Pronssiottelu",
    ]);
    assert.deepEqual(names(region("Keräily, 2. pronssiottelu").getAllByRole("article")), [
      "Ottelu 8, Keräily",
      "Ottelu 10, Pronssiottelu",
    ]);
  });

  it("BR-RES-008: draws a repechage with byes as brackets, each round named", async () => {
    // Two repechage rounds: in the first, both matches are byes.
    show({
      ...T18_57,
      matches: [
        ...T18_57.matches,
        { ...match(12, "c4", null), status: "finished", isBye: true },
        { ...match(13, "c6", null), status: "finished", isBye: true },
      ],
      structure: {
        ...T18_57.structure,
        repechage: [{ matches: [12, 13] }, { matches: [7, 8] }],
      },
    });
    await choose("Kaavio");
    for (const bronze of [1, 2]) {
      const bracket = region(`Keräily, ${String(bronze)}. pronssiottelu`);
      assert.deepEqual(names(bracket.getAllByRole("article")), [
        `Ottelu ${String(6 + bronze)}, Keräily, 2. kierros`,
        `Ottelu ${String(8 + bronze)}, Pronssiottelu`,
      ]);
      assert.match(
        bracket.getByText("suoraan jatkoon").textContent,
        /^Keräily, 1\. kierros: .+suoraan jatkoon$/,
      );
    }
    await choose("Kierroksittain");
    await choose("Keräily");
    assert.ok(screen.getByRole("heading", { name: "Keräily, 1. kierros" }));
    assert.ok(screen.getByText("Suoraan jatkoon: 2 kilpailijaa"));
    assert.equal(screen.getAllByRole("article").length, 2);
    await assertAccessible();
  });

  it("BR-RES-008: lists the repechage by round, bronze last, when it forms no bracket", async () => {
    show({
      ...T18_57,
      structure: { ...T18_57.structure, repechage: [{ matches: [8, 7] }], bronze: [9] },
    });
    await choose("Kaavio");
    assert.ok(screen.queryByRole("region", { name: /pronssiottelu/ }) === null);
    const list = must(
      screen.getByRole("heading", { name: "Keräily ja pronssiottelut" }).parentElement,
    );
    assert.deepEqual(
      within(list)
        .getAllByRole("heading", { level: 4 })
        .map((heading) => heading.textContent),
      ["Keräily", "Pronssiottelu"],
    );
    assert.deepEqual(
      within(list)
        .getAllByRole("article")
        .map((one) => one.getAttribute("data-match")),
      ["7", "8", "9"],
    );
  });

  it("BR-RES-008: marks a bye in the chart and round by round", async () => {
    show(P15_50);
    await choose("Kaavio");
    assert.equal(
      region(FI.bracket).getByText("suoraan jatkoon").textContent,
      "Puolivälierä: Oskari Tervaojasuoraan jatkoon",
    );
    await choose("Kierroksittain");
    await choose("Puolivälierät");
    assert.ok(screen.getByText("Suoraan jatkoon: 1 kilpailija"));
    assert.ok(screen.queryByRole("article", { name: "Ottelu 1, Puolivälierä" }) === null);
  });

  it("starts round by round at the medal matches, and leads on to a winner's next match", async () => {
    show(T18_57);
    await choose("Kierroksittain");
    assert.deepEqual(names(screen.getAllByRole("article")), [
      "Ottelu 11, Finaali",
      "Ottelu 9, Pronssiottelu",
      "Ottelu 10, Pronssiottelu",
    ]);
    await choose("Puolivälierät");
    await user().click(
      must(screen.getAllByRole("button", { name: "Voittaja: ottelu 5, välierä" })[0]),
    );
    const semiFinal = screen.getByRole("article", { name: "Ottelu 5, Välierä" });
    assert.ok(document.activeElement === semiFinal);
    assert.ok(semiFinal.classList.contains("focus-ring"));
    // The ring goes when the focus moves on, also to a button in the same card.
    await user().tab();
    assert.ok(semiFinal.contains(document.activeElement));
    assert.ok(!semiFinal.classList.contains("focus-ring"));
  });

  it("gives an arrow to who fought on, and none after a competitor's last match", async () => {
    show(T18_57);
    await choose("Kierroksittain");
    const arrows = (name: string) =>
      names(
        within(screen.getByRole("article", { name })).queryAllByRole("button", {
          name: /^(Voittaja|Häviäjä): ottelu/,
        }),
      );
    assert.deepEqual(arrows("Ottelu 11, Finaali"), []);
    assert.deepEqual(arrows("Ottelu 9, Pronssiottelu"), []);
    await choose("Puolivälierät");
    assert.deepEqual(arrows("Ottelu 1, Puolivälierä").toSorted(), [
      "Häviäjä: ottelu 7, keräily",
      "Voittaja: ottelu 5, välierä",
    ]);
    await choose("Keräily");
    assert.deepEqual(arrows("Ottelu 7, Keräily"), ["Voittaja: ottelu 9, pronssiottelu"]);
  });
});

describe("Results: who can still win a bracket", () => {
  /** A class as it was when only these matches had been fought. */
  const inside = (results: ClassResultsData, fought: (match: ResultsMatch) => boolean) => {
    const matches = results.matches.map((one) =>
      fought(one) || one.isBye ? one : { ...one, winner: null, status: "scheduled" as const },
    );
    return [...contenders(mainBracket(results.structure, matchMap(matches)))].toSorted();
  };

  it("is nobody before the first match", () => {
    assert.deepEqual(
      inside(T18_57, () => false),
      [],
    );
  });

  it("is every quarter-final winner before the semi-finals", () => {
    assert.deepEqual(
      inside(T18_57, ({ number }) => number <= 4),
      ["c1", "c3", "c5", "c8"],
    );
  });

  it("is a finalist and the other two semi-finalists after one semi-final", () => {
    assert.deepEqual(
      inside(T18_57, ({ number }) => number <= 5),
      ["c1", "c5", "c8"],
    );
  });

  it("is both finalists before the final, and then only the winner", () => {
    assert.deepEqual(
      inside(T18_57, ({ number }) => number < 11),
      ["c1", "c5"],
    );
    assert.deepEqual(
      inside(T18_57, () => true),
      ["c1"],
    );
  });

  it("counts who had a bye", () => {
    const bye = must(P15_50.matches.find((one) => one.isBye));
    assert.ok(inside(P15_50, () => false).includes(must(bye.blue ?? bye.white)));
  });
});

describe("Results: pools", () => {
  it("BR-RES-009: shows who beat whom in standings points, in the order received", () => {
    show(T15_36);
    assert.deepEqual(rowsOf("Pooli A, taulukko"), [
      "Oona VuorensolaLahden JS",
      "Vilma KaislarantaJoen Yawara, Joensuu",
      "Enni KuusimäkiHämeenlinnan JS",
      "Unna KoivurantaJyväskylä Jigotai",
    ]);
    const first = must(region("Pooli A, taulukko").getAllByRole("row")[1]);
    assert.deepEqual(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
      [
        "1.",
        "–",
        "00 sijoituspistettä, voitto",
        "100100 sijoituspistettä, voitto",
        "100100 sijoituspistettä, voitto",
        "3",
        "200",
      ],
    );
    assert.ok(screen.queryByText(FI.orderFromSource) === null);
  });

  it("BR-RES-009: keeps an order that wins and points don't give, and says so", () => {
    const pool = must(must(T15_36.structure.pools)[0]);
    const rows = [must(pool.rows[1]), must(pool.rows[0]), ...pool.rows.slice(2)];
    show({ ...T15_36, structure: { kind: "pool", pools: [{ ...pool, rows }] } });
    assert.match(must(rowsOf("Pooli A, taulukko")[0]), /^Vilma/);
    assert.ok(screen.getByText(FI.orderFromSource));
  });

  /** The pool with its first rows changed to these wins and points. */
  const withStandings = (standings: { wins: number; points: number | null }[]) => {
    const pool = must(must(T15_36.structure.pools)[0]);
    const rows = pool.rows.map((one, index) => ({ ...one, ...standings[index] }));
    show({ ...T15_36, structure: { kind: "pool", pools: [{ ...pool, rows }] } });
  };

  it("BR-RES-009: doesn't separate by unknown points the one above from two who are equal", () => {
    withStandings([
      { wins: 2, points: null },
      { wins: 2, points: 10 },
      { wins: 2, points: 10 },
    ]);
    assert.ok(screen.getByText(FI.orderFromSource));
  });

  it("BR-RES-009: lets the match decide between two when the points of one are unknown", () => {
    withStandings([
      { wins: 3, points: 10 },
      { wins: 3, points: null },
    ]);
    assert.ok(screen.queryByText(FI.orderFromSource) === null);
  });

  it("BR-RES-009: counts unknown points as equal to every row with the same wins", () => {
    withStandings([
      { wins: 3, points: null },
      { wins: 3, points: 10 },
      { wins: 3, points: 5 },
    ]);
    assert.ok(screen.getByText(FI.orderFromSource));
  });

  it("BR-RES-002: shows a pool row without a received place, and reads that out", () => {
    const pool = must(must(T15_36.structure.pools)[0]);
    const rows = pool.rows.map((one, index) => (index === 3 ? { ...one, rank: null } : one));
    show({ ...T15_36, structure: { kind: "pool", pools: [{ ...pool, rows }] } });
    const last = must(region("Pooli A, taulukko").getAllByRole("row")[4]);
    const cell = must(within(last).getAllByRole("cell")[0]);
    assert.equal(cell.textContent, `–${FI.noRank}`);
    assert.equal(within(cell).getByText("–").getAttribute("aria-hidden"), "true");
    assert.ok(within(cell).getByText(FI.noRank));
  });

  it("BR-RES-009: marks the matches of one who withdrew as not counted", () => {
    const pool = must(must(T15_36.structure.pools)[0]);
    const rows = pool.rows.map((one) => (one.ref === "c2" ? { ...one, withdrew: true } : one));
    show({ ...T15_36, structure: { kind: "pool", pools: [{ ...pool, rows }] } });
    assert.equal(screen.getAllByText("Ei lasketa", { selector: "p" }).length, 3);
    const last = must(region("Pooli A, taulukko").getAllByRole("row")[4]);
    assert.match(last.textContent, /Keskeytti.*––$/);
  });

  it("BR-RES-010: shows both pools, who went on, shared ranks and that the order is calculated", () => {
    const [a, b] = must(P11_50.structure.pools);
    const second = must(b);
    const shared = second.rows.map((one) => ({ ...one, rank: 1 }));
    show({
      ...P11_50,
      structure: { ...P11_50.structure, pools: [must(a), { ...second, rows: shared }] },
    });
    for (const name of ["Pooli A, taulukko", "Pooli B, taulukko"]) {
      assert.equal(region(name).getAllByText("Jatkoon").length, 2);
    }
    assert.ok(screen.getByText(new RegExp(FI.orderCalculated)));
    assert.ok(screen.queryByText(FI.orderFromSource) === null);
    const ranks = region("Pooli B, taulukko")
      .getAllByRole("row")
      .slice(1)
      .map((tableRow) => must(within(tableRow).getAllByRole("cell")[0]).textContent);
    assert.deepEqual(ranks, ["1.", "1.", "1."]);
    assert.ok(screen.getByRole("heading", { name: "Jatko-ottelut" }));
  });
});

describe("Results: other draws and states", () => {
  it("BR-RES-011: lists the matches of an unknown structure in number order, with no bracket", () => {
    show({ ...T18_57, matches: T18_57.matches.toReversed(), structure: { kind: "unknown" } });
    assert.ok(screen.getByText(FI.unknownStructure));
    assert.deepEqual(
      screen.getAllByRole("article").map((one) => one.getAttribute("data-match")),
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"],
    );
    assert.ok(screen.queryByRole("button", { name: "Kaavio" }) === null);
  });

  it("BR-RES-011: never guesses a bracket from rounds that don't halve", () => {
    show({
      ...T18_57,
      structure: {
        kind: "knockout",
        rounds: [
          { name: "semi_final", matches: [5] },
          { name: "final", matches: [11] },
        ],
      },
    });
    assert.ok(screen.getByText(FI.unknownStructure));
  });

  it("BR-RES-012: shows 'other' by its reason, with no time for a walkover", () => {
    show({ ...P15_50, structure: { kind: "unknown" } });
    const text = (number: number) =>
      screen.getByRole("article", { name: `Ottelu ${String(number)}` }).textContent;
    assert.match(text(4), /Hansoku-make \(3 shidoa\) · 2:21/);
    assert.match(text(6), /Yuko · jatkoaika 0:52/);
    cleanup();
    show({ ...T18_57, structure: { kind: "unknown" } });
    assert.match(text(8), /Ott\. 8Luovutus$/);
    assert.doesNotMatch(text(8), /Muu/);
  });

  it("says who won a best of three and that the third was not needed", () => {
    show(T13_40);
    assert.ok(screen.getByText("Paras kolmesta: Eeva Tervaoja voitti 2–0"));
    assert.ok(screen.getByText("Kolmatta ottelua ei tarvittu."));
  });

  it("shows a match outside a bracket without a button, whatever its state", () => {
    show({
      ...T13_40,
      status: "in_progress",
      placements: [],
      matches: [
        match(1, "c1", "c2", ippon("blue", 10)),
        { ...match(2, "c1", "c2"), status: "in_progress" },
        match(3, null, null),
      ],
    });
    assert.ok(screen.getByText("Kesken"));
    const live = within(screen.getByRole("article", { name: "Ottelu 2" }));
    assert.ok(live.getByText("Käynnissä"));
    assert.ok(live.queryByRole("button") === null);
    // Its card shows the scores already; only the bracket's smaller card opens the details.
    const finished = within(screen.getByRole("article", { name: "Ottelu 1" }));
    assert.ok(finished.getByText("Ippon"));
    assert.ok(finished.queryByRole("button") === null);
    const next = within(screen.getByRole("article", { name: "Ottelu 3" }));
    assert.ok(next.getByText("Ei vielä oteltu"));
    assert.equal(next.getAllByText("Ei vielä tiedossa").length, 2);
  });

  it("doesn't promise a match that a finished class left unfought", () => {
    show({ ...T13_40, matches: [match(1, "c1", "c2", ippon("blue", 10)), match(2, "c1", "c2")] });
    const unfought = within(screen.getByRole("article", { name: "Ottelu 2" }));
    assert.ok(unfought.getByText("Ei oteltu"));
    assert.ok(screen.queryByText(/Ei vielä/) === null);
  });

  it("shows placements only without matches, and says when one competitor fought none", () => {
    show({ ...T18_57, matches: [] });
    assert.ok(screen.queryByRole("heading", { name: "Ottelut" }) === null);
    cleanup();
    show({
      ...T18_57,
      competitors: [must(T18_57.competitors[0])],
      placements: [],
      matches: [],
    });
    assert.ok(screen.getByText("Ei tuloksia."));
    assert.ok(screen.getByText(FI.singleCompetitor));
  });
});
