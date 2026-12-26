// Publishing a competition's results from JudoShiai's files (features/results-interface.md §5) in a
// real browser against the running local stack started with the sample data's "today"
// (README.md). Savon Judo 2026 is only checked, so its seeded results stay as they are; publishing
// happens in a copy of it that the tests make and remove.
/* global fetch, AbortSignal, Buffer -- Node.js 24 globals */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const SAVON = id(207);
const MIKKO = id(4103);
const LEENA = id(4106);
// Made here and removed afterwards.
const COPY = id(990661);
const NAME = "Savon Judo 2026 (testi: julkaisu)";
const address = (competitionId) => `${origin}/hallinta/kilpailut/${competitionId}/tulokset`;

/** The files of a fixture folder; `changed` replaces the content of one. */
function files(folder, changed = {}) {
  const at = new URL(`../../packages/db/seed/judoshiai/${folder}/`, import.meta.url);
  const names = ["info.json", "categories.json", "competitors.json", "results.json"];
  if (folder !== "invalid-no-matches") names.push("matches.json");
  return names.map((name) => ({
    name,
    mimeType: "application/json",
    buffer: Buffer.from(changed[name] ?? readFileSync(fileURLToPath(new URL(name, at)))),
  }));
}

let browser;
let db;

/** The running API writes too: a conflicting statement runs again. */
async function query(text, values) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.query(text, values);
    } catch (error) {
      if (error.code !== "40001" || attempt === 5) throw error;
    }
  }
}

async function insert(table, row) {
  const columns = Object.keys(row);
  const places = columns.map((_, index) => `$${String(index + 1)}`);
  await query(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${places.join(", ")})`,
    Object.values(row),
  );
}

/** A published copy of Savon Judo 2026 and its categories, with Mikko as its JudoShiai operator. */
async function makeCopy() {
  const { rows } = await query("SELECT * FROM competitions WHERE id = $1", [SAVON]);
  await insert("competitions", {
    ...rows[0],
    id: COPY,
    name: NAME,
    slug: "savon-judo-2026-testi-julkaisu",
    status: "published",
    completed_at: null,
  });
  const categories = await query("SELECT * FROM categories WHERE competition_id = $1", [SAVON]);
  for (const [index, category] of categories.rows.entries()) {
    const categoryId = id(9906610 + index);
    await insert("categories", { ...category, id: categoryId, competition_id: COPY });
    const weights = await query("SELECT * FROM category_weight_classes WHERE category_id = $1", [
      category.id,
    ]);
    for (const [number, weight] of weights.rows.entries()) {
      await insert("category_weight_classes", {
        ...weight,
        id: id(99066100 + index * 100 + number),
        category_id: categoryId,
      });
    }
  }
  for (const [staffId, accountId, role] of [
    [id(9906601), MIKKO, "judoshiai_operator"],
    [id(9906602), LEENA, "competition_manager"],
  ]) {
    await query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role)
       VALUES ($1, $2, $3, $4)`,
      [staffId, accountId, COPY, role],
    );
  }
}

async function removeCopy() {
  for (const table of ["result_competitors", "result_classes"]) {
    await query(
      `DELETE FROM ${table} WHERE result_set_id IN
         (SELECT id FROM result_sets WHERE competition_id = $1)`,
      [COPY],
    );
  }
  for (const table of [
    "results_uploads",
    "result_files",
    "competition_results",
    "matches",
    "placements",
    "result_sets",
    "competition_staff",
  ]) {
    await query(`DELETE FROM ${table} WHERE competition_id = $1`, [COPY]);
  }
  await query(
    `DELETE FROM category_weight_classes WHERE category_id IN
       (SELECT id FROM categories WHERE competition_id = $1)`,
    [COPY],
  );
  await query("DELETE FROM categories WHERE competition_id = $1", [COPY]);
  await query("DELETE FROM competitions WHERE id = $1", [COPY]);
}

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
  db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
  await removeCopy();
  await makeCopy();
});

after(async () => {
  if (db) {
    await removeCopy();
    await db.end();
  }
  await browser?.close();
});

/** The Results tab of a competition, signed in as the persona, in a context closed after `run`. */
async function resultsTab(persona, competitionId, run, { viewport, text } = {}) {
  const context = await browser.newContext(viewport ? { viewport } : {});
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.getByText("Kirjautuneena " + persona).waitFor();
    await page.goto(address(competitionId), { waitUntil: "networkidle" });
    await run(page);
  } finally {
    await context.close();
  }
}

/** Chooses files with the keyboard. */
async function choose(page, chosen) {
  const button = page.getByRole("button", { name: "Valitse tiedostot", exact: true });
  await button.focus();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.press("Enter")]);
  await chooser.setFiles(chosen);
}

const heading = (page, name) => page.getByRole("heading", { level: 2, name, exact: true });
const publishButton = (page) => page.getByRole("button", { name: "Julkaise tulokset" });

async function acceptAll(page) {
  for (const box of await page.getByRole("checkbox").all()) {
    await box.focus();
    await page.keyboard.press("Space");
  }
}

/** Accepts the warnings, publishes and confirms, with the keyboard. */
async function publish(page, confirm = "Julkaise") {
  await heading(page, "Tarkista ennen julkaisua").waitFor();
  await acceptAll(page);
  await publishButton(page).press("Enter");
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: confirm, exact: true }).press("Enter");
}

const published = async () => {
  const { rows } = await query("SELECT * FROM competition_results WHERE competition_id = $1", [
    COPY,
  ]);
  return rows.length;
};

const thirds = async () => {
  const { rows } = await query(
    `SELECT p.name_as_received AS name FROM placements p
       JOIN competition_results r ON r.current_result_set_id = p.result_set_id
       JOIN result_classes c ON c.id = p.result_class_id
      WHERE r.competition_id = $1 AND c.slug = 'p15-50' AND p.position = 3`,
    [COPY],
  );
  return rows.map((row) => row.name).join(", ");
};

describe("publishing results", () => {
  it("AC-RES-013 Kaisa sees what a check found, and nothing is published", async () => {
    const uploads = async () => {
      const { rows } = await query("SELECT * FROM results_uploads WHERE competition_id = $1", [
        SAVON,
      ]);
      return rows.length;
    };
    const earlier = await uploads();
    await resultsTab("Kaisa Nieminen", SAVON, async (page) => {
      await page.getByText("Vain ylläpitäjä voi enää korjata tuloksia.").waitFor();
      await choose(page, files("completed"));
      await heading(page, "Tarkista ennen julkaisua").waitFor();
      // Each tile's label comes before its figure.
      assert.deepEqual(await page.locator("dt").allTextContents(), [
        "Painoluokkaa",
        "Kilpailijaa",
        "Ottelua",
        "Kilpailijaa linkittyy omalle sivulleen",
      ]);
      assert.deepEqual(await page.locator("dd").allTextContents(), ["5", "27", "37", "24 / 27"]);
      await page.getByText("3 kilpailijaa ei linkity", { exact: true }).waitFor();
      await page.getByText("Näitä tuloksia ei ole vielä julkaistu.").waitFor();
      assert.equal(await publishButton(page).isDisabled(), true);
      // The heading of the new step has the focus.
      assert.equal(
        await heading(page, "Tarkista ennen julkaisua").evaluate((element) =>
          element.matches(":focus"),
        ),
        true,
      );
      assert.equal(await uploads(), earlier);
    });
  });

  it("AC-RES-014 files that can't be used are refused with what to do", async () => {
    await resultsTab("Mikko Rantanen", COPY, async (page) => {
      await choose(page, files("invalid-no-matches"));
      await page.getByText("Tuloksia ei julkaistu: ottelut puuttuvat").waitFor();
      await page.getByText("Rastita Tee tilastot ja tallenna kansio").waitFor();

      const info = JSON.stringify({ name: "Savon Judo 2026", date: "2026-10-18", place: "Kuopio" });
      await choose(page, files("completed", { "info.json": info }));
      await page.getByText("Tiedostot ovat toiselta päivältä").waitFor();

      await choose(page, files("completed", { "competitors.json": "not JSON" }));
      await page.getByText("Tiedostoa competitors.json ei voi lukea").waitFor();
      assert.equal(await published(), 0);
    });
  });

  it("AC-RES-015 files that need a second look come with warnings", async () => {
    await resultsTab("Mikko Rantanen", COPY, async (page) => {
      await choose(page, files("invalid-stale-matches"));
      await page.getByText(/^P15[ -]+50: sijoitukset ja ottelut eivät täsmää$/).waitFor();
      await page.getByRole("button", { name: "Valitse muut tiedostot" }).press("Enter");
      await choose(page, files("invalid-unknown-competitor"));
      await page.getByText("1 kilpailija puuttuu tiedostoista", { exact: true }).waitFor();
      assert.equal(await published(), 0);
    });
  });

  it("AC-RES-018 publishing again replaces the results, and the history keeps both", async () => {
    await resultsTab("Mikko Rantanen", COPY, async (page) => {
      await choose(page, files("completed"));
      await publish(page);
      await page.getByText("Tulokset on julkaistu").waitFor();
      assert.equal(await published(), 1);
      const before = await thirds();

      await page.getByRole("button", { name: "Julkaise uudet tulokset" }).press("Enter");
      await choose(page, files("corrected"));
      await publish(page, "Korvaa tulokset");
      await page.getByText("Tulokset on julkaistu").waitFor();
      assert.notEqual(await thirds(), before);
      const history = page.getByRole("table", { name: "Tulosten julkaisut, uusin ensin" });
      assert.equal(await history.getByText("Näkyvissä").count(), 1);
      assert.equal(await history.getByText("Korvattu").count(), 1);
      assert.equal(await history.getByText("Mikko Rantanen").count(), 2);

      // The files that are shown change nothing (AC-RES-021).
      await page.getByRole("button", { name: "Julkaise uudet tulokset" }).press("Enter");
      await choose(page, files("corrected"));
      await heading(page, "Nämä tulokset näkyvät jo").waitFor();
    });
  });

  it("says that it doesn't know, when the connection drops while publishing", async () => {
    await resultsTab("Mikko Rantanen", COPY, async (page) => {
      await choose(page, files("completed"));
      await heading(page, "Tarkista ennen julkaisua").waitFor();
      // The connection is gone for publishing and for reading the list after it.
      await page.route("**/results-uploads", (route) => route.abort());
      await publish(page, "Korvaa tulokset");
      await page.getByRole("alert").getByText("Emme tiedä, menikö julkaisu läpi").waitFor();
      // An old list would not tell what is shown.
      assert.equal(await page.getByRole("table").count(), 0);
      await page.unroute("**/results-uploads");
      await page.getByRole("button", { name: "Päivitä sivu" }).press("Enter");
      await heading(page, "Julkaise uudet tulokset").waitFor();
      await page.getByRole("table", { name: "Tulosten julkaisut, uusin ensin" }).waitFor();
    });
  });

  it("asks to check again when someone else published first", async () => {
    await resultsTab("Mikko Rantanen", COPY, async (page) => {
      await page.route("**/results-uploads", (route) =>
        route.request().method() === "POST"
          ? route.fulfill({ status: 412, json: { code: "version_mismatch" } })
          : route.continue(),
      );
      await choose(page, files("completed"));
      await publish(page, "Korvaa tulokset");
      await page.getByText("Joku muu julkaisi ensin", { exact: true }).waitFor();
      await page.unroute("**/results-uploads");
      await page.getByRole("button", { name: "Tarkista uudelleen" }).press("Enter");
      await heading(page, "Tarkista ennen julkaisua").waitFor();
    });
  });

  it("shows the manager the history and who can publish", async () => {
    await resultsTab("Leena Virtanen", COPY, async (page) => {
      await page.getByText("Et voi julkaista tuloksia").waitFor();
      await page.getByText("JudoShiai-vastaava Mikko Rantanen tai ylläpitäjä").waitFor();
      await page.getByRole("table", { name: "Tulosten julkaisut, uusin ensin" }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Valitse tiedostot" }).count(), 0);
    });
  });

  it("fits a phone, also with large text", async () => {
    for (const [width, text] of [
      [390, undefined],
      [320, 200],
    ]) {
      await resultsTab(
        "Mikko Rantanen",
        COPY,
        async (page) => {
          const problems = async () => {
            // CI's browser has no Finnish hyphenation, so words must also fit without it.
            await page.addStyleTag({ content: "* { hyphens: manual !important }" });
            const tab =
              /^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video|Tulokset)" reaches outside the page$/;
            return (await layoutProblems(page)).filter((problem) => !tab.test(problem));
          };
          await heading(page, "Julkaise uudet tulokset").waitFor();
          assert.deepEqual(await problems(), []);
          await choose(page, files("completed"));
          await heading(page, "Tarkista ennen julkaisua").waitFor();
          assert.deepEqual(await problems(), []);
          await page.goto(`${address(COPY)}/asetukset`, { waitUntil: "networkidle" });
          await heading(page, "JudoShiain asetukset").waitFor();
          assert.deepEqual(await problems(), []);
        },
        { viewport: { width, height: 844 }, ...(text && { text }) },
      );
    }
  });
});
