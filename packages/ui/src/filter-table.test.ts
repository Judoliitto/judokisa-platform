import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
