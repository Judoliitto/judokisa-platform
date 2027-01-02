import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, h, render, screen, ui } from "./test/dom.ts";

describe("PageHero", () => {
  it("has the page's heading, a decorative photo for each layout, and its content", async () => {
    const { container } = render(
      h(
        ui.PageHero,
        {
          heading: "Judokilpailut",
          intro: "Löydä kilpailu.",
          image: { web: "/web.webp", phone: "/phone.webp" },
        },
        h("p", null, "Haku"),
      ),
    );
    assert.ok(screen.getByRole("heading", { level: 1, name: "Judokilpailut" }));
    assert.ok(screen.getByText("Haku"));
    assert.equal(screen.queryByRole("img"), null);
    assert.equal(container.querySelector("img")?.getAttribute("src"), "/phone.webp");
    assert.equal(container.querySelector("source")?.getAttribute("srcset"), "/web.webp");
    await assertAccessible();
  });
});
