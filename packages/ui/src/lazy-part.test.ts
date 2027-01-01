import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lazyPart, useLazyPart } from "./lazy-part.ts";
import { h, render, screen, ui, user, useState } from "./test/dom.ts";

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
