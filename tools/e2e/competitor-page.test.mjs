// The public competitor page in a browser (features/competitor-record.md AC-REC-001, 002, 003,
// 010), against the running local stack: run `pnpm dev`, then `pnpm test:e2e`. It only reads.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const AINO = "0193a5c0-0000-7000-8000-000000004004";
const TIINA = "0193a5c0-0000-7000-8000-000000004013"; // Tiina Koskinen, a parent who has never competed
const UNKNOWN = "0193a5c0-0000-7000-8000-00000000ffff";
const path = `/kilpailijat/${AINO}`;

let browser;

async function withPage(viewport, run) {
  const context = await browser.newContext({ viewport });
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
    const status = await fetch(origin + path, { signal: AbortSignal.timeout(30_000) }).then(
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

describe("AC-REC-001 — Public page shows the achievements", () => {
  for (const [name, viewport, role] of [
    ["the web", { width: 1440, height: 900 }, "row"],
    ["a phone", { width: 390, height: 844 }, "listitem"],
  ]) {
    it(`AC-REC-001: figures, wins by score and 7 competitions on ${name}`, async () => {
      await withPage(viewport, async (page) => {
        await page.goto(origin + path, { waitUntil: "networkidle" });
        const main = page.getByRole("main");
        await main.getByRole("heading", { level: 1, name: "Aino Koskinen" }).waitFor();
        const figures = await main.getByRole("definition").allInnerTexts();
        assert.deepEqual(
          figures.map((text) => text.replaceAll(/\s+/g, " ").trim()),
          ["7", "1 2 ×", "2 2 ×", "3 2 ×"],
        );
        const scores = main.getByRole("region", { name: "Voitot pistein" });
        assert.deepEqual(
          (await scores.getByRole("listitem").allInnerTexts()).map((text) =>
            text.replaceAll(/\s+/g, " "),
          ),
          ["Ippon 9", "Waza-ari 7", "Yuko 0", "Muu 1"],
        );
        const competitions = main.getByRole("region", { name: "Kilpailut" }).getByRole(role);
        const rows = await competitions.allInnerTexts();
        if (role === "row") rows.shift(); // the headings
        assert.equal(rows.length, 7);
        for (const part of ["Savon Judo 2026", "17.10.2026", "T18 −57 kg", "Seinäjoen JS"]) {
          assert.ok(rows[0]?.includes(part), part);
        }
        const first = competitions.nth(role === "row" ? 1 : 0);
        await first.getByRole("img", { name: "1. sija", exact: true }).waitFor();
      });
    });
  }
});

it("AC-REC-002, AC-REC-010: the source has no opponent or loss, and is cached for 5 seconds", async () => {
  const response = await fetch(origin + path);
  assert.equal(response.headers.get("cache-control"), "public, max-age=5");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
  const html = await response.text();
  assert.match(html, /Savon Judo 2026/);
  assert.doesNotMatch(html, /Saarinen|Kallio|Hyvönen|tappio|loss|opponent|percentage/i);
});

it("AC-REC-003: someone who never competed and an unknown ID get the ordinary 404 page", async () => {
  for (const id of [TIINA, UNKNOWN]) {
    await withPage({ width: 390, height: 844 }, async (page) => {
      const response = await page.goto(`${origin}/kilpailijat/${id}`);
      assert.equal(response?.status(), 404);
      assert.equal(response?.headers()["cache-control"], "private, no-store");
      await page.getByRole("heading", { name: "Sivua ei löytynyt" }).waitFor();
    });
  }
});
