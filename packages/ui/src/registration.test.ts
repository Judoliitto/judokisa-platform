import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { assertAccessible, description, h, render, screen, ui, user, waitFor } from "./test/dom.ts";

const input = (element: HTMLElement) => element as HTMLInputElement;

const persons = [
  { id: "sanna", name: "Sanna Lehtinen", details: "Minä · s. 1985" },
  { id: "eetu", name: "Eetu Lehtinen", details: "Huoltaja · s. 2017" },
  { id: "iida", name: "Iida Lehtinen", mark: "Jo ilmoitettu", isDisabled: true },
];

const labels = {
  label: "Sarja",
  placeholder: "Valitse sarja",
  eligibleGroup: "Sopivat sarjat",
  otherGroup: "Muut sarjat",
  proposed: "Ehdotettu",
  warningTitle: "Sarja ei vastaa ikää",
  waitlistTitle: "Sarja on täynnä",
};
const categories = [
  { id: "p11", label: "P11", eligible: true },
  { id: "p13", label: "P13", eligible: true, waitlistNote: "Eetu siirtyy jonotuslistalle." },
  { id: "m21", label: "M21", eligible: false, warnings: ["Eetu on liian nuori."] },
];
const select = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Sarja" });

describe("PersonPicker", () => {
  it("chooses persons with the keyboard and skips a disabled one", async () => {
    const changes: string[][] = [];
    render(
      h(ui.PersonPicker, {
        label: "Kenet ilmoitat?",
        description: "Voit valita useamman henkilön.",
        persons,
        onChange: (ids) => changes.push(ids),
        footer: h("button", null, "Lisää lapsi"),
      }),
    );
    assert.ok(screen.getByRole("group", { name: "Kenet ilmoitat?" }));
    const keyboard = user();
    await keyboard.tab();
    await keyboard.keyboard(" ");
    await keyboard.tab();
    await keyboard.keyboard(" ");
    assert.deepEqual(changes, [["sanna"], ["sanna", "eetu"]]);
    await keyboard.tab();
    assert.equal(document.activeElement, screen.getByRole("button", { name: "Lisää lapsi" }));
    await assertAccessible();
  });

  it("names each box by the person and describes it by the details and mark", () => {
    render(h(ui.PersonPicker, { label: "Kuka", persons }));
    const eetu = screen.getByRole("checkbox", { name: "Eetu Lehtinen" });
    assert.equal(description(eetu), "Huoltaja · s. 2017");
    const iida = screen.getByRole("checkbox", { name: "Iida Lehtinen" });
    assert.equal(description(iida), "Jo ilmoitettu");
    assert.equal(input(iida).disabled, true);
  });

  it("shows the error and marks the boxes invalid", async () => {
    render(h(ui.PersonPicker, { label: "Kuka", persons, errorMessage: "Valitse henkilö" }));
    assert.ok(screen.getByText("Valitse henkilö"));
    assert.equal(
      screen.getByRole("checkbox", { name: "Sanna Lehtinen" }).getAttribute("aria-invalid"),
      "true",
    );
    await assertAccessible();
  });
});

describe("CategoryChooser", () => {
  const props = { labels, categories, name: "category", proposedId: "p11" };

  it("groups eligible categories and marks the proposal", async () => {
    render(h(ui.CategoryChooser, { ...props, defaultValue: "p11" }));
    const groups = [...select().querySelectorAll("optgroup")].map((group) => group.label);
    assert.deepEqual(groups, ["Sopivat sarjat", "Muut sarjat"]);
    assert.ok(screen.getByRole("option", { name: "P11 – Ehdotettu" }));
    assert.equal(screen.queryByRole("option", { name: "Valitse sarja" }), null);
    assert.equal(screen.getByRole("status").textContent, "");
    // A region that is display:none while empty is not announced when it fills (#364). jsdom
    // applies no styles, so the class is what can be checked.
    assert.doesNotMatch(screen.getByRole("status").className, /hidden/);
    await assertAccessible();
  });

  it("starts from the placeholder", () => {
    render(h(ui.CategoryChooser, props));
    assert.equal(select().value, "");
    assert.ok(screen.getByRole("option", { name: "Valitse sarja" }));
  });

  it("warns about an ineligible choice, which stays chosen", async () => {
    const changes: string[] = [];
    render(
      h(ui.CategoryChooser, {
        ...props,
        defaultValue: "p11",
        onChange: (id) => changes.push(id),
      }),
    );
    const status = screen.getByRole("status");
    await user().selectOptions(select(), "m21");
    assert.equal(select().value, "m21");
    assert.deepEqual(changes, ["m21"]);
    // The same live region as before the choice, so the warning is announced.
    await waitFor(() => {
      assert.equal(screen.getByRole("status"), status);
    });
    assert.ok(status.textContent.includes("Eetu on liian nuori."));
    assert.ok(status.textContent.includes("Sarja ei vastaa ikää"));
    assert.ok(description(select()).includes("Eetu on liian nuori."));
    await assertAccessible();
  });

  it("says when the chosen category is full", () => {
    render(h(ui.CategoryChooser, { ...props, value: "p13" }));
    assert.ok(description(select()).includes("Eetu siirtyy jonotuslistalle."));
  });

  it("doesn't group when eligibility is unknown", () => {
    render(
      h(ui.CategoryChooser, {
        ...props,
        categories: categories.map((category) => ({ ...category, eligible: null })),
        errorMessage: "Valitse sarja.",
      }),
    );
    assert.equal(select().querySelector("optgroup"), null);
    assert.equal(select().getAttribute("aria-invalid"), "true");
  });

  it("is in the server's page with its warning", () => {
    const html = renderToString(h(ui.CategoryChooser, { ...props, defaultValue: "m21" }));
    assert.ok(html.includes("Eetu on liian nuori."));
  });
});

describe("ActingFor and Steps", () => {
  it("says who in words", async () => {
    render(h(ui.ActingFor, { label: "Ilmoittaja", name: "Sanna Lehtinen" }));
    assert.ok(screen.getByText("Ilmoittaja: Sanna Lehtinen"));
    await assertAccessible();
  });

  it("marks the current step and says which are done", async () => {
    render(
      h(ui.Steps, {
        label: "Vaiheet",
        steps: ["Kuka", "Sarjat", "Vahvistus"],
        current: 1,
        doneLabel: "valmis",
      }),
    );
    const items = screen.getAllByRole("listitem");
    assert.deepEqual(
      items.map((item) => item.getAttribute("aria-current")),
      [null, "step", null],
    );
    assert.ok(items[0]?.textContent.includes("valmis"));
    await assertAccessible();
  });
});

describe("Card and ActionBar", () => {
  it("gives a heading, rows and actions reached in order", async () => {
    render(
      h(
        "div",
        null,
        h(ui.Card, {
          title: "Tampereen Talvijudo 2026",
          headingLevel: 3,
          note: "Muutokset 5.12.2026 asti",
          children: h(ui.CardRow, {
            title: "Eetu Lehtinen",
            actions: h(ui.Button, { "aria-label": "Muuta: Eetu Lehtinen", children: "Muuta" }),
          }),
        }),
        h(ui.ActionBar, {
          summary: "1 henkilö valittu",
          children: [
            h(ui.Button, { key: "back", variant: "secondary", children: "Takaisin" }),
            h(ui.Button, { key: "next", children: "Seuraava" }),
          ],
        }),
      ),
    );
    assert.ok(screen.getByRole("heading", { level: 3, name: "Tampereen Talvijudo 2026" }));
    const keyboard = user();
    for (const name of ["Muuta: Eetu Lehtinen", "Takaisin", "Seuraava"]) {
      await keyboard.tab();
      assert.equal(document.activeElement, screen.getByRole("button", { name }));
    }
    await assertAccessible();
  });
});
