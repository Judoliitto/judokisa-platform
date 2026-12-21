import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  act,
  assertAccessible,
  fireEvent,
  h,
  render,
  screen,
  ui,
  user,
  useState,
} from "./test/dom.ts";

const labels = {
  moveUp: (name: string) => `Siirrä ${name} ylös`,
  moveDown: (name: string) => `Siirrä ${name} alas`,
  moved: (name: string, position: number, count: number) =>
    `${name} siirretty sijalle ${String(position)}/${String(count)}`,
};

const orders: string[][] = [];

function Page(props: { isDisabled?: boolean; savesAfterMove?: boolean }) {
  const [ids, setIds] = useState(["M", "T15", "P15"]);
  const [isDisabled, setDisabled] = useState(props.isDisabled === true);
  return h(ui.ReorderableList, {
    label: "Sarjat",
    labels,
    isDisabled,
    items: ids.map((id) => ({ id, name: id, content: h("b", null, id) })),
    onReorder: (next) => {
      orders.push(next);
      setIds(next);
      if (props.savesAfterMove) setDisabled(true);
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

  it("keeps the focus when the screen disables the list while saving", async () => {
    orders.length = 0;
    render(h(Page, { savesAfterMove: true }));
    const keyboard = user();
    button("Siirrä M alas").focus();
    await keyboard.keyboard("{Enter}");
    assert.deepEqual(shown(), ["T15", "M", "P15"]);
    focused("Siirrä M alas");
    assert.equal(button("Siirrä M alas").getAttribute("aria-disabled"), "true");
    await keyboard.keyboard("{Enter}");
    assert.equal(orders.length, 1);
    await assertAccessible();
  });

  it("announces the same move again, and drops the mark when the order goes back", async () => {
    let revert = (): void => undefined;
    function Reverting() {
      const [ids, setIds] = useState(["M", "T15"]);
      revert = () => {
        setIds(["M", "T15"]);
      };
      return h(ui.ReorderableList, {
        label: "Sarjat",
        labels,
        items: ids.map((id) => ({ id, name: id, content: h("b", null, id) })),
        onReorder: setIds,
      });
    }
    render(h(Reverting, {}));
    const keyboard = user();
    const marked = () =>
      screen.getAllByRole("listitem").map((row) => row.className.includes("sky"));
    await keyboard.click(button("Siirrä M alas"));
    const first = screen.getByRole("status").firstChild;
    assert.deepEqual(marked(), [false, true]);
    act(revert);
    assert.deepEqual(marked(), [false, false]);
    await keyboard.click(button("Siirrä M alas"));
    // The same words in a new element: a change the screen reader hears.
    assert.ok(screen.getByRole("status").firstChild !== first);
    assert.equal(screen.getByRole("status").textContent, "M siirretty sijalle 2/2");
  });

  it("asks for no focus when a press does nothing", async () => {
    let reload = (): void => undefined;
    function Saving() {
      const [ids, setIds] = useState(["M", "T15", "P15"]);
      const [isDisabled, setDisabled] = useState(true);
      reload = () => {
        setIds(["T15", "M", "P15"]);
        setDisabled(false);
      };
      return h(ui.ReorderableList, {
        label: "Sarjat",
        labels,
        isDisabled,
        items: ids.map((id) => ({ id, name: id, content: h("b", null, id) })),
        onReorder: setIds,
      });
    }
    render(h(Saving, {}));
    await user().click(button("Siirrä M alas"));
    const elsewhere = document.body;
    (document.activeElement as HTMLElement).blur();
    act(reload);
    assert.ok(document.activeElement === elsewhere, "the focus stays where it was");
  });

  it("stands still when disabled", () => {
    orders.length = 0;
    render(h(Page, { isDisabled: true }));
    assert.equal(button("Siirrä T15 ylös").getAttribute("aria-disabled"), "true");
    fireEvent.click(button("Siirrä T15 ylös"));
    const handle = screen.getAllByRole("listitem")[1]?.querySelector("[data-drag-handle]");
    assert.ok(handle);
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    assert.deepEqual(orders, []);
  });
});

describe("ReorderableList with an expanded row", () => {
  it("shows what the row expands to in its place", async () => {
    render(
      h(ui.ReorderableList, {
        label: "Sarjat",
        labels,
        onReorder: () => undefined,
        items: [
          { id: "m", name: "M", content: "M" },
          { id: "p15", name: "P15", content: "P15", expanded: "Lomake" },
        ],
      }),
    );
    assert.deepEqual(shown().at(-1), "Lomake");
    assert.equal(screen.queryByRole("button", { name: "Siirrä P15 ylös" }), null);
    await assertAccessible();
  });
});
