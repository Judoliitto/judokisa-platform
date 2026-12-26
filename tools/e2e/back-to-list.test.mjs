// Back on a competitor's page (design-system.md BR-UI-014) in the browser, against the running
// local stack with the demo results of Turun Syysjudo 2026: to the list the page was opened from,
// with what was chosen there, and otherwise to the search.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const COMPETITION = "/kilpailut/turun-syysjudo-2026";
const RESULTS = `${COMPETITION}/tulokset`;

let browser;

// This file may run first, while the stack is still starting.
before(async () => {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const status = await fetch(origin, { signal: AbortSignal.timeout(30_000) }).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) break;
    if (Date.now() > deadline) assert.fail(`${origin} does not answer. Start "pnpm dev".`);
    await sleep(2000);
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

async function withPage(path, width, run) {
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
    await run(page);
  } finally {
    await context.close();
  }
}

/** Opens the first competitor's page that the page's content links to. */
async function openCompetitor(page) {
  await page.locator('main a[href^="/kilpailijat/"]:visible').first().click();
  await page.waitForURL(/\/kilpailijat\//);
}

const back = (page, name, width) =>
  width < 1024
    ? page.getByRole("link", { name: `Takaisin: ${name}` })
    : page.locator("main").getByRole("link", { name, exact: true });

describe("BR-UI-014: Back on a competitor's page", () => {
  for (const width of [390, 1440]) {
    it(`BR-UI-014: leads to the results tab and its category, at ${String(width)} px`, async () => {
      await withPage(`${RESULTS}?sarja=T18`, width, async (page) => {
        await openCompetitor(page);
        await back(page, "Tulokset", width).click();
        await page.waitForURL(`${origin}${RESULTS}?sarja=T18`);
      });
    });

    it(`BR-UI-014: leads to the class page and its view, at ${String(width)} px`, async () => {
      await withPage(`${RESULTS}/t18-57`, width, async (page) => {
        // The view that this width doesn't open with.
        const view = page
          .getByRole("group", { name: "Näkymä" })
          .getByRole("button", { name: width < 1024 ? "Kaavio" : "Kierroksittain" });
        await view.click();
        await openCompetitor(page);
        await back(page, "T18 −57 kg", width).click();
        await page.waitForURL(`${origin}${RESULTS}/t18-57`);
        await view.and(page.locator('[aria-pressed="true"]')).waitFor();
      });
    });
  }

  it("BR-UI-014: still leads to the list after a reload of the competitor's page", async () => {
    await withPage(`${RESULTS}/t18-57`, 390, async (page) => {
      await openCompetitor(page);
      // The address changes before the page is drawn, and the list is kept as it is drawn.
      await back(page, "T18 −57 kg", 390).waitFor();
      await page.reload({ waitUntil: "networkidle" });
      await back(page, "T18 −57 kg", 390).click();
      await page.waitForURL(`${origin}${RESULTS}/t18-57`);
    });
  });

  it("BR-UI-014: keeps the search of the results tab", async () => {
    await withPage(RESULTS, 390, async (page) => {
      await page.getByRole("searchbox").fill("Sammalkorpi");
      await openCompetitor(page);
      await back(page, "Tulokset", 390).click();
      await page.waitForURL(`${origin}${RESULTS}`);
      assert.equal(await page.getByRole("searchbox").inputValue(), "Sammalkorpi");
    });
  });

  it("BR-UI-014: leads to the competitor list with its search", async () => {
    await withPage(`${COMPETITION}/kilpailijat`, 1440, async (page) => {
      await page.getByRole("searchbox").fill("Kivisalmi");
      await openCompetitor(page);
      await back(page, "Kilpailijat", 1440).click();
      await page.waitForURL(`${origin}${COMPETITION}/kilpailijat`);
      assert.equal(await page.getByRole("searchbox").inputValue(), "Kivisalmi");
    });
  });

  it("BR-UI-014: leads to the search when the page is opened directly", async () => {
    await withPage(`${RESULTS}?sarja=T18`, 1440, async (page) => {
      const href = await page.locator('main a[href^="/kilpailijat/"]').first().getAttribute("href");
      await page.goto(`${origin}${href}`, { waitUntil: "networkidle" });
      await back(page, "Haku", 1440).click();
      await page.waitForURL(`${origin}/haku`);
    });
  });

  it("BR-UI-014: leads to the search from the search", async () => {
    await withPage("/haku", 390, async (page) => {
      await page.getByRole("searchbox").fill("Sammalkorpi");
      await page.keyboard.press("Enter");
      await openCompetitor(page);
      await back(page, "Haku", 390).waitFor();
    });
  });
});
