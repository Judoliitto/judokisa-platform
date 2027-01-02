// AC-UI-013 (design-system.md §8): Omat's groups in a real browser, against the running local
// stack started with the sample data's "today" (README.md).
/* global fetch, AbortSignal, document, history, queueMicrotask -- Node.js 24 globals; the last three in the page */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { layoutProblems } from "./checks.mjs";
import { choosePersona } from "./sign-in.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
let browser;

before(async () => {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const status = await fetch(origin, { signal: AbortSignal.timeout(30_000) }).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) break;
    if (Date.now() > deadline) assert.fail(`${origin} does not answer. Start "pnpm dev".`);
    await sleep(1000);
  }
  browser = await chromium.launch();
  // The development server bundles dependencies on first use and may then reload the page.
  const page = await browser.newPage();
  for (const path of ["/kirjaudu", "/omat"]) {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  }
  await page.close();
});

after(async () => {
  await browser?.close();
});

/** Omat, signed in as the persona, on a phone. */
async function onOmat(persona, run, { prepare } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    await prepare?.(page);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await choosePersona(page, persona);
    await page.waitForURL(origin + "/omat");
    const main = page.getByRole("main");
    await main.getByRole("heading", { level: 2, name: "Henkilöt" }).waitFor();
    await run(page, main);
  } finally {
    await context.close();
  }
}

const group = (main, name) => main.getByRole("region", { name, exact: true });
const groups = (main) => main.getByRole("heading", { level: 2 }).allTextContents();

describe("AC-UI-013 — Omat shows the groups that apply", () => {
  it("AC-UI-013: lists a parent's children, each linking to their profile", async () => {
    await onOmat("Sanna Lehtinen", async (page, main) => {
      const people = group(main, "Henkilöt");
      for (const child of ["Eetu Lehtinen", "Iida Lehtinen"]) {
        const href = await people.getByRole("link", { name: child }).getAttribute("href");
        assert.match(href, /^\/omat\/henkilot\/[0-9a-f-]{36}$/);
      }
      assert.deepEqual(await groups(main), ["Ilmoittautumiset", "Tehtävät", "Henkilöt", "Tili"]);
      assert.deepEqual(await layoutProblems(page), []);

      await people.getByRole("link", { name: "Eetu Lehtinen" }).click();
      await page.waitForURL(/\/omat\/henkilot\/[0-9a-f-]{36}$/);
      await page.getByText("Toimit henkilön puolesta: Eetu Lehtinen").waitFor();
    });
  });

  it("AC-UI-013: leaves Tehtävät out for a teen and counts the waiting guardian request", async () => {
    await onOmat("Aino Koskinen", async (page, main) => {
      const row = group(main, "Henkilöt").getByRole("link", {
        name: "Kuka voi toimia puolestani",
      });
      await row.getByText("1 päätettävä pyyntö").waitFor();
      await row.getByText("Huoltajapyyntö odottaa päätöstäsi").waitFor();
      assert.deepEqual(await groups(main), ["Ilmoittautumiset", "Henkilöt", "Tili"]);
      assert.deepEqual(await layoutProblems(page), []);
    });
  });

  it("AC-UI-013: a creator without upcoming tasks can start a draft from Tehtävät", async () => {
    await onOmat(
      "Kaisa Nieminen",
      async (page, main) => {
        const tasks = group(main, "Tehtävät");
        await tasks.getByText("Ei tulevia tehtäviä.").waitFor();
        await tasks.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
        assert.deepEqual(await layoutProblems(page), []);

        await tasks.getByRole("link", { name: "Uusi kilpailu" }).press("Enter");
        await page.getByRole("heading", { name: "Uusi kilpailu", level: 1 }).waitFor();
        await page.getByLabel("Nimi").fill("Espoon Syysjudo 2027");
        await page.getByRole("radio", { name: "Muu" }).check({ force: true });
        await page.getByLabel("Alkaa (p.k.vvvv)").fill("2.10.2027");
        await page.getByLabel("Päättyy (p.k.vvvv)").fill("2.10.2027");
        await page.getByRole("button", { name: "Luo luonnos" }).press("Enter");

        await page.waitForURL(/\/hallinta\/kilpailut\/[0-9a-f-]{36}$/);
        await page.getByRole("heading", { name: "Espoon Syysjudo 2027", level: 1 }).waitFor();
        const tabs = page.getByRole("navigation", { name: "Kilpailun hallinta" });
        assert.equal(
          await tabs.getByRole("link", { name: "Asetukset" }).getAttribute("aria-current"),
          "page",
        );
      },
      {
        // Other browser suites can leave Kaisa with manager assignments on their new drafts.
        prepare: (page) =>
          page.route(
            (url) =>
              url.pathname === "/api/v1/manage/competitions" &&
              url.searchParams.get("staff") === "me",
            (route) => route.fulfill({ json: { items: [], nextCursor: null } }),
          ),
      },
    );
  });

  it("AC-UI-013: a Commission member can open the form from Tehtävät", async () => {
    await onOmat("Antti Salo", async (page, main) => {
      const tasks = group(main, "Tehtävät");
      await tasks.getByRole("link", { name: "Uusi kilpailu" }).click();
      await page.getByRole("heading", { name: "Uusi kilpailu", level: 1 }).waitFor();
    });
  });

  it("AC-UI-013: a Competition Manager sees their competition without a create action", async () => {
    await onOmat("Leena Virtanen", async (_page, main) => {
      const tasks = group(main, "Tehtävät");
      await tasks.getByRole("link", { name: /Espoon Kevätjudo 2027/ }).waitFor();
      await tasks.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
      assert.equal(await tasks.getByRole("link", { name: "Uusi kilpailu" }).count(), 0);
    });
  });

  it("AC-UI-013: lists an organizer's upcoming competition and links to all tasks", async () => {
    await onOmat("Antti Salo", async (page, main) => {
      const tasks = group(main, "Tehtävät");
      await tasks.getByRole("link", { name: "Uusi kilpailu" }).waitFor();
      await tasks.getByRole("link", { name: /Aurajoen Judo Open 2027/ }).waitFor();
      await tasks.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
      assert.deepEqual(await layoutProblems(page), []);
      const links = await tasks.getByRole("link").allTextContents();
      assert.ok(
        links.findIndex((text) => text.includes("Aurajoen Judo Open 2027")) <
          links.indexOf("Uusi kilpailu"),
      );
      assert.ok(links.indexOf("Uusi kilpailu") < links.indexOf("Kaikki tehtävät"));
      const shortcut = tasks.getByRole("link", { name: "Uusi kilpailu" });
      const style = await shortcut.getAttribute("class");
      assert.equal(await shortcut.locator("svg").count(), 1);
      await tasks.getByRole("link", { name: "Kaikki tehtävät" }).click();
      const create = page.getByRole("main").getByRole("link", { name: "Uusi kilpailu" });
      await create.waitFor();
      assert.equal(await create.getAttribute("class"), style);
      assert.equal(await create.locator("svg").count(), 1);
      await create.click();
      await page.getByRole("heading", { name: "Uusi kilpailu", level: 1 }).waitFor();
    });
  });
});

describe("Omat's groups (design-system.md §5.3)", () => {
  // Sanna has a task on the sample data's "today", so the empty list is made here.
  it("says that nothing is ahead to someone with only past tasks, and keeps the link", async () => {
    const prepare = (page) =>
      page.route("**/manage/competitions?*", (route) =>
        route.fulfill({ json: { items: [], nextCursor: null } }),
      );
    await onOmat(
      "Sanna Lehtinen",
      async (_page, main) => {
        const tasks = group(main, "Tehtävät");
        await tasks.getByText("Ei tulevia tehtäviä.").waitFor();
        await tasks.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
      },
      { prepare },
    );
  });

  it("moves focus to the greeting after sign-in only, not after a reload", async () => {
    await onOmat("Aino Koskinen", async (page, main) => {
      const greeting = main.getByRole("heading", { level: 1 });
      const focused = () => greeting.evaluate((heading) => heading === document.activeElement);
      assert.equal(await focused(), true);
      // The mark that asked for the focus is gone from the history entry.
      await page.waitForFunction(() => (history.state?.usr ?? null) === null);
      assert.equal(await focused(), true);

      await page.reload({ waitUntil: "networkidle" });
      await group(main, "Henkilöt").waitFor();
      assert.equal(await focused(), false);
    });
  });

  // The address changes a moment before Omat is drawn, and a link can be pressed in between.
  it("keeps a link pressed before the greeting is drawn (#876)", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    context.setDefaultTimeout(30_000);
    try {
      const page = await context.newPage();
      await page.addInitScript(() => {
        const replaceState = history.replaceState.bind(history);
        history.replaceState = (state, ...rest) => {
          replaceState(state, ...rest);
          if (state?.usr !== "mock-sign-in") return;
          queueMicrotask(() => document.querySelector('header a[href="/"]').click());
        };
      });
      await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Sanna Lehtinen" }).click();
      await page.getByRole("heading", { name: "Tulevat kilpailut" }).waitFor();
      assert.equal(page.url(), origin + "/");
    } finally {
      await context.close();
    }
  });

  // A request gives no access (BR-ID-031), so whoever it names is no person in the list.
  it("lists nobody for a pending guardian request", async () => {
    const prepare = (page) =>
      page.route("**/me/people", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const requests = [
          {
            id: "0193a5c0-0000-7000-8000-000000009999",
            firstName: "Aino",
            lastName: "Koskinen",
            state: "pending",
            createdAt: "2026-11-20T10:00:00+02:00",
            expiresAt: "2026-12-20T10:00:00+02:00",
            version: "1",
            canCancel: true,
          },
        ];
        await route.fulfill({ response, json: { ...body, requests } });
      });
    await onOmat(
      "Sanna Lehtinen",
      async (_page, main) => {
        const people = group(main, "Henkilöt");
        await people.getByRole("link", { name: "Eetu Lehtinen" }).waitFor();
        assert.equal(await people.getByRole("link", { name: /Aino/ }).count(), 0);
      },
      { prepare },
    );
  });

  it("claims neither people nor an empty task list when they can't be read", async () => {
    const prepare = async (page) => {
      await page.route("**/me/people", (route) => route.abort());
      await page.route("**/manage/competitions?*", (route) => route.abort());
    };
    await onOmat(
      "Sanna Lehtinen",
      async (_page, main) => {
        await group(main, "Henkilöt").getByRole("alert").waitFor();
        await group(main, "Tehtävät").getByRole("alert").waitFor();
        assert.equal(await main.getByText("Ei tulevia tehtäviä.").count(), 0);
        await group(main, "Henkilöt").getByRole("link", { name: "Kaikki henkilöt" }).waitFor();
      },
      { prepare },
    );
  });
});

describe("Omat while the tasks load (BR-UI-015)", () => {
  /** Where each link and heading of the page is now, hidden ones left out. */
  async function positions(main) {
    const found = new Map();
    for (const element of await main.locator("a, h1, h2").all()) {
      const box = await element.boundingBox();
      if (box) found.set(await element.textContent(), Math.round(box.y));
    }
    return found;
  }

  for (const [persona, expected] of [
    ["Aino Koskinen", ["Ilmoittautumiset", "Henkilöt", "Tili"]],
    ["Leena Virtanen", ["Ilmoittautumiset", "Tehtävät", "Henkilöt", "Tili"]],
  ]) {
    it(`moves nothing shown to ${persona} when the tasks arrive`, async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      context.setDefaultTimeout(30_000);
      try {
        const page = await context.newPage();
        await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
        await choosePersona(page, persona);
        await page.waitForURL(origin + "/omat");
        await page.getByRole("heading", { level: 2, name: "Henkilöt" }).waitFor();

        const held = Promise.withResolvers();
        await page.route("**/manage/competitions?*", async (route) => {
          await held.promise;
          await route.continue();
        });
        const asked = page.waitForRequest("**/manage/competitions?*");
        await page.goto(origin + "/omat");
        await asked;
        const main = page.getByRole("main");
        const registrations = group(main, "Ilmoittautumiset");
        await registrations.getByRole("status").waitFor({ state: "detached" });
        const before = await positions(main);
        assert.ok(before.has("Kaikki ilmoittautumiset"));
        assert.deepEqual(await groups(main), ["Ilmoittautumiset", "Tehtävät"]);

        held.resolve();
        await group(main, "Henkilöt").getByRole("link", { name: "Kaikki henkilöt" }).waitFor();
        await page.waitForLoadState("networkidle");
        assert.deepEqual(await groups(main), expected);
        const after = await positions(main);
        // Tehtävät goes for someone who manages nothing: its heading is not a row to tap.
        for (const [name, y] of before) {
          if (name !== "Tehtävät") assert.equal(after.get(name), y, `${name} moved`);
        }
      } finally {
        await context.close();
      }
    });
  }
});
