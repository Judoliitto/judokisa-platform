// AC-UI-008, AC-UI-009, AC-UI-010 and AC-UI-012 (design-system.md §8): the navigation in a real
// browser, against the running local stack started with the sample data's "today" (README.md).
/* global fetch, AbortSignal, document -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { layoutProblems } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const phone = { width: 390, height: 844 };
const web = { width: 1440, height: 900 };
// The names are the pages' titles in the catalogue, so a rename carries over.
const fi = JSON.parse(
  readFileSync(new URL("../../apps/web/src/i18n/messages/fi.json", import.meta.url), "utf8"),
);
const video = "/kilpailut/lahden-marraskuun-judo-2026/video";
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
  await withPage(phone, async (page) => {
    for (const path of ["/", "/omat", "/kirjaudu", video]) {
      await page.goto(origin + path, { waitUntil: "networkidle" });
    }
  });
});

after(async () => {
  await browser?.close();
});

async function withPage(viewport, run) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000);
  try {
    return await run(await context.newPage());
  } finally {
    await context.close();
  }
}

const open = (page, path) => page.goto(origin + path, { waitUntil: "networkidle" });
const bar = (page) => page.locator("nav[data-bottom-nav]");
const barValikko = (page) => bar(page).getByRole("button", { name: "Valikko" });
const headerValikko = (page) => page.getByRole("banner").getByRole("button", { name: "Valikko" });
const valikko = (page) => page.getByRole("dialog", { name: "Valikko" });
const current = (page) => bar(page).locator("[aria-current=page]").allTextContents();

describe("AC-UI-008 — The bottom bar is the same signed out", () => {
  it("AC-UI-008: shows the four items, marks the page and invites to sign in on Omat", async () => {
    await withPage(phone, async (page) => {
      await open(page, "/");
      const navigation = page.getByRole("navigation", { name: "Päävalikko" });
      await navigation.waitFor();
      assert.ok(await bar(page).isVisible());
      assert.deepEqual(await navigation.getByRole("link").allTextContents(), [
        "Kilpailut",
        "Haku",
        "Omat",
      ]);
      assert.ok(await barValikko(page).isVisible());
      assert.deepEqual(await current(page), ["Kilpailut"]);
      // At the bottom of the screen.
      const box = await bar(page).boundingBox();
      assert.equal(Math.round(box.y + box.height), phone.height);

      await bar(page).getByRole("link", { name: "Omat" }).click();
      await page.getByRole("heading", { level: 1, name: "Omat" }).waitFor();
      await page.getByText("Et ole kirjautunut sisään.").waitFor();
      await page.getByRole("main").getByRole("link", { name: "Kirjaudu" }).waitFor();
      assert.deepEqual(await current(page), ["Omat"]);
      assert.deepEqual(await layoutProblems(page), []);
    });
  });
});

describe("AC-UI-009 — Valikko by keyboard", () => {
  it("AC-UI-009: Sanna opens Valikko, stays in it, and Escape returns to its button", async () => {
    await withPage(phone, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Sanna Lehtinen" }).click();
      await page.getByText("Kirjautuneena Sanna Lehtinen").waitFor();

      await barValikko(page).focus();
      await page.keyboard.press("Enter");
      const sheet = valikko(page);
      await sheet.waitFor();
      const inside = () => sheet.evaluate((node) => node.contains(document.activeElement));
      await sheet.getByText("Lahden Marraskuun Judo 2026").waitFor();
      assert.ok(await inside(), "focus moved into Valikko");

      const personal = sheet.getByRole("list", { name: "Sanna Lehtinen" });
      assert.deepEqual(await personal.getByRole("link").allTextContents(), [
        "Omat",
        "Omat henkilöt",
        "Kuka voi toimia puolestani",
        "Omat tiedot",
        "Omat ilmoittautumiset",
        "Omat kilpailut",
        "Tili",
      ]);
      await sheet
        .getByRole("list", { name: "Tehtävät" })
        .getByRole("link", { name: /Lahden Marraskuun Judo 2026/ })
        .waitFor();
      for (let i = 0; i < 20; i += 1) {
        await page.keyboard.press("Tab");
        assert.ok(await inside(), `focus left Valikko after ${String(i + 1)} tabs`);
      }

      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
      // Focus returns once the sheet has gone.
      await page.waitForFunction(
        () =>
          document.activeElement?.textContent === "Valikko" &&
          document.activeElement.closest("nav[data-bottom-nav]") !== null,
      );
    });
  });
});

describe("AC-UI-010 — The bar steps aside, navigation stays", () => {
  for (const [name, path, viewport] of [
    ["on the video page", video, phone],
    ["on a low screen", "/", { width: 844, height: 390 }],
  ]) {
    it(`AC-UI-010: ${name} the header has the Valikko button`, async () => {
      await withPage(viewport, async (page) => {
        await open(page, path);
        await headerValikko(page).waitFor();
        assert.equal(await bar(page).isVisible(), false);
        await headerValikko(page).click();
        await valikko(page).waitFor();
        // The bar's links are there too, so nothing is out of reach (BR-UI-011).
        for (const link of ["Kilpailut", "Haku", "Omat"]) {
          await valikko(page).getByRole("link", { name: link, exact: true }).waitFor();
        }
      });
    });
  }
});

describe("Haku (ux-brief.md §3b)", () => {
  it("finds a competition by its town and opens it", async () => {
    await withPage(phone, async (page) => {
      await open(page, "/");
      await bar(page).getByRole("link", { name: "Haku" }).click();
      await page.getByRole("heading", { level: 1, name: "Haku" }).waitFor();
      await page.getByRole("searchbox", { name: "Hae kilpailua" }).fill("Lahti");
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: /Lahden Marraskuun Judo 2026/ }).waitFor();
      assert.equal(new URL(page.url()).search, "?q=Lahti");
      assert.deepEqual(await current(page), ["Haku"]);
    });
  });
});

describe("the web header and account menu (design-system.md §5.3)", () => {
  it("shows Leena's tasks in the account menu and signs her out", async () => {
    await withPage({ width: 1440, height: 900 }, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Leena Virtanen" }).click();
      await page.getByText("Kirjautuneena Leena Virtanen").waitFor();
      assert.equal(await bar(page).isVisible(), false);
      const account = page.getByRole("banner").getByRole("button", { name: /Leena Virtanen/ });
      await account.focus();
      await page.keyboard.press("Enter");
      const menu = page.getByRole("menu");
      await menu.getByRole("menuitem", { name: /Espoon Kevätjudo 2027/ }).waitFor();
      await menu.getByRole("menuitem", { name: "Kirjaudu ulos" }).click();
      await page.getByRole("banner").getByRole("link", { name: "Kirjaudu" }).waitFor();
    });
  });
});

describe("Tehtävät (ux-brief.md §3b)", () => {
  async function signInLeena(page) {
    await open(page, "/kirjaudu");
    await page.getByRole("button", { name: "Leena Virtanen" }).click();
    await page.getByText("Kirjautuneena Leena Virtanen").waitFor();
  }

  it("lists no competitions for an Administrator who is staff of none", async () => {
    await withPage(phone, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Kaisa Nieminen" }).click();
      await page.getByText("Kirjautuneena Kaisa Nieminen").waitFor();
      await bar(page).getByRole("link", { name: "Omat" }).click();
      // The link to the management list stays: she manages every competition.
      await page.getByRole("link", { name: "Kaikki omat kilpailut" }).waitFor();
      const main = page.getByRole("main");
      await main.getByText("Sinulla ei ole tulevia kilpailutehtäviä.").waitFor();
      await barValikko(page).click();
      await valikko(page).getByRole("link", { name: "Omat kilpailut", exact: true }).waitFor();
      assert.equal(await valikko(page).getByRole("list", { name: "Tehtävät" }).count(), 0);
    });
  });

  it("is read again on arriving at Omat, not on leaving it", async () => {
    await withPage(phone, async (page) => {
      let reads = 0;
      const isRead = (request) => {
        const { pathname, searchParams } = new URL(request.url());
        return pathname.endsWith("/manage/competitions") && searchParams.get("when") === "upcoming";
      };
      page.on("request", (request) => {
        if (isRead(request)) reads += 1;
      });
      // An expected read is waited for itself: the link can still be on screen from before,
      // and the network can be idle before the request starts.
      const afterRead = async (action) => {
        const read = page.waitForRequest(isRead);
        await Promise.all([read, action()]);
      };
      await afterRead(() => signInLeena(page));
      const settled = () => page.waitForLoadState("networkidle");
      const arrive = async () => {
        await afterRead(() => bar(page).getByRole("link", { name: "Omat" }).click());
        await page.getByRole("link", { name: "Kaikki omat kilpailut" }).waitFor();
        await settled();
      };
      await settled();
      const signedIn = reads;
      await arrive();
      assert.equal(reads, signedIn + 1);
      await bar(page).getByRole("link", { name: "Kilpailut" }).click();
      await page.waitForURL(`${origin}/`);
      await settled();
      assert.equal(reads, signedIn + 1);
      await arrive();
      assert.equal(reads, signedIn + 2);
    });
  });

  it("keeps the links to my competitions when their details can't be read", async () => {
    await withPage(phone, async (page) => {
      await page.route("**/competitions/*/staff", (route) => route.abort());
      await signInLeena(page);
      await bar(page).getByRole("link", { name: "Omat" }).click();
      await page.getByRole("main").getByRole("alert").waitFor();
      await page.getByRole("link", { name: "Kaikki omat kilpailut" }).waitFor();
      await barValikko(page).click();
      await valikko(page).getByRole("link", { name: "Omat kilpailut", exact: true }).waitFor();
    });
  });
});

describe("AC-UI-012 — A subpage leads back to the page above it", () => {
  const people = fi.myPeople.title;
  const omat = fi.omat.title;

  /** Sanna signed in, on Eetu's profile opened from its address, with no history behind it. */
  async function onEetusProfile(viewport, run) {
    await withPage(viewport, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Sanna Lehtinen" }).click();
      await page.getByText("Kirjautuneena Sanna Lehtinen").waitFor();
      await open(page, "/omat/henkilot");
      const href = await page
        .getByRole("article", { name: "Eetu Lehtinen" })
        .locator('a[href^="/omat/henkilot/"]:not([href$="kuka-voi-toimia"])')
        .first()
        .getAttribute("href");
      await open(page, href);
      await page.getByRole("heading", { level: 1 }).waitFor();
      await run(page);
    });
  }

  const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true });
  // Omat greets the person, so it is told by its address.
  async function onOmat(page) {
    await page.waitForURL(`${origin}/omat`);
    await page.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
  }
  const main = (page) => page.getByRole("main");
  const header = (page) => page.getByRole("banner");
  const arrow = (page, name) =>
    header(page).getByRole("link", { name: fi.common.backTo.replace("{name}", name) });

  /** The link is above the title, and the first thing in the page's content. */
  async function isAboveTitle(page, link) {
    const [linkBox, titleBox] = await Promise.all([
      link.boundingBox(),
      main(page).getByRole("heading", { level: 1 }).boundingBox(),
    ]);
    assert.ok(linkBox.y + linkBox.height <= titleBox.y + 1, "the link is above the title");
  }

  it("AC-UI-012: on the web a link above the title names the page above", async () => {
    await onEetusProfile(web, async (page) => {
      const toPeople = main(page).getByRole("link", { name: people, exact: true });
      await toPeople.waitFor();
      await isAboveTitle(page, toPeople);
      assert.equal(
        await header(page)
          .getByRole("link", { name: /^Takaisin/ })
          .count(),
        0,
      );
      assert.deepEqual(await layoutProblems(page), []);
      // By keyboard.
      await toPeople.focus();
      await page.keyboard.press("Enter");
      await heading(page, people).waitFor();

      const toOmat = main(page).getByRole("link", { name: omat, exact: true });
      await isAboveTitle(page, toOmat);
      await toOmat.click();
      await onOmat(page);
      await main(page)
        .getByRole("link", { name: omat, exact: true })
        .waitFor({ state: "detached" });
    });
  });

  it("AC-UI-012: on a phone Back is in the header, with no link above the title", async () => {
    await onEetusProfile(phone, async (page) => {
      const none = async (name) => {
        assert.equal(await main(page).getByRole("link", { name, exact: true }).count(), 0);
      };
      await arrow(page, people).waitFor();
      await none(people);
      await arrow(page, people).click();
      await heading(page, people).waitFor();
      await none(omat);
      await arrow(page, omat).click();
      await onOmat(page);
      // The arrow goes once Omat has rendered, which may be after the address changes.
      await header(page)
        .getByRole("link", { name: /^Takaisin/ })
        .waitFor({ state: "detached" });
    });
  });
});
