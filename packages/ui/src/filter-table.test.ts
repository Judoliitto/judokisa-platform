import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { useState } from "react";
import type { FilterTableProps } from "./FilterTable.tsx";
import { assertAccessible, fireEvent, h, render, screen, ui, user, within } from "./test/dom.ts";

interface Row {
  name: string;
  club: string;
  category: string;
  weight: string;
}

const ROWS: Row[] = [
  { name: "Lehtinen Eetu", club: "Vantaan Jukara", category: "P11", weight: "-30" },
  { name: "Lehtinen Iida", club: "Vantaan Jukara", category: "T15", weight: "-44" },
  { name: "Lindqvist Sofia", club: "Tampereen Judo", category: "T15", weight: "-48" },
];

const unique = (values: string[]) =>
  [...new Set(values)].sort().map((value) => ({ value, label: value }));
const compare = (key: keyof Row) => (a: Row, b: Row) => a[key].localeCompare(b[key], "fi");

const props: FilterTableProps<Row> = {
  caption: "Kilpailijat",
  rows: ROWS,
  rowKey: (row) => row.name,
  columns: [
    {
      key: "name",
      header: "Nimi",
      isRowHeader: true,
      cell: (row) => row.name,
      compare: compare("name"),
    },
    { key: "club", header: "Seura", cell: (row) => row.club, compare: compare("club") },
    {
      key: "actions",
      header: "Toiminnot",
      isHeaderHidden: true,
      cell: (row) => h(ui.Button, null, `Muokkaa ${row.name}`),
    },
  ],
  item: (row) => ({ title: row.name, titleEnd: row.category, detail: row.club }),
  filters: [
    {
      key: "category",
      label: "Sarja",
      allLabel: "Kaikki sarjat",
      options: unique(ROWS.map((row) => row.category)),
      matches: (row, value) => row.category === value,
    },
    {
      key: "weight",
      label: "Paino",
      allLabel: "Kaikki painot",
      options: (chosen) =>
        unique(
          ROWS.filter((row) => !chosen["category"] || row.category === chosen["category"]).map(
            (row) => row.weight,
          ),
        ),
      matches: (row, value) => row.weight === value,
    },
  ],
  search: { label: "Hae nimellä", text: (row) => row.name },
  initialSort: { column: "name", direction: "ascending" },
  tieBreak: compare("name"),
  summary: (shown) => `${String(shown)} kilpailijaa`,
  labels: {
    sort: "Järjestä",
    filterAndSort: "Suodata ja järjestä",
    clear: "Tyhjennä suodattimet",
    noMatches: "Yksikään kilpailija ei vastaa suodattimia.",
  },
};

const table = () => screen.getByRole("table", { name: "Kilpailijat" });
const names = () =>
  within(table())
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent);
const select = (label: string) => screen.getByLabelText<HTMLSelectElement>(label);
const choose = (label: string, value: string) =>
  fireEvent.change(select(label), { target: { value } });
/** jsdom shows both the phone's and the web's search box; either one filters. */
const searchBox = () =>
  screen.getAllByRole("searchbox", { name: "Hae nimellä" })[0] ?? assert.fail("no search box");
const header = (name: RegExp) => within(table()).getByRole("columnheader", { name });

describe("FilterTable", () => {
  it("sorts from a heading in both directions and says which with aria-sort", async () => {
    render(h(ui.FilterTable<Row>, props));
    assert.equal(header(/Nimi/).getAttribute("aria-sort"), "ascending");
    assert.equal(header(/Seura/).getAttribute("aria-sort"), null);
    const keyboard = user();
    within(header(/Seura/)).getByRole("button").focus();
    await keyboard.keyboard("{Enter}");
    assert.equal(header(/Seura/).getAttribute("aria-sort"), "ascending");
    assert.equal(header(/Nimi/).getAttribute("aria-sort"), null);
    assert.deepEqual(names(), ["Lindqvist Sofia", "Lehtinen Eetu", "Lehtinen Iida"]);
    await keyboard.keyboard("{Enter}");
    assert.equal(header(/Seura/).getAttribute("aria-sort"), "descending");
    // Equal clubs keep the tie-break's order.
    assert.deepEqual(names(), ["Lehtinen Eetu", "Lehtinen Iida", "Lindqvist Sofia"]);
    assert.equal(within(header(/Toiminnot/)).queryByRole("button"), null);
  });

  it("sorts from the phone's choice of order", () => {
    render(h(ui.FilterTable<Row>, props));
    choose("Järjestä", "name:descending");
    assert.deepEqual(names(), ["Lindqvist Sofia", "Lehtinen Iida", "Lehtinen Eetu"]);
    assert.equal(header(/Nimi/).getAttribute("aria-sort"), "descending");
  });

  it("filters, drops a choice that no longer exists and clears", () => {
    render(h(ui.FilterTable<Row>, props));
    choose("Paino", "-30");
    assert.deepEqual(names(), ["Lehtinen Eetu"]);
    choose("Sarja", "T15");
    assert.equal(select("Paino").value, "");
    assert.deepEqual(
      [...select("Paino").options].map((option) => option.value),
      ["", "-44", "-48"],
    );
    assert.deepEqual(names(), ["Lehtinen Iida", "Lindqvist Sofia"]);
    assert.equal(screen.getByRole("status").textContent, "2 kilpailijaa");
    fireEvent.change(searchBox(), { target: { value: " sofia  LIND " } });
    assert.deepEqual(names(), ["Lindqvist Sofia"]);
    fireEvent.click(screen.getByRole("button", { name: "Tyhjennä suodattimet" }));
    assert.equal(names().length, 3);
    assert.equal(select("Sarja").value, "");
    assert.ok(document.activeElement === screen.getByRole("status"), "focus is on the count");
    assert.equal(screen.queryByRole("button", { name: "Tyhjennä suodattimet" }), null);
  });

  it("says that nothing matches", () => {
    render(h(ui.FilterTable<Row>, props));
    fireEvent.change(searchBox(), { target: { value: "virtanen" } });
    assert.equal(screen.queryByRole("table"), null);
    assert.ok(screen.getByText("Yksikään kilpailija ei vastaa suodattimia."));
  });

  it("opens the filters with a button that counts them, and is accessible", async () => {
    render(h(ui.FilterTable<Row>, props));
    const button = screen.getByRole("button", { name: "Suodata ja järjestä" });
    assert.equal(button.getAttribute("aria-expanded"), "false");
    fireEvent.click(button);
    assert.equal(button.getAttribute("aria-expanded"), "true");
    choose("Sarja", "T15");
    assert.equal(button.textContent, "Suodata ja järjestä (1)");
    await assertAccessible();
  });
});

/** The screen's part: it holds the selection, and drops nothing here. */
function Selecting(overrides: Partial<FilterTableProps<Row>>) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  return h(ui.FilterTable<Row>, {
    ...props,
    selection: {
      selected,
      onChange: setSelected,
      // Eetu can't be selected.
      isSelectable: (row: Row) => row.name !== "Lehtinen Eetu",
      labels: {
        row: (row: Row) => `Valitse: ${row.name}, ${row.category}`,
        all: (count: number) => `Valitse kaikki näkyvät (${String(count)})`,
        bar: "Valitut kilpailijat",
        selected: (count: number) => `${String(count)} valittu`,
        hidden: (count: number) => `${String(count)} ei näy`,
        clear: "Tyhjennä valinta",
      },
    },
    ...overrides,
  });
}
const rowBox = (name: string) =>
  within(table()).getByRole<HTMLInputElement>("checkbox", { name: new RegExp(`: ${name},`) });
const allBox = () =>
  within(table()).getByRole<HTMLInputElement>("checkbox", { name: /^Valitse kaikki näkyvät/ });
const bar = () => screen.queryByRole("region", { name: "Valitut kilpailijat" });
const barText = () => bar()?.querySelector('[role="status"]')?.textContent;

describe("FilterTable's selection", () => {
  it("selects rows by keyboard, says how many and has a box only where one can be", async () => {
    render(h(Selecting, {}));
    assert.equal(bar(), null);
    assert.equal(
      within(table()).queryByRole("checkbox", { name: /Lehtinen Eetu/ }),
      null,
      "Eetu has no box",
    );
    const keyboard = user();
    rowBox("Lehtinen Iida").focus();
    await keyboard.keyboard(" ");
    assert.equal(rowBox("Lehtinen Iida").checked, true);
    assert.equal(barText(), "1 valittu");
    assert.equal(allBox().indeterminate, true);
    await assertAccessible();
  });

  it("selects every row shown, and takes them off again", () => {
    render(h(Selecting, {}));
    fireEvent.click(allBox());
    assert.equal(barText(), "2 valittu");
    assert.equal(allBox().checked, true);
    assert.equal(allBox().indeterminate, false);
    fireEvent.click(allBox());
    assert.equal(bar(), null);
  });

  it("keeps the selection while filtered, counting the hidden rows, and leaves those alone", () => {
    render(h(Selecting, {}));
    fireEvent.click(rowBox("Lehtinen Iida"));
    fireEvent.change(searchBox(), { target: { value: "sofia" } });
    assert.equal(barText(), "1 valittu1 ei näy");
    assert.equal(allBox().checked, false);
    assert.equal(allBox().indeterminate, false);
    fireEvent.click(allBox());
    fireEvent.click(allBox());
    assert.equal(barText(), "1 valittu1 ei näy");
    choose("Järjestä", "name:descending");
    fireEvent.change(searchBox(), { target: { value: "" } });
    assert.equal(rowBox("Lehtinen Iida").checked, true);
    assert.equal(barText(), "1 valittu");
  });

  it("keeps the bar when nothing matches, and gives the count the focus on clearing", () => {
    render(h(Selecting, {}));
    fireEvent.click(rowBox("Lindqvist Sofia"));
    fireEvent.change(searchBox(), { target: { value: "virtanen" } });
    assert.equal(barText(), "1 valittu1 ei näy");
    fireEvent.click(screen.getByRole("button", { name: "Tyhjennä valinta" }));
    assert.equal(bar(), null);
    assert.equal(document.activeElement?.textContent, "0 kilpailijaa");
  });

  it("has no boxes when no row can be selected", () => {
    render(h(Selecting, { rows: ROWS.slice(0, 1) }));
    assert.equal(screen.queryByRole("checkbox"), null);
  });
});

describe("FilterTable's first choices", () => {
  it("shows them filtered, and ignores a value that isn't offered", () => {
    render(
      h(ui.FilterTable<Row>, { ...props, initialChoices: { category: "T15", weight: "-48" } }),
    );
    assert.equal(select("Sarja").value, "T15");
    assert.deepEqual(names(), ["Lindqvist Sofia"]);
  });

  it("ignores an unknown category and a weight class of another one", () => {
    render(h(ui.FilterTable<Row>, { ...props, initialChoices: { category: "X", other: "y" } }));
    assert.equal(select("Sarja").value, "");
    assert.equal(names().length, 3);
    assert.equal(screen.queryByRole("button", { name: "Tyhjennä suodattimet" }), null);
  });

  it("drops a weight class that the chosen category doesn't have", () => {
    render(
      h(ui.FilterTable<Row>, { ...props, initialChoices: { category: "T15", weight: "-30" } }),
    );
    assert.equal(select("Paino").value, "");
    assert.equal(names().length, 2);
  });
});
