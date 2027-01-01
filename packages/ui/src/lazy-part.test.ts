import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lazyPart, useLazyPart } from "./lazy-part.ts";
import { h, render, screen, ui, user, useState, waitFor } from "./test/dom.ts";

describe("a part loaded apart from the page", () => {
  it("leaves the page as it is when it can't be loaded, and the next press tries again", async () => {
    let requests = 0;
    const part = lazyPart(() => {
      requests += 1;
      return requests === 1
        ? Promise.reject(new Error("No connection"))
        : Promise.resolve(() => h("p", null, "Sisältö"));
    });
    function Page() {
      const [isOpen, setOpen] = useState(false);
      const Part = useLazyPart(part, isOpen, () => {
        setOpen(false);
      });
      return h(
        "div",
        null,
        h(ui.Button, {
          onPress: () => {
            setOpen(true);
          },
          children: isOpen ? "Avattu" : "Avaa",
        }),
        Part && h(Part),
      );
    }
    render(h(Page));
    const pointer = user();
    await pointer.click(screen.getByRole("button", { name: "Avaa" }));
    await pointer.click(await screen.findByRole("button", { name: "Avaa" }));
    assert.ok(await screen.findByText("Sisältö"));
    assert.equal(requests, 2);
  });

  it("comes by itself when the connection is back, if the reader can't ask for it", async () => {
    let requests = 0;
    const part = lazyPart(() => {
      requests += 1;
      return requests === 1
        ? Promise.reject(new Error("No connection"))
        : Promise.resolve(() => h("p", null, "Valikko"));
    });
    function Header() {
      const Part = useLazyPart(part, true);
      return h("header", null, Part && h(Part));
    }
    render(h(Header));
    assert.ok(await screen.findByText("Valikko", undefined, { timeout: 5000 }));
    assert.equal(requests, 2);
  });

  it("is asked for once, however many want it", async () => {
    let requests = 0;
    const part = lazyPart(() => {
      requests += 1;
      return Promise.resolve("code");
    });
    await Promise.all([part.load(), part.load()]);
    await part.load();
    assert.equal(part.current, "code");
    assert.equal(requests, 1);
  });
});

describe("the dialogs of a page", () => {
  it("listen together for the first reach for a button, and no longer after it", async (context) => {
    const added = context.mock.method(document, "addEventListener");
    const removed = context.mock.method(document, "removeEventListener");
    // React and React Aria listen for the same events.
    const own = (method: typeof added | typeof removed) =>
      method.mock.calls
        .map(({ arguments: [type, listener] }) => ({ type, listener }))
        .filter(({ listener }) => typeof listener === "function" && listener.name === "fetchEarly")
        .map(({ type }) => type);
    const dialog = (key: number) =>
      h(ui.Dialog, {
        key,
        isOpen: false,
        onOpenChange: () => undefined,
        title: "Ottelu",
        closeLabel: "Sulje",
        children: "Tiedot",
      });
    render(h("div", null, h("button", { type: "button" }, "Avaa"), [1, 2, 3].map(dialog)));
    const events = ["pointerover", "pointerdown", "focusin"];
    assert.deepEqual(own(added), events);
    await user().hover(screen.getByRole("button", { name: "Avaa" }));
    await waitFor(
      () => {
        assert.deepEqual(own(removed).slice(0, 3), events);
      },
      { timeout: 5000 },
    );
  });
});
