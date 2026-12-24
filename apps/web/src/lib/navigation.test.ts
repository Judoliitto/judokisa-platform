import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { navigationLinks, pageHandle, staffTask } from "./navigation.ts";

const label = (key: string) => key;

describe("navigationLinks", () => {
  it("BR-UI-012: has one main link per bar item, the same whoever looks", () => {
    for (const manages of [false, true]) {
      const main = navigationLinks("fi", label, { manages }).filter((link) => link.main);
      assert.deepEqual(
        main.map((link) => [link.href, link.who]),
        [
          ["/", "everyone"],
          ["/haku", "everyone"],
          ["/omat", "everyone"],
        ],
      );
    }
  });

  it("BR-UI-012: lists My registrations for the signed-in, outside the bar", () => {
    const link = navigationLinks("fi", label, { manages: false }).find(
      ({ href }) => href === "/omat/ilmoittautumiset",
    );
    assert.equal(link?.who, "signedIn");
    assert.equal(link.main, undefined);
  });

  it("BR-UI-012: lists who can act for me and my profile for the signed-in, outside the bar", () => {
    const links = navigationLinks("fi", label, { manages: false });
    for (const href of ["/omat/kuka-voi-toimia", "/omat/tiedot"]) {
      const link = links.find((candidate) => candidate.href === href);
      assert.equal(link?.who, "signedIn");
      assert.equal(link.section, "personal");
      assert.equal(link.main, undefined);
    }
  });

  it("lists the competitions to manage only for someone who manages any", () => {
    const hrefs = (manages: boolean) =>
      navigationLinks("en", label, { manages }).map((link) => link.href);
    assert.ok(hrefs(true).includes("/en/hallinta/kilpailut"));
    assert.ok(!hrefs(false).includes("/en/hallinta/kilpailut"));
  });
});

describe("pageHandle", () => {
  it("lets a child route override its layout and defaults to the public section", () => {
    assert.equal(pageHandle([{}]).section, "competitions");
    const page = pageHandle([
      { handle: { section: "competitions" } },
      { handle: { bottomNav: false } },
    ]);
    assert.equal(page.section, "competitions");
    assert.equal(page.bottomNav, false);
  });
});

describe("staffTask", () => {
  const texts = { role: (role: string) => role, status: () => "Luonnos" };
  it("names the roles, and the state unless published", () => {
    const task = (status: "draft" | "published") =>
      staffTask(
        { id: "c1", name: "Espoon Kevätjudo 2027", status, roles: ["competition_manager"] },
        "fi",
        texts,
      );
    assert.equal(task("draft").detail, "competition_manager · luonnos");
    assert.equal(task("published").detail, "competition_manager");
    assert.equal(task("draft").href, "/hallinta/kilpailut/c1");
  });
});
