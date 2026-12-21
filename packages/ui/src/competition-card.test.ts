import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertAccessible, h, render, screen, ui } from "./test/dom.ts";

const card = {
  href: "/kilpailut/espoon-kevatjudo-2027",
  name: "Espoon Kevätjudo 2027",
  details: "la 12.12.2026 · Espoo · SC",
  dateBlock: { day: "12", month: "joulu" },
  status: { tone: "neutral" as const, label: "Luonnos" },
};

describe("CompetitionCard", () => {
  it("names the competition as the link and gives the state after it", async () => {
    render(h(ui.CompetitionCard, card));
    const link = screen.getByRole("link", { name: "Espoon Kevätjudo 2027" });
    assert.equal(link.getAttribute("href"), card.href);
    assert.ok(screen.getByText("Luonnos"));
    assert.equal(screen.queryByText("3 kohtaa puuttuu julkaisusta"), null);
    await assertAccessible();
  });

  it("shows what still needs doing as a warning line", async () => {
    render(h(ui.CompetitionCard, { ...card, warning: "3 kohtaa puuttuu julkaisusta" }));
    assert.ok(screen.getByText("3 kohtaa puuttuu julkaisusta"));
    await assertAccessible();
  });
});

describe("Skeleton", () => {
  it("is one status message with the label, and bars hidden from screen readers", async () => {
    const { container } = render(h(ui.Skeleton, { label: "Ladataan kilpailua", rows: 2 }));
    const status = screen.getByRole("status");
    assert.equal(status.textContent, "Ladataan kilpailua");
    assert.equal(container.querySelectorAll("[aria-hidden='true']").length, 2);
    await assertAccessible();
  });

  it("shows three bars by default", () => {
    const { container } = render(h(ui.Skeleton, { label: "Ladataan" }));
    assert.equal(container.querySelectorAll("[aria-hidden='true']").length, 3);
  });
});
