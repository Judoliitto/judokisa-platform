import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, h, render, screen, ui } from "./test/dom.ts";

describe("FilterFields", () => {
  it("has a button that opens the fields, which belong to the form even when closed", async () => {
    const fields = h(ui.Select, {
      label: "Alue",
      labelHidden: true,
      name: "alue",
      defaultValue: "west",
      options: [
        { value: "", label: "Kaikki alueet" },
        { value: "west", label: "Länsi-Suomi" },
      ],
    });
    const { container } = render(
      h("form", null, h(ui.FilterFields, { label: "Rajaa", children: fields })),
    );
    const details = container.querySelector("details");
    const select = container.querySelector("select");
    assert.equal(details?.open, false);
    assert.equal(select?.form, container.querySelector("form"));
    assert.equal(select.value, "west");
    screen.getByText("Rajaa").click();
    assert.equal(details.open, true);
    await assertAccessible();
  });
});
