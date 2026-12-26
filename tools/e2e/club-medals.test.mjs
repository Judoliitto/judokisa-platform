// The medal table by club (features/results-interface.md §5, AC-RES-023) in the browser, against
// the running local stack with the demo results of Turun Syysjudo 2026.
/* global fetch, AbortSignal, window, document -- Node.js 24 globals, and the browser's */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const RESULTS = "/kilpailut/turun-syysjudo-2026/tulokset";

let browser;

// This file may run early, while the stack is still starting.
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

async function withPage(path, run, options = {}) {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, ...options });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
    await run(page);
  } finally {
    await context.close();
  }
}

const views = (page) => page.getByRole("navigation", { name: "Tulosten näkymä" });

describe("AC-RES-023 — Medal table by club", () => {
  it("AC-RES-023: opens from the results tab as a table that fits 320 px, and leads back", async () => {
    await withPage(RESULTS, async (page) => {
      await views(page).getByRole("link", { name: "Mitalitaulukko" }).click();
      await page.waitForURL(`${origin}${RESULTS}?nakyma=mitalit`);
      const table = page.getByRole("table", { name: "Mitalit seuroittain" });
      await table.waitFor();
      for (const name of ["Sija", "Seura", "1. sija", "2. sija", "3. sija", "Yhteensä"]) {
        assert.equal(await table.getByRole("columnheader", { name, exact: true }).count(), 1, name);
      }
      assert.ok((await table.getByRole("rowheader").count()) > 1);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(overflow <= 0, `${String(overflow)} px too wide`);

      await views(page).getByRole("link", { name: "Sarjat" }).click();
      await page.waitForURL(`${origin}${RESULTS}`);
      await page.getByRole("searchbox").waitFor();
    });
  });

  it("AC-RES-023: the server renders the table without JavaScript", async () => {
    await withPage(
      `${RESULTS}?nakyma=mitalit`,
      async (page) => {
        await page.getByRole("table", { name: "Mitalit seuroittain" }).waitFor();
      },
      { javaScriptEnabled: false },
    );
  });
});
