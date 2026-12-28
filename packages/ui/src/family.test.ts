import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, h, render, screen, ui, user, waitFor, within } from "./test/dom.ts";

const link = (label: string) => ({
  href: `/${label}`,
  label,
  accessibleName: `${label}: Eetu Lehtinen`,
});

describe("PersonCard", () => {
  it("is named by the person and reaches its actions, then its links, by keyboard", async () => {
    render(
      h(
        ui.PersonCard,
        {
          name: "Eetu Lehtinen",
          details: "s. 14.3.2017 · Vantaan Jukara",
          links: [link("Ilmoittautumiset"), link("Tiedot")],
        },
        h(
          ui.PersonCardSection,
          {
            address: "eetu.lehtinen@example.com",
            note: "Kutsu on voimassa 6.12.2026 asti.",
            actions: h("button", null, "Uusi kutsu"),
          },
          "Kutsu odottaa",
        ),
      ),
    );
    const card = screen.getByRole("article", { name: "Eetu Lehtinen" });
    assert.ok(within(card).getByText("eetu.lehtinen@example.com"));
    assert.ok(within(card).getByRole("heading", { level: 2, name: "Eetu Lehtinen" }));
    const keyboard = user();
    for (const target of [
      screen.getByRole("button", { name: "Uusi kutsu" }),
      screen.getByRole("link", { name: "Ilmoittautumiset: Eetu Lehtinen" }),
      screen.getByRole("link", { name: "Tiedot: Eetu Lehtinen" }),
    ]) {
      await keyboard.tab();
      assert.equal(document.activeElement, target);
    }
    await assertAccessible();
  });

  it("announces a message that appears", async () => {
    const card = (message?: string) =>
      h(ui.PersonCard, { name: "Eetu Lehtinen" }, h(ui.PersonCardSection, { message }));
    const view = render(card());
    assert.equal(screen.queryByRole("status"), null);
    view.rerender(card("Uusi kutsu on tehty."));
    await waitFor(() => {
      assert.equal(screen.getByRole("status").textContent, "Uusi kutsu on tehty.");
    });
  });

  it("lists cards in the grid and leaves out what is not shown", () => {
    render(h(ui.PersonCardGrid, null, h(ui.PersonCard, { name: "Sanna Lehtinen" }), false, null));
    assert.equal(screen.getAllByRole("listitem").length, 1);
  });
});

describe("PeopleSection", () => {
  it("names the section and each row's actions", async () => {
    render(
      h(
        ui.PeopleSection,
        { title: "Huoltajat", emptyText: "Ei huoltajia." },
        h(ui.PeopleRow, {
          name: "Tiina Koskinen",
          avatar: true,
          actions: h("button", { "aria-label": "Hyväksy: Tiina Koskinen" }, "Hyväksy"),
          explanation: "Huoltajaa ei voi poistaa.",
        }),
        false,
      ),
    );
    const section = screen.getByRole("region", { name: "Huoltajat" });
    assert.equal(within(section).getAllByRole("listitem").length, 1);
    assert.equal(screen.queryByText("Ei huoltajia."), null);
    assert.ok(screen.getByText("Huoltajaa ei voi poistaa."));
    await user().tab();
    assert.equal(
      document.activeElement,
      screen.getByRole("button", { name: "Hyväksy: Tiina Koskinen" }),
    );
    await assertAccessible();
  });

  it("says that it is empty and why the reader can't act", async () => {
    render(
      h(
        ui.PeopleSection,
        {
          title: "Valmentajat",
          emptyText: "Ei valmentajia.",
          explanation: "Huoltajasi hoitaa nämä asiat.",
        },
        false,
      ),
    );
    assert.equal(screen.queryByRole("list"), null);
    assert.ok(screen.getByText("Ei valmentajia."));
    assert.ok(screen.getByText("Huoltajasi hoitaa nämä asiat."));
    await assertAccessible();
  });
});

describe("ReadOnlyField reason", () => {
  it("shows why the value can't be changed", async () => {
    render(
      h(ui.ReadOnlyField, {
        label: "Syntymäaika",
        value: "14.3.2017",
        emptyText: "Ei asetettu",
        reason: "Vain pääkäyttäjä voi muuttaa tätä.",
      }),
    );
    assert.ok(screen.getByText("Vain pääkäyttäjä voi muuttaa tätä."));
    await assertAccessible();
  });
});

describe("CountBadge", () => {
  it("shows the number, and gives a screen reader the words instead", async () => {
    render(h(ui.CountBadge, { count: 2, label: "2 pyyntöä odottaa päätöstäsi" }));
    assert.equal(screen.getByText("2").getAttribute("aria-hidden"), "true");
    assert.ok(screen.getByText("2 pyyntöä odottaa päätöstäsi"));
    await assertAccessible();
  });
});
