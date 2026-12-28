// The results of a competition from end to end (delivery-plan.md step 7.12), in a browser against
// the running local stack started with the sample data's "today" (README.md): Leena downloads the
// file for JudoShiai, Mikko publishes what JudoShiai made of it, a parent finds the results on a
// phone, a mistake is corrected, and after the competition only the administrator can correct.
// The files are the real ones of the trial run with that same file
// (packages/db/seed/judoshiai/README.md). The steps build on each other; everything is put back.
/* global fetch, AbortSignal, document, window -- Node.js 24 and browser globals */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { resultsDatabase } from "./results-db.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const axePath = createRequire(import.meta.url).resolve("axe-core");
const LAHTI = "0193a5c0-0000-7000-8000-000000000201";
const IIDA = "0193a5c0-0000-7000-8000-000000004002";
const COMPETITION = "/kilpailut/lahden-marraskuun-judo-2026";
const RESULTS = `${COMPETITION}/tulokset`;
const MANAGE = `/hallinta/kilpailut/${LAHTI}`;
const PHONE = { width: 390, height: 844 };
const WEB = { width: 1440, height: 900 };

const folder = (name) =>
  fileURLToPath(new URL(`../../packages/db/seed/judoshiai/${name}/`, import.meta.url));
const files = (name) =>
  ["info", "categories", "competitors", "results", "matches"].map(
    (file) => `${folder(name)}${file}.json`,
  );

let browser;
let db;
let saved;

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
  db = resultsDatabase();
  const one = async (text, id) => (await db.query(text, [id])).rows;
  saved = {
    results: await db.readResults(LAHTI),
    exports: (await one("SELECT id FROM judoshiai_exports WHERE competition_id = $1", LAHTI)).map(
      ({ id }) => id,
    ),
    competition: (
      await one("SELECT status, completed_at, updated_at FROM competitions WHERE id = $1", LAHTI)
    )[0],
    iida: (await one("SELECT public_page_visible, updated_at FROM persons WHERE id = $1", IIDA))[0],
  };
  await db.removeResults(LAHTI);
});

after(async () => {
  if (saved) {
    await db.restoreResults(LAHTI, saved.results);
    await db.query(
      "DELETE FROM judoshiai_exports WHERE competition_id = $1 AND NOT (id = ANY($2::uuid[]))",
      [LAHTI, saved.exports],
    );
    await db.query(
      "UPDATE competitions SET status = $2, completed_at = $3, updated_at = $4 WHERE id = $1",
      [
        LAHTI,
        saved.competition.status,
        saved.competition.completed_at,
        saved.competition.updated_at,
      ],
    );
    await db.query("UPDATE persons SET public_page_visible = $2, updated_at = $3 WHERE id = $1", [
      IIDA,
      saved.iida.public_page_visible,
      saved.iida.updated_at,
    ]);
  }
  await db?.end();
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

/** Signed in as the persona on a page of the competition's management. */
const managing = (persona, tab, run) =>
  withPage(WEB, async (page) => {
    await page.goto(`${origin}/kirjaudu`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.getByText(`Kirjautuneena ${persona}`).waitFor();
    await page.goto(`${origin}${MANAGE}/${tab}`, { waitUntil: "networkidle" });
    await run(page);
  });

/** Nothing for axe to find, and nothing wider than the window. */
async function assertUsable(page) {
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    // React Aria's announcer holds its message for a moment after the message's text is gone.
    const announcer = [["[data-live-announcer]"]];
    const result = await window.axe.run(
      { include: [document], exclude: announcer },
      { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    );
    return result.violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html ?? ""}`);
  });
  assert.deepEqual(violations, [], page.url());
  const tooWide = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(tooWide <= 0, `${page.url()} is ${String(tooWide)} px too wide`);
}

const check = async (page, name) => {
  const button = page.getByRole("button", { name: "Valitse tiedostot", exact: true });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
  await chooser.setFiles(files(name));
  await page.getByRole("heading", { level: 2, name: "Tarkista ennen julkaisua" }).waitFor();
};

async function publish(page, confirm) {
  await page.getByRole("button", { name: "Julkaise tulokset" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: confirm, exact: true }).click();
  await page.getByText("Tulokset on julkaistu").waitFor();
}

const placements = (page) =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { level: 2, name: "Sijoitukset" }) })
    .getByRole("list")
    .first();

/** "3 Oskari Korpijoki" for every place on the open class page. */
const places = async (page) => {
  await placements(page).getByRole("link").first().waitFor();
  return placements(page)
    .getByRole("listitem")
    .evaluateAll((all) =>
      all.map((one) => {
        const place = one.querySelector("[role=img]")?.getAttribute("aria-label") ?? "";
        return `${place.replace(/\D/g, "")} ${one.querySelector("a")?.textContent ?? ""}`;
      }),
    );
};

/** The place in Lahti on a competitor's public page. */
async function placeInLahti(page, name) {
  await page.goto(`${origin}${RESULTS}/p11-27`, { waitUntil: "networkidle" });
  await placements(page).getByRole("link", { name }).click();
  await page.getByRole("heading", { level: 1, name }).waitFor();
  const row = page
    .getByRole("region", { name: "Kilpailut" })
    .getByRole("listitem")
    .filter({ hasText: "Lahden Marraskuun Judo 2026" });
  return row.getByRole("img").first().getAttribute("aria-label");
}

describe("a competition's results from end to end", () => {
  it("AC-REG-111 the manager's file for JudoShiai has the IDs that the results come back with", async () => {
    await managing("Leena Virtanen", "kilpailijat", async (page) => {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Lataa tiedosto" }).click(),
      ]);
      const [header, ...rows] = (await readFile(await download.path(), "utf8"))
        .trim()
        .split(/\r?\n/);
      assert.match(header, /ID,Sex$/);
      const sent = rows.map((row) => row.split(",").at(-2)).sort();
      const [, , competitors] = files("trial-run-own-export");
      const received = JSON.parse(await readFile(competitors, "utf8")).map(({ id }) => id);
      assert.equal(sent.length, 164);
      assert.deepEqual(sent, received.sort());
    });
  });

  it("AC-RES-002 before the first upload there is no results page", async () => {
    await withPage(PHONE, async (page) => {
      await page.goto(`${origin}${COMPETITION}`, { waitUntil: "networkidle" });
      assert.equal(await page.getByRole("link", { name: "Tulokset", exact: true }).count(), 0);
      assert.equal((await page.goto(`${origin}${RESULTS}`)).status(), 404);
      assert.equal((await page.goto(`${origin}${RESULTS}/p11-27`)).status(), 404);
    });
  });

  it("AC-RES-015 files saved too early warn about the unfinished classes", async () => {
    await managing("Mikko Rantanen", "tulokset", async (page) => {
      await check(page, "trial-run-own-export-early");
      await page.getByText("4 painoluokkaa on kesken", { exact: true }).waitFor();
      await assertUsable(page);
    });
  });

  it("AC-RES-013 the operator publishes the final files, with everyone linked", async () => {
    await managing("Mikko Rantanen", "tulokset", async (page) => {
      await check(page, "trial-run-own-export");
      assert.deepEqual(await page.locator("dd").allTextContents(), [
        "61",
        "164",
        "188",
        "164 / 164",
      ]);
      assert.equal(await page.getByRole("checkbox").count(), 0);
      await publish(page, "Julkaise");
      await assertUsable(page);
    });
  });

  for (const viewport of [PHONE, WEB]) {
    it(`AC-RES-001 a parent finds the class, the match and the competitor at ${String(viewport.width)} px`, async () => {
      await withPage(viewport, async (page) => {
        await page.goto(`${origin}${COMPETITION}`, { waitUntil: "networkidle" });
        await page.getByRole("link", { name: "Tulokset", exact: true }).click();
        await page.waitForURL(`${origin}${RESULTS}`);
        await page.getByRole("article").first().waitFor();
        await assertUsable(page);

        await page
          .getByRole("navigation", { name: "Sarja", exact: true })
          .getByRole("link", { name: /P11/ })
          .click();
        await page.waitForURL(`${origin}${RESULTS}?sarja=P11`);
        await page.getByRole("link", { name: /P11 −27 kg/ }).click();
        await page.waitForURL(`${origin}${RESULTS}/p11-27`);
        await page.getByRole("heading", { level: 1, name: "P11 −27 kg" }).waitFor();
        assert.deepEqual((await places(page)).slice(0, 6), [
          "1 Tuukka Kuusimäki",
          "2 Lenni Lepistöniemi",
          "3 Väinö Jokivarsi",
          "3 Oskari Korpijoki",
          "5 Eino Vaahterasalo",
          "5 Oskari Koivuranta",
        ]);
        await assertUsable(page);

        await placements(page).getByRole("link", { name: "Oskari Korpijoki" }).click();
        await page.getByRole("heading", { level: 1, name: "Oskari Korpijoki" }).waitFor();
        const back = page
          .getByRole("link", { name: "Lahden Marraskuun Judo 2026 tulokset P11 −27 kg" })
          .filter({ visible: true });
        await back.waitFor();
        await assertUsable(page);

        // BR-REC-023: and from the competitor to the class again, with the keyboard.
        await back.press("Enter");
        await page.waitForURL(`${origin}${RESULTS}/p11-27`);
        await page.goBack();
        await page.getByRole("heading", { level: 1, name: "Oskari Korpijoki" }).waitFor();

        // Back through the same pages, the chosen category kept.
        await page.goBack();
        await page.getByRole("heading", { level: 1, name: "P11 −27 kg" }).waitFor();
        await page.goBack();
        await page.waitForURL(`${origin}${RESULTS}?sarja=P11`);
        await page.getByRole("link", { name: /P11 −27 kg/ }).waitFor();
      });
    });
  }

  it("AC-RES-008 a hidden competitor keeps the name but not the link", async () => {
    const setVisible = (value) =>
      db.query("UPDATE persons SET public_page_visible = $2 WHERE id = $1", [IIDA, value]);
    await withPage(PHONE, async (page) => {
      const link = page.getByRole("link", { name: "Iida Lehtinen" });
      await page.goto(`${origin}${RESULTS}/t15-44`, { waitUntil: "networkidle" });
      assert.ok((await link.count()) > 0);
      await setVisible(false);
      await page.reload({ waitUntil: "networkidle" });
      await placements(page).getByText("Iida Lehtinen").waitFor();
      assert.equal(await link.count(), 0);
      await assertUsable(page);
      assert.equal((await page.goto(`${origin}/kilpailijat/${IIDA}`)).status(), 404);
      await setVisible(saved.iida.public_page_visible);
    });
  });

  it("AC-RES-018 a corrected upload changes the class and both competitors' pages", async () => {
    await withPage(PHONE, async (page) => {
      assert.equal(await placeInLahti(page, "Oskari Korpijoki"), "3. sija");
      assert.equal(await placeInLahti(page, "Oskari Koivuranta"), "5. sija");
    });
    await managing("Mikko Rantanen", "tulokset", async (page) => {
      await check(page, "trial-run-own-export-corrected");
      await publish(page, "Korvaa tulokset");
    });
    await withPage(PHONE, async (page) => {
      assert.equal(await placeInLahti(page, "Oskari Korpijoki"), "5. sija");
      assert.equal(await placeInLahti(page, "Oskari Koivuranta"), "3. sija");
    });
  });

  it("AC-RES-012 after the competition the operator can't publish, the administrator can", async () => {
    await db.query(
      "UPDATE competitions SET status = 'completed', completed_at = '2026-11-22T18:00:00Z' WHERE id = $1",
      [LAHTI],
    );
    await managing("Mikko Rantanen", "tulokset", async (page) => {
      await page.getByText("Kilpailu on päättynyt", { exact: true }).waitFor();
      await page.getByText("Et voi enää julkaista tuloksia.").waitFor();
      assert.equal(await page.getByRole("button", { name: "Valitse tiedostot" }).count(), 0);
      await assertUsable(page);
    });
    await managing("Kaisa Nieminen", "tulokset", async (page) => {
      await page.getByText("Vain pääkäyttäjä voi enää korjata tuloksia.").waitFor();
      await check(page, "trial-run-own-export");
      await publish(page, "Korvaa tulokset");
    });
    await withPage(PHONE, async (page) => {
      assert.equal(await placeInLahti(page, "Oskari Korpijoki"), "3. sija");
    });
  });
});
