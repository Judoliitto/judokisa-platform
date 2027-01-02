// AC-CMP-002 through the calendar's search form in a real browser, against the running local
// stack started with the sample data's "today" (README.md): filtering by month and searching
// by name, without and with JavaScript.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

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
    await sleep(2000);
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

/** The competition names in the upcoming list. */
async function upcomingNames(page) {
  return page.locator('section[aria-labelledby="upcoming-heading"] article h3').allTextContents();
}

for (const javaScript of [true, false]) {
  describe(`AC-CMP-002 — Upcoming and past lists (${javaScript ? "with" : "without"} JavaScript)`, () => {
    async function calendar(run) {
      const context = await browser.newContext({ javaScriptEnabled: javaScript });
      context.setDefaultTimeout(30_000);
      try {
        const page = await context.newPage();
        await page.goto(origin + "/", { waitUntil: "networkidle" });
        await run(page);
      } finally {
        await context.close();
      }
    }

    it("AC-CMP-002: the month filter 2027-04 shows only Judon SM-kilpailut 2027", async () => {
      await calendar(async (page) => {
        await page.getByLabel("Kuukausi").selectOption("2027-04");
        await page.getByRole("button", { name: "Hae" }).click();
        await page.waitForURL(/kuukausi=2027-04/);
        await page.getByText("1 tuleva kilpailu").waitFor();
        assert.deepEqual(await upcomingNames(page), ["Judon SM-kilpailut 2027"]);
      });
    });

    it("AC-CMP-002: on the phone, a filter of the address is named and can be cleared", async () => {
      await calendar(async (page) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(origin + "/?kuukausi=2027-04&alue=west", { waitUntil: "networkidle" });
        assert.equal(await page.getByLabel("Kuukausi").isVisible(), false);
        await page.getByText("Rajaus: Länsi-Suomi · huhtikuu 2027").waitFor();
        await page.getByRole("link", { name: "Tyhjennä haku" }).click();
        await page.getByText("Tampereen Talvijudo 2026").waitFor();
        assert.equal(await page.getByText("Rajaus:").count(), 0);
      });
    });

    it("AC-CMP-002: on the phone, the filters open from a button", async () => {
      await calendar(async (page) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByText("Rajaa", { exact: true }).click();
        await page.getByLabel("Kuukausi").selectOption("2027-04");
        await page.getByRole("button", { name: "Hae" }).click();
        await page.waitForURL(/kuukausi=2027-04/);
        await page.getByText("1 tuleva kilpailu").waitFor();
        assert.deepEqual(await upcomingNames(page), ["Judon SM-kilpailut 2027"]);
      });
    });

    it('AC-CMP-002: searching "pohjoisen" finds Pohjoisen Judokisat 2027', async () => {
      await calendar(async (page) => {
        if (javaScript) {
          assert.equal(await page.getByRole("status").textContent(), "");
          await page.getByRole("status").evaluate((node) => {
            node.dataset.original = "true";
          });
        }
        await page.getByLabel("Kilpailu tai paikkakunta").fill("pohjoisen");
        await page.getByRole("button", { name: "Hae" }).click();
        await page.waitForURL(/q=pohjoisen/);
        await page.getByText("1 tuleva kilpailu").waitFor();
        assert.deepEqual(await upcomingNames(page), ["Pohjoisen Judokisat 2027"]);
        if (javaScript) {
          assert.equal(
            await page
              .getByRole("button", { name: "Hae" })
              .evaluate((node) => node === node.ownerDocument.activeElement),
            true,
          );
          assert.equal(await page.getByRole("status").getAttribute("data-original"), "true");
          await page.goBack();
          await page.waitForURL(origin + "/");
          await page.getByText("Tampereen Talvijudo 2026").waitFor();
          assert.equal(await page.getByLabel("Kilpailu tai paikkakunta").inputValue(), "");
          await page.goForward();
          await page.getByText("1 tuleva kilpailu").waitFor();
          assert.equal(await page.getByLabel("Kilpailu tai paikkakunta").inputValue(), "pohjoisen");
          // Submitting unchanged filters must not leave a pending focus restoration.
          await page.getByRole("button", { name: "Hae" }).click();
          await page.waitForLoadState("networkidle");
          await page.getByRole("link", { name: "Tyhjennä haku" }).focus();
        }
        await page.getByRole("link", { name: "Tyhjennä haku" }).click();
        await page.getByText("Tampereen Talvijudo 2026").waitFor();
        assert.equal((await upcomingNames(page)).length, 9);
        if (javaScript) {
          assert.equal(
            await page
              .getByRole("button", { name: "Hae" })
              .evaluate((node) => node === node.ownerDocument.activeElement),
            false,
          );
        }
        assert.equal(await page.getByLabel("Kilpailu tai paikkakunta").inputValue(), "");
      });
    });
  });
}
