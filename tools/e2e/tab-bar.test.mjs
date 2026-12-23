// The sticky tab bar of a competition (design-system.md §5, `TabNav`; WCAG 2.2 1.4.10 and
// 2.4.11), against the running local stack started with the sample data's "today" (README.md).
/* global fetch, AbortSignal, document, window, getComputedStyle -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const path = "/kilpailut/tampereen-talvijudo-2026/kilpailijat";
// Lahden Marraskuun Judo 2026 (sample-data.md §2), long enough to scroll.
const entries = "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000201/kilpailijat";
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

/**
 * The sticky headings of a FilterTable (design-system.md §5) in the organizers' list, whose
 * rows have controls, signed in as an Administrator, who may edit every entry.
 */
async function withEntries({ width, height }, run) {
  const context = await browser.newContext({ viewport: { width, height } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Kaisa Nieminen" }).click();
    await page.getByText("Kirjautuneena Kaisa Nieminen").waitFor();
    await page.goto(origin + entries, { waitUntil: "networkidle" });
    await page.getByRole("table", { name: "Kilpailijat" }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await run(page);
  } finally {
    await context.close();
  }
}

/**
 * Focuses row controls, each time from a scroll position that has the control where the stuck
 * headings, or the bar above them, would lie over it. Returns the focused ones that something
 * covers, wholly or in part.
 */
async function coveredInRows(page) {
  return page.evaluate(() => {
    const bar = document.querySelector("[data-tab-nav]");
    const table = document.querySelector("main table");
    const controls = [...table.querySelectorAll("tbody button, tbody a[href]")].slice(20, 26);
    const covered = [];
    for (const control of controls) {
      // At the top of the window, and just under the bar, where the headings stick.
      const stuck = getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
      for (const at of [4, stuck + 4]) {
        document.activeElement?.blur();
        window.scrollTo(0, control.getBoundingClientRect().top + window.scrollY - at);
        control.focus();
        const box = control.getBoundingClientRect();
        const over = [bar, ...table.querySelectorAll("thead th")].some((cover) => {
          const other = cover.getBoundingClientRect();
          return other.bottom > 0 && box.top < other.bottom && box.bottom > other.top;
        });
        if (over || box.top < 0 || box.bottom > window.innerHeight) {
          covered.push(`${control.getAttribute("aria-label") ?? control.textContent} at ${at}`);
        }
      }
    }
    return { tried: controls.length, covered };
  });
}

describe("a table's sticky headings", () => {
  for (const { height, window } of [
    { height: 800, window: "under the tab bar" },
    { height: 400, window: "at the top of a low window" },
  ]) {
    it(`leaves a focused control in a row clear, ${window}`, async () => {
      await withEntries({ width: 1280, height }, async (page) => {
        const focus = await coveredInRows(page);
        assert.ok(focus.tried > 0, "controls to focus");
        assert.deepEqual(focus.covered, []);
      });
    });
  }

  it("leave a control clear that Shift+Tab moves up to them", async () => {
    await withEntries({ width: 1280, height: 300 }, async (page) => {
      await page.evaluate(() => [...document.querySelectorAll("main tbody button")].at(40).focus());
      for (let step = 0; step < 20; step += 1) {
        await page.keyboard.press("Shift+Tab");
        const { name, top, heading } = await page.evaluate(() => ({
          name: document.activeElement.getAttribute("aria-label"),
          top: document.activeElement.getBoundingClientRect().top,
          heading: document.querySelector("main thead th").getBoundingClientRect().bottom,
        }));
        assert.ok(top >= heading, `${name} at ${String(top)}, headings to ${String(heading)}`);
      }
    });
  });

  it("stick under a tab bar of two rows", async () => {
    await withList({ width: 1280, height: 800, text: 100 }, async (page) => {
      // These tabs fit in one row at table widths, so the row is narrowed until they wrap.
      const height = () =>
        page.evaluate(() => document.querySelector("[data-tab-nav]").offsetHeight);
      const oneRow = await height();
      await page.addStyleTag({ content: "[data-tab-nav] ul { max-width: 24rem }" });
      assert.ok((await height()) > oneRow * 1.5, "the tabs wrap");
      await page.evaluate(() => window.scrollTo(0, 800));
      await page.waitForFunction(
        () => {
          const bar = document.querySelector("[data-tab-nav]").getBoundingClientRect();
          const heading = document.querySelector("main thead th").getBoundingClientRect();
          return bar.top === 0 && Math.abs(heading.top - bar.bottom) < 1;
        },
        null,
        { timeout: 5_000 },
      );
    });
  });
});
