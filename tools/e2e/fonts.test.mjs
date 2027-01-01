// When the web fonts load (design-system.md §4.2, #1116), against the running local stack.
/* global document, localStorage, requestAnimationFrame, window, getComputedStyle -- in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { fontsReady } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const isFont = (request) => new URL(request.url()).pathname.endsWith(".woff2");
let browser;

before(async () => {
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

async function withContext(options, run) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(30_000);
  try {
    await run(context);
  } finally {
    await context.close();
  }
}

/** Records what the page's text is set in when its first heading is there. */
function recordFirstFont() {
  const look = () => {
    const heading = document.querySelector("main h1");
    if (heading) window.__firstFont = getComputedStyle(heading).fontFamily.split(",")[0];
    else requestAnimationFrame(look);
  };
  look();
}

describe("The web fonts", () => {
  it("come after the page works on a first visit, and at once on the next", async () => {
    await withContext({}, async (context) => {
      await context.addInitScript(recordFirstFont);
      const first = await context.newPage();
      await first.goto(origin);
      await fontsReady(first);
      assert.match(await first.evaluate(() => window.__firstFont), /Barlow Condensed Fallback/);
      assert.ok(
        await first.evaluate(() => document.fonts.check('800 italic 30px "Barlow Condensed"')),
      );
      await first.waitForFunction(() => localStorage.getItem("judokisa.fonts") !== null);

      const next = await context.newPage();
      await next.goto(origin);
      assert.match(await next.evaluate(() => window.__firstFont), /^"?Barlow Condensed"?$/);
    });
  });

  it("are not asked for while the page's JavaScript is on its way", async () => {
    await withContext({}, async (context) => {
      const page = await context.newPage();
      const fonts = [];
      page.on("request", (request) => {
        if (isFont(request)) fonts.push(request.url());
      });
      let letGo;
      const held = new Promise((resolve) => (letGo = resolve));
      await page.route(/entry\.client/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(origin, { waitUntil: "commit" });
      await page.locator("main h1").waitFor();
      await page.waitForTimeout(500);
      assert.deepEqual(fonts, []);
      letGo();
      await fontsReady(page);
      assert.ok(fonts.length > 0);
    });
  });

  it("come without JavaScript too", async () => {
    await withContext({ javaScriptEnabled: false }, async (context) => {
      const page = await context.newPage();
      const font = page.waitForRequest(isFont);
      await page.goto(origin);
      await font;
    });
  });
});
