// AC-UI-008 to AC-UI-012 (design-system.md §8): the navigation in a real
// browser, against the running local stack started with the sample data's "today" (README.md).
/* global fetch, AbortSignal, document, window, performance, MutationObserver, getComputedStyle
   -- Node.js 24 globals; the rest in the browser */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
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

/**
 * Waits for Omat after signing in: its address is there before it is drawn, and its heading takes
 * the focus just after. Focus moved or a menu opened before that is undone.
 */
async function arriveOnOmat(page) {
  await page.waitForURL(origin + "/omat");
  await page.getByRole("main").getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
  await page.getByRole("main").locator("h1:focus").waitFor();
}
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

describe("The code of the dialogs", () => {
  it("is not loaded with the page, but when a finger or the focus is on a button", async () => {
    for (const reach of ["pointerdown", "focusin"]) {
      await withPage(phone, async (page) => {
        const asked = [];
        page.on("request", (request) => {
          if (request.url().includes("DialogFrame")) asked.push(request.url());
        });
        await open(page, "/");
        await bar(page).getByRole("link", { name: "Haku" }).dispatchEvent(reach);
        await sleep(300);
        assert.deepEqual(asked, [], "not with the page, nor for a link");
        const request = page.waitForRequest((request) => request.url().includes("DialogFrame"));
        await barValikko(page).dispatchEvent(reach);
        await request;
        assert.equal(await valikko(page).count(), 0);
      });
    }
  });

  it("leaves the page working without a connection, and Valikko opens once there is one", async () => {
    await withPage(phone, async (page) => {
      await page.route(/DialogFrame/, (route) => route.abort());
      await open(page, "/");
      const failed = page.waitForEvent("requestfailed");
      await barValikko(page).click();
      await failed;
      await bar(page).locator("button[aria-expanded=false]").waitFor();
      assert.ok(await page.getByRole("heading", { level: 1 }).isVisible());
      await page.unroute(/DialogFrame/);
      await barValikko(page).click();
      await valikko(page).waitFor();
    });
  });

  it("brings the account menu by itself once there is a connection again", async () => {
    await withPage(web, async (page) => {
      const account = page.getByRole("banner").getByRole("button", { name: /Leena Virtanen/ });
      let refused = 0;
      await page.route(/AccountMenu/, (route) => {
        refused += 1;
        return route.abort();
      });
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Leena Virtanen" }).click();
      await arriveOnOmat(page);
      assert.equal(await account.count(), 0);
      assert.ok(refused > 0);
      await page.unroute(/AccountMenu/);
      await account.click();
      await page.getByRole("menuitem", { name: "Kirjaudu ulos" }).waitFor();
    });
  });
});

describe("AC-UI-009 — Valikko by keyboard", () => {
  it("AC-UI-009: Sanna opens Valikko, stays in it, and Escape returns to its button", async () => {
    await withPage(phone, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Sanna Lehtinen" }).click();
      await arriveOnOmat(page);

      await barValikko(page).focus();
      await page.keyboard.press("Enter");
      const sheet = valikko(page);
      await sheet.waitFor();
      const inside = () => sheet.evaluate((node) => node.contains(document.activeElement));
      await sheet.getByText("Lahden Marraskuun Judo 2026").waitFor();
      assert.ok(await inside(), "focus moved into Valikko");

      const personal = sheet.getByRole("list", { name: "Sanna Lehtinen" });
      assert.deepEqual(await personal.getByRole("link").allTextContents(), [
        fi.myRegistrations.title,
        fi.nav.people,
        fi.nav.profile,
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
      await page.getByRole("searchbox", { name: "Hae kilpailuja ja kilpailijoita" }).fill("Lahti");
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: /Lahden Marraskuun Judo 2026/ }).waitFor();
      assert.equal(new URL(page.url()).search, "");
      assert.deepEqual(await current(page), ["Haku"]);
    });
  });
});

describe("the web header and account menu (design-system.md §5.3)", () => {
  it("shows Leena's tasks in the account menu and signs her out", async () => {
    await withPage({ width: 1440, height: 900 }, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Leena Virtanen" }).click();
      await arriveOnOmat(page);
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

describe("AC-UI-011 — The menus list shortcuts, not Omat itself", () => {
  const personal = [fi.myRegistrations.title, fi.nav.people, fi.nav.profile];
  const task = /Espoon Kevätjudo 2027/;

  async function asLeena(viewport, run) {
    await withPage(viewport, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Leena Virtanen" }).click();
      await arriveOnOmat(page);
      await run(page);
    });
  }

  it("AC-UI-011: the account menu lists the personal links and the tasks", async () => {
    await asLeena(web, async (page) => {
      await page
        .getByRole("banner")
        .getByRole("button", { name: /Leena Virtanen/ })
        .click();
      const menu = page.getByRole("menu");
      await menu.getByRole("menuitem", { name: task }).waitFor();
      const items = await menu.getByRole("menuitem").allTextContents();
      assert.deepEqual(items.slice(0, 3), personal);
      assert.deepEqual(items.slice(-2), ["Kaikki tehtävät", "Kirjaudu ulos"]);
      // Between them only the competitions themselves.
      const names = [fi.omat.title, fi.whoCanAct.ownTitle, fi.omat.signInDetails];
      for (const item of items) assert.ok(!names.includes(item), `${item} is in the menu`);
      assert.equal(await menu.locator('a[href="/omat"], a[href="/kirjaudu"]').count(), 0);
      assert.equal(await menu.locator('a[href$="kuka-voi-toimia"]').count(), 0);
    });
  });

  /** The open Valikko's personal links and tasks, and whether it has the bar's links. */
  async function assertValikko(page, { barLinks }) {
    const sheet = valikko(page);
    const mine = sheet.getByRole("list", { name: "Leena Virtanen" });
    await mine.waitFor();
    assert.deepEqual(
      await mine.getByRole("link").allTextContents(),
      barLinks ? [fi.omat.title, ...personal] : personal,
    );
    const tasks = sheet.getByRole("list", { name: "Tehtävät" });
    await tasks.getByRole("link", { name: task }).waitFor();
    await tasks.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
    for (const name of [fi.nav.competitions, fi.nav.search, fi.omat.title]) {
      assert.equal(
        await sheet.getByRole("link", { name, exact: true }).count(),
        barLinks ? 1 : 0,
        name,
      );
    }
    assert.equal(await sheet.locator('a[href="/kirjaudu"]').count(), 0);
    assert.equal(await sheet.locator('a[href$="kuka-voi-toimia"]').count(), 0);
  }

  it("AC-UI-011: Valikko from the bar has the same, and none of the bar's links", async () => {
    await asLeena(phone, async (page) => {
      await barValikko(page).click();
      await assertValikko(page, { barLinks: false });
    });
  });

  it("AC-UI-011: Valikko from the header also lists Kilpailut, Haku and Omat", async () => {
    await asLeena(phone, async (page) => {
      await open(page, video);
      assert.equal(await bar(page).isVisible(), false);
      await headerValikko(page).click();
      await assertValikko(page, { barLinks: true });
    });
  });
});

describe("Tehtävät (ux-brief.md §3b)", () => {
  async function signInLeena(page) {
    await open(page, "/kirjaudu");
    await page.getByRole("button", { name: "Leena Virtanen" }).click();
    await arriveOnOmat(page);
  }

  it("lists no competitions for an Administrator who is staff of none", async () => {
    // Earlier test files create drafts as Kaisa, which makes her their manager; the sample
    // data gives her no staff role.
    const db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    try {
      await db.query(
        "DELETE FROM competition_staff WHERE account_id = '0193a5c0-0000-7000-8000-000000004108'",
      );
    } finally {
      await db.end();
    }
    await withPage(phone, async (page) => {
      await open(page, "/kirjaudu");
      await page.getByRole("button", { name: "Kaisa Nieminen" }).click();
      await page.waitForURL(origin + "/omat");
      // The link to the management list stays: she manages every competition.
      await page.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
      const main = page.getByRole("main");
      await main.getByText("Ei tulevia tehtäviä.").waitFor();
      await barValikko(page).click();
      // Staff of no competition: "Tehtävät" holds only the link to them all.
      const tasks = valikko(page).getByRole("list", { name: "Tehtävät" });
      await tasks.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
      assert.equal(await tasks.getByRole("link").count(), 1);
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
      const settled = () => page.waitForLoadState("networkidle");
      const arrive = async () => {
        await afterRead(() => bar(page).getByRole("link", { name: "Omat" }).click());
        await page.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
        await settled();
      };
      const leave = async () => {
        await bar(page).getByRole("link", { name: "Kilpailut" }).click();
        await page.waitForURL(`${origin}/`);
        await settled();
      };
      await signInLeena(page);
      await leave();
      await arrive();
      const beforeLeaving = reads;
      await leave();
      assert.equal(reads, beforeLeaving);
      await arrive();
      assert.equal(reads, beforeLeaving + 1);
    });
  });

  it("keeps the link to all tasks when the competitions' details can't be read", async () => {
    await withPage(phone, async (page) => {
      await page.route("**/competitions/*/staff", (route) => route.abort());
      await signInLeena(page);
      await page.getByRole("main").getByRole("alert").waitFor();
      await page.getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
      await barValikko(page).click();
      await valikko(page).getByRole("link", { name: "Kaikki tehtävät" }).waitFor();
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
      await page.waitForURL(origin + "/omat");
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

describe("AC-UI-012 — the account page leads back to Omat only when signed in", () => {
  const above = (page, name) => page.getByRole("main").getByRole("link", { name, exact: true });
  const arrow = (page, name) => page.getByRole("banner").getByRole("link", { name, exact: true });
  const languages = [
    { path: "/kirjaudu", omat: "/omat", title: "Omat", back: "Takaisin: Omat" },
    { path: "/en/kirjaudu", omat: "/en/omat", title: "My page", back: "Back: My page" },
  ];

  for (const [name, viewport] of [
    ["web", web],
    ["phone", phone],
  ]) {
    it(`AC-UI-012: on the ${name}, signed out and signed in`, async () => {
      await withPage(viewport, async (page) => {
        const backLinks = async ({ title, back }) => [
          await above(page, title).filter({ visible: true }).count(),
          await arrow(page, back).filter({ visible: true }).count(),
        ];
        for (const language of languages) {
          await open(page, language.path);
          assert.deepEqual(await backLinks(language), [0, 0], `signed out, ${language.path}`);
        }
        await open(page, "/kirjaudu");
        await page.getByRole("button", { name: "Sanna Lehtinen" }).click();
        await page.waitForURL(origin + "/omat");
        for (const language of languages) {
          await open(page, language.path);
          const link = (viewport === web ? above : arrow)(
            page,
            viewport === web ? language.title : language.back,
          );
          await link.waitFor();
          assert.deepEqual(await backLinks(language), viewport === web ? [1, 0] : [0, 1]);
          assert.deepEqual(await layoutProblems(page), []);
          await link.click();
          await page.waitForURL(origin + language.omat);
        }
      });
    });
  }
});

describe("a tap is answered at once (design-system.md §5)", () => {
  const competition = "/kilpailut/turun-syysjudo-2026";
  const link = (page) => page.locator(`main a[href="${competition}"]`).first();
  const sign = (page) => page.locator("[data-navigation-progress]");

  /**
   * Opens the calendar on a phone and lists what asks for the next page's data. With `isSlow`,
   * the answer is held back until `answer()`.
   */
  async function withCalendar({ isSlow = true, ...options }, run) {
    const context = await browser.newContext({ viewport: phone, hasTouch: true, ...options });
    context.setDefaultTimeout(30_000);
    try {
      const page = await context.newPage();
      await open(page, "/?menneet=1");
      // A prefetch passes Playwright's routes by, so the requests are listened for instead.
      const asked = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === `${competition}.data`) asked.push(request.url());
      });
      let answer;
      const answered = new Promise((resolve) => (answer = resolve));
      // Playwright's routing stops early fetching, so it is on only where it is needed.
      if (isSlow) {
        await page.route(
          (url) => url.pathname === `${competition}.data`,
          async (route) => {
            await answered;
            await route.continue();
          },
        );
      }
      return await run(page, { asked, answer });
    } finally {
      await context.close();
    }
  }

  it("shows the loading sign until the next page is there, and moves nothing", async () => {
    await withCalendar({}, async (page, { answer }) => {
      const heading = page.locator("main h1");
      // Before measuring, so that the tap itself doesn't scroll.
      await link(page).scrollIntoViewIfNeeded();
      const before = await heading.boundingBox();
      await page.evaluate(() => {
        document.addEventListener("click", () => {
          const tapped = performance.now();
          new MutationObserver((records, observer) => {
            if (!document.querySelector("[data-navigation-progress]")) return;
            window.signAfter = performance.now() - tapped;
            observer.disconnect();
          }).observe(document.body, { childList: true, subtree: true });
        });
      });

      await link(page).tap();
      await sign(page).waitFor();
      const after = await page.evaluate(() => window.signAfter);
      assert.ok(after < 200, `the sign came ${String(after)} ms after the tap`);
      assert.deepEqual(await heading.boundingBox(), before);
      // A wait that is long enough to notice is said to a screen reader too.
      const announced = page.locator("[aria-live=polite]", { hasText: fi.common.loadingPage });
      await announced.waitFor();

      answer();
      await page
        .getByRole("heading", { level: 1, name: "Turun Syysjudo 2026 (testi: tulokset)" })
        .waitFor();
      await sign(page).waitFor({ state: "detached" });
      assert.equal(await announced.count(), 0);
    });
  });

  it("keeps the sign still for who prefers reduced motion", async () => {
    for (const [reducedMotion, moves] of [
      ["no-preference", true],
      ["reduce", false],
    ]) {
      await withCalendar({ reducedMotion }, async (page, { answer }) => {
        await link(page).tap();
        await sign(page).waitFor();
        const name = await sign(page)
          .locator("div")
          .evaluate((part) => getComputedStyle(part).animationName);
        assert.equal(name !== "none", moves, `${reducedMotion}: ${name}`);
        answer();
      });
    }
  });

  it("fetches nothing early for a link that is already being opened", async () => {
    // Both are quicker than the wait before an early fetch.
    for (const how of ["tap", "click"]) {
      await withCalendar({}, async (page, { answer }) => {
        await link(page)[how]();
        await sign(page).waitFor();
        await sleep(500);
        // Playwright's routing hides an early fetch from the requests, so its tag is looked for.
        const early = page.locator(`link[rel=prefetch][href*="${competition}.data"]`);
        assert.equal(await early.count(), 0, `a ${how} fetched the page a second time`);
        answer();
      });
    }
  });

  it("fetches the next page for a finger held on its link, but not for a swipe", async () => {
    await withCalendar({ isSlow: false }, async (page, { asked }) => {
      const session = await page.context().newCDPSession(page);
      await link(page).scrollIntoViewIfNeeded();
      const box = await link(page).boundingBox();
      const point = { x: box.x + 20, y: box.y + box.height / 2 };
      const touch = (type, ...touchPoints) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints });

      // A swipe that starts on the link, as when scrolling the list.
      await touch("touchStart", point);
      for (let step = 1; step <= 6; step += 1) {
        await touch("touchMove", { x: point.x, y: point.y - step * 30 });
      }
      await touch("touchEnd");
      await sleep(500);
      assert.deepEqual(asked, []);

      await link(page).scrollIntoViewIfNeeded();
      const again = await link(page).boundingBox();
      await touch("touchStart", { x: again.x + 20, y: again.y + again.height / 2 });
      const deadline = Date.now() + 10_000;
      while (asked.length === 0) {
        assert.ok(Date.now() < deadline, "nothing was fetched while the finger was on the link");
        await sleep(50);
      }
      assert.equal(new URL(page.url()).pathname, "/");
      await touch("touchCancel");
    });
  });
});
