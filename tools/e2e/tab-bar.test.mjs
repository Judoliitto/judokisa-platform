// The sticky tab bar of a competition (design-system.md §5, `TabNav`; WCAG 2.2 1.4.10 and
// 2.4.11), against the running local stack started with the sample data's "today" (README.md).
/* global fetch, AbortSignal, document, window -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const path = "/kilpailut/tampereen-talvijudo-2026/kilpailijat";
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
});

after(async () => {
  await browser?.close();
});

/** The competitor list at a window size, with the browser's text size in percent. */
async function withList({ width, height, text }, run) {
  const context = await browser.newContext({ viewport: { width, height } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    await setTextSize(page, text);
    await page.goto(origin + path, { waitUntil: "networkidle" });
    await page.getByRole("searchbox", { name: "Hae nimellä" }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await run(page);
  } finally {
    await context.close();
  }
}

/** Where the tab bar is, in the window, after the page is scrolled well past its place. */
async function barAfterScrolling(page) {
  return page.evaluate(() => {
    const bar = document.querySelector("[data-tab-nav]");
    window.scrollTo(0, 0);
    window.scrollTo(0, bar.getBoundingClientRect().bottom + 200);
    const { top, bottom } = bar.getBoundingClientRect();
    return { top, bottom, scrolled: window.scrollY };
  });
}

/**
 * Moves the focus to each of the first controls below the tab bar, each time from a scroll
 * position that has it at the top of the window, where a stuck bar would lie over it. Returns
 * those that the bar still covers or that are out of sight.
 */
async function hiddenWhenFocused(page) {
  return page.evaluate(() => {
    const bar = document.querySelector("[data-tab-nav]");
    const controls = [
      ...document.querySelectorAll("main a[href], main input, main select, main button"),
    ]
      .filter((control) => !bar.contains(control) && control.checkVisibility())
      .filter((control) => bar.compareDocumentPosition(control) & 4)
      .slice(0, 6);
    const hidden = controls.filter((control) => {
      document.activeElement?.blur();
      window.scrollTo(0, control.getBoundingClientRect().top + window.scrollY - 4);
      control.focus();
      const box = control.getBoundingClientRect();
      const nav = bar.getBoundingClientRect();
      const covered = nav.bottom > 0 && box.top < nav.bottom && box.bottom > nav.top;
      return covered || box.top < 0 || box.top >= window.innerHeight;
    });
    return {
      tried: controls.length,
      hidden: hidden.map((control) => control.outerHTML.slice(0, 80)),
    };
  });
}

describe("the competition's tab bar", () => {
  it("scrolls away in a low window: 320 × 640, text at 200 %", async () => {
    await withList({ width: 320, height: 640, text: 200 }, async (page) => {
      const bar = await barAfterScrolling(page);
      assert.ok(bar.scrolled > 0, "the page is long enough to scroll");
      assert.ok(bar.bottom <= 0, `the bar covers ${String(bar.bottom)} px of the window`);
      const focus = await hiddenWhenFocused(page);
      assert.ok(focus.tried > 0, "controls to focus");
      assert.deepEqual(focus.hidden, []);
    });
  });

  it("sticks at 390 × 844, and what takes focus scrolls clear of it", async () => {
    await withList({ width: 390, height: 844, text: 100 }, async (page) => {
      const bar = await barAfterScrolling(page);
      assert.ok(bar.scrolled > 0, "the page is long enough to scroll");
      assert.equal(Math.round(bar.top), 0, "the bar is at the top of the window");
      const focus = await hiddenWhenFocused(page);
      assert.ok(focus.tried > 0, "controls to focus");
      assert.deepEqual(focus.hidden, []);

      // A tab of the stuck bar takes the focus without moving the page.
      await barAfterScrolling(page);
      const moved = await page.evaluate(() => {
        const from = window.scrollY;
        document.querySelector("[data-tab-nav] a").focus();
        return window.scrollY - from;
      });
      assert.equal(moved, 0);
    });
  });

  it("follows the window: no room is kept for it once the window is low", async () => {
    await withList({ width: 390, height: 844, text: 100 }, async (page) => {
      const room = () =>
        page.evaluate(() => document.documentElement.style.getPropertyValue("--tab-nav-room"));
      assert.match(await room(), /px/);
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(
        () => !document.documentElement.style.getPropertyValue("--tab-nav-room"),
      );
      assert.ok((await barAfterScrolling(page)).bottom <= 0, "the bar scrolls away");
    });
  });
});
