import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, fireEvent, h, render, screen, ui, user, useState } from "./test/dom.ts";

const labels = {
  moveUp: (name: string) => `Siirrä ${name} ylös`,
  moveDown: (name: string) => `Siirrä ${name} alas`,
  moved: (name: string, position: number, count: number) =>
    `${name} siirretty sijalle ${String(position)}/${String(count)}`,
};

const orders: string[][] = [];

function Page({ isDisabled = false }: { isDisabled?: boolean }) {
  const [ids, setIds] = useState(["M", "T15", "P15"]);
  return h(ui.ReorderableList, {
    label: "Sarjat",
    labels,
    isDisabled,
    items: ids.map((id) => ({ id, name: id, content: h("b", null, id) })),
    onReorder: (next) => {
      orders.push(next);
      setIds(next);
    },
  });
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const shown = () => screen.getAllByRole("listitem").map((row) => row.textContent);
const focused = (name: string) => {
  assert.ok(document.activeElement === button(name), `focus is on ${name}`);
};

describe("ReorderableList", () => {
  it("moves with the keyboard, announces it and keeps the focus on the row", async () => {
    render(h(Page, {}));
    assert.ok(screen.getByRole("list", { name: "Sarjat" }));
    assert.equal(button("Siirrä M ylös").disabled, true);
    assert.equal(button("Siirrä P15 alas").disabled, true);
    assert.equal(screen.getByRole("status").textContent, "");

    const keyboard = user();
    button("Siirrä M alas").focus();
    await keyboard.keyboard("{Enter}");
    assert.deepEqual(shown(), ["T15", "M", "P15"]);
    assert.equal(screen.getByRole("status").textContent, "M siirretty sijalle 2/3");
    focused("Siirrä M alas");

    // At the bottom its button is disabled, so the focus goes to Move up.
    await keyboard.keyboard(" ");
    assert.deepEqual(shown(), ["T15", "P15", "M"]);
    focused("Siirrä M ylös");
    await assertAccessible();
  });

  it("moves by dragging the handle", () => {
    orders.length = 0;
    render(h(Page, {}));
    const rows = screen.getAllByRole("listitem");
    // jsdom lays nothing out: give the rows their places, 100 px each.
    rows.forEach((row, index) => {
      row.getBoundingClientRect = () => ({ top: index * 100, height: 100 }) as DOMRect;
    });
    const handle = rows[0]?.querySelector("[data-drag-handle]");
    assert.ok(handle);
    Object.assign(handle, { setPointerCapture: () => undefined }); // jsdom has none
    fireEvent.pointerDown(handle, { button: 0, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 270, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    assert.deepEqual(orders, [["T15", "P15", "M"]]);
    assert.equal(screen.getByRole("status").textContent, "M siirretty sijalle 3/3");
  });

  it("stands still when disabled", () => {
    orders.length = 0;
    render(h(Page, { isDisabled: true }));
    assert.equal(button("Siirrä T15 ylös").disabled, true);
    const handle = screen.getAllByRole("listitem")[1]?.querySelector("[data-drag-handle]");
    assert.ok(handle);
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    assert.deepEqual(orders, []);
  });
});
