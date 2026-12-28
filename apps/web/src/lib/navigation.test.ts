import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mayAdminister, navigationLinks, pageHandle, staffTask } from "./navigation.ts";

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

  it("BR-UI-012: lists only the personal pages used most, outside the bar", () => {
    const personal = navigationLinks("fi", label, { manages: true }).filter(
      (link) => link.section === "personal" && !link.main,
    );
    assert.deepEqual(
      personal.map((link) => [link.href, link.who]),
      [
        ["/omat/ilmoittautumiset", "signedIn"],
        ["/omat/henkilot", "signedIn"],
        ["/omat/tiedot", "signedIn"],
      ],
    );
  });

  it("lists all tasks under Tehtävät only for someone who manages a competition", () => {
    const tasks = (manages: boolean) =>
      navigationLinks("en", label, { manages })
        .filter((link) => link.section === "tasks")
        .map((link) => [link.href, link.who]);
    assert.deepEqual(tasks(true), [["/en/hallinta/kilpailut", "signedIn"]]);
    assert.deepEqual(tasks(false), []);
  });
});

describe("the administration", () => {
  it("AC-ADM-017: has one link, for Administrators only, not in the bottom bar", () => {
    const admin = navigationLinks("en", label, { manages: false }).filter(
      (link) => link.section === "admin",
    );
    assert.deepEqual(
      admin.map(({ href, who, main }) => ({ href, who, main })),
      [{ href: "/en/yllapito", who: "administrators", main: undefined }],
    );
  });

  it("AC-ADM-003: is for the Administrator role only", () => {
    assert.equal(mayAdminister(["coordinator", "administrator"]), true);
    for (const role of ["coordinator", "commission", "maintainer", "content_editor"]) {
      assert.equal(mayAdminister([role]), false, role);
    }
    assert.equal(mayAdminister([]), false);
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
