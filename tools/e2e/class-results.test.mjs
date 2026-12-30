// The class page of the demo results in a browser (features/results-interface.md AC-RES-010,
// AC-RES-011), against the running local stack: run `pnpm dev`, then `pnpm test:e2e`. It only
// reads.
/* global window, document, fetch, AbortSignal -- Node.js 24 and browser globals */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const axePath = createRequire(import.meta.url).resolve("axe-core");
const base = "/kilpailut/turun-syysjudo-2026/tulokset";
/** A knock-out, a pool, two pools and a knock-out of 17: the classes and their fought matches. */
const CLASSES = { "t18-57": 11, "t15-36": 6, "p11-50": 9, "p13-avoin": null };
const PHONE = { width: 390, height: 844 };
const WEB = { width: 1440, height: 900 };

let browser;

async function withPage(viewport, run, options = {}) {
  const context = await browser.newContext({ viewport, ...options });
  context.setDefaultTimeout(30_000);
  try {
    return await run(await context.newPage());
  } finally {
    await context.close();
  }
}

before(async () => {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const status = await fetch(`${origin}${base}/t18-57`, {
      signal: AbortSignal.timeout(30_000),
    }).then(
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

async function axeViolations(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
    });
    return result.violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(" ")}`);
  });
}

/** Tabs through the page and returns the matches that got the focus, by name: the card itself or its button. */
async function matchesByKeyboard(page) {
  const found = new Set();
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator("h1").click();
  for (let step = 0; step < 400; step += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const element = document.activeElement;
      return {
        match: element?.closest("article")?.getAttribute("aria-label") ?? null,
        isMatch: element?.tagName === "BUTTON" || element?.tagName === "ARTICLE",
        isEnd: element === document.body || element?.closest("footer") !== null,
      };
    });
    if (at.isEnd) break;
    if (at.match && at.isMatch) found.add(at.match);
  }
  return found;
}

/** What a screen reader gets of every match shown. */
const spokenMatches = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main article")]
      .filter((article) => article.checkVisibility())
      .map((article) => ({
        name: article.getAttribute("aria-label"),
        text: article.textContent,
      })),
  );

describe("AC-RES-011: usable by keyboard, screen reader and phone", () => {
  for (const [key, fought] of Object.entries(CLASSES)) {
    for (const viewport of [PHONE, WEB]) {
      it(`AC-RES-011: ${key} at ${String(viewport.width)} px`, async () => {
        await withPage(viewport, async (page) => {
          await page.goto(`${origin}${base}/${key}`, { waitUntil: "networkidle" });
          assert.deepEqual(await axeViolations(page), []);

          const reached = await matchesByKeyboard(page);
          const spoken = await spokenMatches(page);
          // On the phone a knock-out shows one round at a time: each choice with the keyboard.
          const rounds = page.getByRole("group", { name: "Kierros" }).getByRole("button");
          for (const round of await rounds.all()) {
            await round.focus();
            await page.keyboard.press("Enter");
            assert.deepEqual(await axeViolations(page), []);
            for (const name of await matchesByKeyboard(page)) reached.add(name);
            spoken.push(...(await spokenMatches(page)));
          }
          if (fought !== null) assert.equal(reached.size, fought);
          assert.ok(reached.size > 0);
          for (const { name, text } of spoken.filter((match) => reached.has(match.name))) {
            assert.match(name, /^Ottelu \d+, \S/);
            assert.match(text, /Sininen: \S.*Valkoinen: \S/);
            assert.match(text, /Voittaja/);
            assert.match(text, /Ippon|Waza-ari|Yuko|Tuomariäänestys|Luovutus|Hansoku-make/);
          }
          const width = await page.evaluate(() => [
            document.documentElement.scrollWidth,
            window.innerWidth,
          ]);
          assert.ok(width[0] <= width[1], `the page scrolls sideways: ${width.join(" / ")}`);
        });
      });
    }
  }

  it("AC-RES-011: a match opens and closes with the keyboard", async () => {
    await withPage(WEB, async (page) => {
      await page.goto(`${origin}${base}/t18-57`, { waitUntil: "networkidle" });
      const open = page.getByRole("button", { name: /Ott\. 11/ }).filter({ visible: true });
      await open.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("dialog", { name: "Ottelu 11, Finaali" }).waitFor();
      assert.deepEqual(await axeViolations(page), []);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    });
  });
});

describe("the class page without JavaScript", () => {
  for (const [viewport, name] of [
    [PHONE, "a phone"],
    [WEB, "the web"],
  ]) {
    it(`shows the placements and every match of a knock-out on ${name}`, async () => {
      await withPage(
        viewport,
        async (page) => {
          await page.goto(`${origin}${base}/t18-57`);
          await page.getByRole("heading", { name: "Sijoitukset" }).waitFor();
          const names = await page
            .getByRole("article")
            .filter({ visible: true })
            .evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")?.split(",")[0]));
          assert.equal(new Set(names).size, 11);
        },
        { javaScriptEnabled: false },
      );
    });
  }
});

describe("AC-RES-004: who met whom in a pool", () => {
  for (const viewport of [PHONE, WEB]) {
    it(`AC-RES-004: is a table at ${String(viewport.width)} px`, async () => {
      await withPage(viewport, async (page) => {
        await page.goto(`${origin}${base}/t15-36`, { waitUntil: "networkidle" });
        const rows = page.getByRole("table").getByRole("row");
        await rows.first().waitFor();
        assert.equal(await rows.count(), 5);
        // The same as a list is only for a very narrow window.
        assert.equal(
          await page
            .getByText(/^Vastaan .*: Tappio$/)
            .filter({ visible: true })
            .count(),
          0,
        );
      });
    });
  }
});

describe("the last chosen view of a knock-out", () => {
  for (const [viewport, other] of [
    [PHONE, "Kaavio"],
    [WEB, "Kierroksittain"],
  ]) {
    it(`opens the next class and a reload, at ${String(viewport.width)} px`, async () => {
      await withPage(viewport, async (page) => {
        const chosen = page
          .getByRole("group", { name: "Näkymä" })
          .getByRole("button", { name: other });
        const pressed = chosen.and(page.locator('[aria-pressed="true"]'));
        await page.goto(`${origin}${base}/t18-57`, { waitUntil: "networkidle" });
        assert.equal(await pressed.count(), 0);
        await chosen.click();
        await page.goto(`${origin}${base}/p15-50`, { waitUntil: "networkidle" });
        await pressed.waitFor();
        await page.reload({ waitUntil: "networkidle" });
        await pressed.waitFor();
        // Only the chosen view is left in the page.
        assert.equal(
          await page.getByRole("group", { name: "Kierros" }).count(),
          other === "Kierroksittain" ? 1 : 0,
        );
      });
    });
  }
});

describe("AC-RES-010: moving between classes", () => {
  it("AC-RES-010: the next class opens without indexing, and Back leads to the results", async () => {
    await withPage(WEB, async (page) => {
      const response = await page.goto(`${origin}${base}/t18-57`, { waitUntil: "networkidle" });
      assert.equal(response.headers()["x-robots-tag"], "noindex");
      const nav = page.getByRole("navigation", { name: "Muut painoluokat" });
      await nav.getByRole("link", { name: /^Seuraava painoluokka:/ }).click();
      await page.waitForURL(`${origin}${base}/t15-36`);
      await page.getByRole("heading", { level: 1, name: "T15 −36 kg" }).waitFor();
      assert.equal(
        await page.getByRole("link", { name: "Tulokset" }).first().getAttribute("href"),
        base,
      );
    });
  });
});
