import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, h, render, screen, ui, within } from "./test/dom.ts";

describe("Record statistics", () => {
  it("Medal reads its label, and is decorative without one", async () => {
    const { container } = render(
      h("main", null, h(ui.Medal, { place: 3, label: "3. sija" }), h(ui.Medal, { place: 5 })),
    );
    assert.ok(screen.getByRole("img", { name: "3. sija" }));
    assert.equal(container.querySelectorAll("[aria-hidden=true]").length, 1);
    await assertAccessible();
  });

  it("StatTiles pairs every figure with its label", async () => {
    render(
      h(ui.StatTiles, {
        items: [
          { label: "Kilpailut", value: 7, isWide: true },
          { label: "1. sija", value: 2 },
        ],
      }),
    );
    assert.deepEqual(
      screen.getAllByRole("term").map((term) => term.textContent),
      ["Kilpailut", "1. sija"],
    );
    assert.deepEqual(
      screen.getAllByRole("definition").map((value) => value.textContent),
      ["7", "2"],
    );
    await assertAccessible();
  });

  it("BarList gives every count as a number, zeros only included", async () => {
    render(
      h(ui.BarList, {
        items: [
          { label: "Ippon", value: 0 },
          { label: "Yuko", value: 0 },
        ],
      }),
    );
    assert.deepEqual(
      screen.getAllByRole("listitem").map((item) => item.textContent),
      ["Ippon0", "Yuko0"],
    );
    await assertAccessible();
  });

  it("Table shows a row's own phone content in place of its cells", () => {
    render(
      h(ui.Table, {
        caption: "Kilpailut",
        columns: [{ key: "name", header: "Kilpailu", isRowHeader: true }],
        rows: [{ id: "1", cells: { name: "Savon Judo 2026" }, phone: "Savon Judo 2026, 1. sija" }],
      }),
    );
    const list = screen.getByRole("list", { name: "Kilpailut" });
    assert.equal(within(list).getByRole("listitem").textContent, "Savon Judo 2026, 1. sija");
  });
});
