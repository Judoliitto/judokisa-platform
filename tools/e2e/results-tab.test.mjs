// The Tulokset tab of a competition (features/results-interface.md §5) in the browser, against
// the running local stack with the demo results of Turun Syysjudo 2026: AC-RES-001, AC-RES-002
// and AC-RES-017, and that what is searched for is in no address (BR-REC-011).
/* global window, document -- the browser's, inside page functions */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const COMPETITION = "/kilpailut/turun-syysjudo-2026";
const RESULTS = `${COMPETITION}/tulokset`;
const SEARCH = "Hae kilpailijaa, seuraa tai painoluokkaa";

let browser;

before(async () => {
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

async function withPage(path, run, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    const addresses = [];
    page.on("request", (request) => addresses.push(request.url()));
    const response = await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
    await run(page, response, addresses);
  } finally {
    await context.close();
  }
}

/** The card of a class, by its title. */
const card = (page, title) =>
  page.getByRole("article").filter({ has: page.getByRole("link", { name: new RegExp(title) }) });

const chips = (page) => page.getByRole("navigation", { name: "Sarja", exact: true });

describe("AC-RES-001 — Placements of every class", () => {
  it("AC-RES-001: the tab lists classes with places 1–3, one category at a time or all", async () => {
    await withPage(COMPETITION, async (page) => {
      await page.getByRole("link", { name: "Tulokset", exact: true }).click();
      await page.waitForURL(`${origin}${RESULTS}`);
      // All classes at first, from the first chip (BR-CMP-005).
      await page.getByRole("article").nth(17).waitFor();
      assert.equal(await page.getByRole("article").count(), 18);
      const first = chips(page).getByRole("link").first();
      assert.equal(await first.textContent(), "Kaikki");
      assert.equal(await first.getAttribute("aria-current"), "page");

      await chips(page).getByRole("link", { name: /T18/ }).click();
      await page.waitForURL(`${origin}${RESULTS}?sarja=T18`);
      const t18 = card(page, "T18 −57 kg");
      await t18.waitFor();
      // Two thirds, and no one placed lower.
      assert.deepEqual(
        await t18.getByRole("img").evaluateAll((all) => all.map((one) => one.ariaLabel)),
        ["1. sija", "2. sija", "3. sija", "3. sija"],
      );
      assert.equal(
        await t18.getByRole("link", { name: /T18 −57 kg/ }).getAttribute("href"),
        `${RESULTS}/t18-57`,
      );

      await chips(page).getByRole("link", { name: "Kaikki" }).click();
      await page.waitForURL(`${origin}${RESULTS}?sarja=kaikki`);
      await page.getByRole("article").nth(17).waitFor();
      assert.equal(await page.getByRole("article").count(), 18);
    });
  });

  for (const [prefix, first] of [
    ["", "Tulokset"],
    ["/en", "Results"],
  ]) {
    it(`BR-CMP-005: ${first} is the first tab of the completed competition`, async () => {
      await withPage(`${prefix}${COMPETITION}`, async (page) => {
        const tab = page.getByRole("link", { name: first, exact: true });
        const tabs = page.getByRole("navigation").filter({ has: tab });
        assert.equal((await tabs.getByRole("link").first().textContent()).trim(), first);
      });
    });
  }

  it("AC-RES-001: the server renders the classes without JavaScript", async () => {
    await withPage(
      `${RESULTS}?sarja=kaikki`,
      async (page) => {
        assert.equal(await page.getByRole("article").count(), 18);
      },
      { javaScriptEnabled: false },
    );
  });

  it("finds by name and club at every place, and keeps the text out of the address", async () => {
    await withPage(RESULTS, async (page, _, addresses) => {
      await page.getByRole("searchbox", { name: SEARCH }).fill("Oona Pihlaj");
      await page.getByRole("heading", { name: "Kilpailijat (1)" }).waitFor();
      assert.equal(await chips(page).count(), 0);
      await page.getByRole("searchbox", { name: SEARCH }).fill("Virtahepo");
      await page.getByText("Ei osumia haulla ”Virtahepo”.").first().waitFor();
      await page.keyboard.press("Enter");
      assert.equal(page.url(), `${origin}${RESULTS}`);
      for (const address of addresses) {
        assert.doesNotMatch(decodeURIComponent(address), /pihlaj|virtahepo/i);
      }
      // Cleared, the classes are back.
      await page.getByRole("searchbox", { name: SEARCH }).fill("");
      await chips(page).waitFor();
    });
  });

  it("finds who got no place, with the class and no match result", async () => {
    await withPage(RESULTS, async (page) => {
      await page.getByRole("searchbox", { name: SEARCH }).fill("Kaarlo Sammalkorpi");
      const row = page.getByRole("listitem").filter({ hasText: "Kaarlo Sammalkorpi" });
      await row.getByText("Ei sijoitusta").waitFor();
      assert.equal(await row.getByRole("img").count(), 0);
      assert.equal(
        await row.getByRole("link", { name: /P11 −50 kg/ }).getAttribute("href"),
        `${RESULTS}/p11-50`,
      );
    });
  });

  it("announces the number of hits in a status that is in the page before the search", async () => {
    await withPage(RESULTS, async (page) => {
      const status = page.getByRole("status");
      await status.waitFor({ state: "attached" });
      assert.equal(await status.textContent(), "");
      // The same element, so that a screen reader is already listening to it.
      const before = await status.elementHandle();
      await page.getByRole("searchbox", { name: SEARCH }).fill("Oona Pihlaj");
      await page.getByRole("heading", { name: "Kilpailijat (1)" }).waitFor();
      assert.match(await before.textContent(), /^Osumat: kilpailijoita 1,/);
    });
  });

  it("AC-RES-001: an unfinished class is only its heading, in its weight's place", async () => {
    await withPage(`${RESULTS}?sarja=P15`, async (page) => {
      const p15 = page.getByRole("article");
      await p15.nth(2).waitFor();
      assert.match(await p15.first().textContent(), /^P15 −38 kg\s*Kesken · 7 kilpailijaa$/);
      assert.equal(await p15.first().getByRole("listitem").count(), 0);
    });
  });

  for (const [width, isBeside] of [
    [390, false],
    [767, false],
    [768, true],
    [1440, true],
  ]) {
    it(`the search is ${isBeside ? "beside" : "under"} the view switch at ${String(width)} px`, async () => {
      const viewport = { width, height: 844 };
      const check = async (page) => {
        const views = await page.getByRole("navigation", { name: "Tulosten näkymä" }).boundingBox();
        const search = await page.getByRole("search").boundingBox();
        const categories = await chips(page).boundingBox();
        assert.equal(search.y < views.y + views.height, isBeside);
        // On a row of its own it is as wide as the chips' row.
        if (!isBeside) assert.equal(search.width, categories.width);
      };
      await withPage(RESULTS, check, { viewport });
    });
  }

  it("the overview of the completed competition leads to the results", async () => {
    await withPage(COMPETITION, async (page) => {
      await page.getByText("18 painoluokkaa · 104 kilpailijaa", { exact: true }).waitFor();
      await page.getByRole("link", { name: "Katso tulokset" }).click();
      await page.waitForURL(`${origin}${RESULTS}`);
    });
  });

  it("the page does not scroll sideways at 390 px", async () => {
    await withPage(`${RESULTS}?sarja=kaikki`, async (page) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(overflow <= 0, `${String(overflow)} px too wide`);
    });
  });
});

describe("AC-RES-002 — No results, no tab", () => {
  for (const slug of ["lahden-marraskuun-judo-2026", "rovaniemen-joulujudo-2026"]) {
    it(`AC-RES-002: ${slug} has no Tulokset tab, and its address is not found`, async () => {
      await withPage(`/kilpailut/${slug}`, async (page) => {
        assert.equal(await page.getByRole("link", { name: "Tulokset", exact: true }).count(), 0);
      });
      await withPage(`/kilpailut/${slug}/tulokset`, async (page, response) => {
        assert.equal(response.status(), 404);
        await page.getByRole("heading", { name: "Sivua ei löytynyt" }).waitFor();
      });
    });
  }

  it("AC-RES-002: a completed competition without results says so", async () => {
    await withPage("/kilpailut/savon-judo-2026", async (page) => {
      await page.getByText("Tuloksia ei ole vielä julkaistu.").waitFor();
    });
  });
});

describe("AC-RES-017 — A class that Judokisa doesn't know", () => {
  it("AC-RES-017: the tab shows it under its own name", async () => {
    await withPage(`${RESULTS}?sarja=muut`, async (page) => {
      await card(page, "T11-25/36").waitFor();
      await card(page, "P13 avoin").waitFor();
    });
  });
});
