import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, fireEvent, h, render, screen, ui, waitFor } from "./test/dom.ts";

describe("FileChooser and InstructionList", () => {
  it("gives the files chosen with its button", async () => {
    const chosen: string[] = [];
    const { container } = render(
      h(ui.FileChooser, {
        label: "Valitse tiedostot",
        dropHint: "tai raahaa tiedostot tähän",
        hint: "Valitse kaikki tiedostot.",
        onSelect: (files: File[]) => chosen.push(...files.map((file) => file.name)),
      }),
    );
    assert.ok(screen.getByRole("button", { name: "Valitse tiedostot" }));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    assert.equal(input.multiple, true);
    fireEvent.change(input, { target: { files: [new window.File(["{}"], "info.json")] } });
    await waitFor(() => {
      assert.deepEqual(chosen, ["info.json"]);
    });
    await assertAccessible();
  });

  it("numbers the instructions in a list", async () => {
    render(
      h(ui.InstructionList, {
        items: [{ title: "Avaa" }, { title: "Rastita", children: "Tee tilastot" }],
      }),
    );
    assert.deepEqual(
      screen.getAllByRole("listitem").map((item) => item.textContent),
      ["1Avaa", "2RastitaTee tilastot"],
    );
    await assertAccessible();
  });
});
