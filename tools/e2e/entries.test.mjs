// The organizers' Competitors tab (features/registration-organizers.md, AC-REG-101 to 103) in a
// real browser against the running local stack started with the sample data's "today"
// (README.md). The acceptance criteria name Tampereen Talvijudo and Pohjoisen Judokisat, which the
// sample data gives no manager and no promotion by hand, so the tests arrange that in the database
// and put everything back.
/* global fetch, AbortSignal, document, getComputedStyle, URLSearchParams, history, sessionStorage, localStorage -- Node.js 24 globals; the rest after getComputedStyle in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems, setTextSize } from "./checks.mjs";
import { choosePersona } from "./sign-in.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const TAMPERE = id(202);
const POHJOINEN = id(204);
const LAHTI = id(201);
const AURAJOKI = id(209);
const SAVON = id(207);
const LEENA = id(4106);
const HEIDI = id(4110);
const EETU = { person: id(4001), account: id(4100), club: id(1134), p11: id(40206) };
// Made here and removed afterwards.
const EETU_ENTRY = id(990001);
const STAFF_ROWS = [
  [id(990101), TAMPERE, LEENA, "competition_manager"],
  [id(990102), POHJOINEN, LEENA, "competition_manager"],
  [id(990103), TAMPERE, HEIDI, "competition_responsible"],
];

let browser;
let db;
let before204;

/** The running API writes too, e.g. as it sends a message: a conflicting statement runs again. */
async function query(text, values) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.query(text, values);
    } catch (error) {
      if (error.code !== "40001" || attempt === 5) throw error;
    }
  }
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
  const { rows: competition } = await query(
    "SELECT waitlist_promotion, registered_count FROM competitions WHERE id = $1",
    [POHJOINEN],
  );
  const { rows: categories } = await query(
    "SELECT id, registered_count FROM categories WHERE competition_id = $1",
    [POHJOINEN],
  );
  const { rows: entries } = await query("SELECT * FROM entries WHERE competition_id = $1", [
    POHJOINEN,
  ]);
  before204 = { competition: competition[0], categories, entries };

  for (const [staffId, competitionId, accountId, role] of STAFF_ROWS) {
    await query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role)
       VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
      [staffId, accountId, competitionId, role],
    );
  }
});

after(async () => {
  await browser?.close();
  if (!db) return;
  for (const [staffId] of STAFF_ROWS) {
    await query("DELETE FROM competition_staff WHERE id = $1", [staffId]);
  }
  await removeEetu();
  if (before204) {
    const { competition, categories, entries } = before204;
    await query(
      "UPDATE competitions SET waitlist_promotion = $2, registered_count = $3 WHERE id = $1",
      [POHJOINEN, competition.waitlist_promotion, competition.registered_count],
    );
    for (const category of categories) {
      await query("UPDATE categories SET registered_count = $2 WHERE id = $1", [
        category.id,
        category.registered_count,
      ]);
    }
    for (const entry of entries) {
      await query(
        `UPDATE entries SET status = $2, waitlisted_at = $3, withdrawn_at = $4,
                withdrawn_by_account_id = $5, updated_at = $6 WHERE id = $1`,
        [
          entry.id,
          entry.status,
          entry.waitlisted_at,
          entry.withdrawn_at,
          entry.withdrawn_by_account_id,
          entry.updated_at,
        ],
      );
    }
  }
  await db.end();
});

const count = async (table, rowId, change) =>
  query(`UPDATE ${table} SET registered_count = registered_count + $2 WHERE id = $1`, [
    rowId,
    change,
  ]);

/** Eetu Lehtinen in P11 -30, entered by Sanna, which the sample data leaves to be done. */
async function addEetu() {
  const at = "2026-11-10T12:00:00Z";
  await query(
    `INSERT INTO entries (id, competition_id, category_id, weight_class, status, club_id,
                          contact_email, registered_by_account_id, registered_via, created_at,
                          updated_at)
     VALUES ($1, $2, $3, '-30', 'registered', $4, 'sanna.lehtinen@example.com', $5, 'guardian',
             $6, $6)`,
    [EETU_ENTRY, TAMPERE, EETU.p11, EETU.club, EETU.account, at],
  );
  await query(
    `INSERT INTO entry_participants (id, entry_id, person_id, position, club_id_snapshot,
                                     created_at, updated_at)
     VALUES ($1, $1, $2, 1, $3, $4, $4)`,
    [EETU_ENTRY, EETU.person, EETU.club, at],
  );
  await count("competitions", TAMPERE, 1);
  await count("categories", EETU.p11, 1);
}

async function removeEetu() {
  const { rows } = await query("SELECT category_id, status FROM entries WHERE id = $1", [
    EETU_ENTRY,
  ]);
  if (!rows[0]) return;
  await query("DELETE FROM entry_participants WHERE entry_id = $1", [EETU_ENTRY]);
  await query("DELETE FROM entries WHERE id = $1", [EETU_ENTRY]);
  // A withdrawal has already freed the place.
  if (rows[0].status !== "registered") return;
  await count("competitions", TAMPERE, -1);
  await count("categories", rows[0].category_id, -1);
}

/**
 * The address of the competition's Competitors tab, signed in as the persona, closed after `run`.
 * `arrange` runs between signing in and opening the address.
 */
async function openTab(persona, competitionId, run, { context: options, text, arrange } = {}) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await choosePersona(page, persona);
    await page.waitForURL(origin + "/omat");
    await arrange?.(page);
    await page.goto(`${origin}/hallinta/kilpailut/${competitionId}/kilpailijat`, {
      waitUntil: "networkidle",
    });
    await run(page);
  } finally {
    await context.close();
  }
}

/** The Competitors tab of someone who sees its list. */
const onTab = (persona, competitionId, run, options) =>
  openTab(
    persona,
    competitionId,
    async (page) => {
      await page.getByRole("heading", { level: 2, name: "Kilpailijat" }).waitFor();
      await run(page);
    },
    options,
  );

const table = (page) => page.getByRole("table", { name: "Kilpailijat" });
const row = (page, name) => table(page).getByRole("row", { name: new RegExp(name) });
const shown = (page, text) => page.getByRole("status").getByText(text).waitFor();
const chooseStatus = (page, label) => page.getByLabel("Tila").last().selectOption({ label });
const focused = (page, label) =>
  page.waitForFunction(
    (wanted) => document.activeElement?.getAttribute("aria-label") === wanted,
    label,
  );
/** The names on the waiting list, in the order shown. */
const names = (page) => table(page).locator("tbody th").allInnerTexts();

describe("the organizers' competitors", () => {
  it("AC-REG-101: the manager sees every entry with contact details and flags", async () => {
    await onTab("Leena Virtanen", TAMPERE, async (page) => {
      const tab = page
        .getByRole("navigation", { name: "Kilpailun hallinta" })
        .getByRole("link", { name: "Kilpailijat" });
      assert.equal(await tab.getAttribute("aria-current"), "page");
      // All 231, so more than one page of the API's 200.
      await shown(page, "231 kilpailijaa");
      assert.equal(await table(page).locator("tbody tr").count(), 231);
      const kasper = row(page, "Ojala Kasper");
      await kasper.getByText("Ikä", { exact: true }).waitFor();
      await kasper.getByText(/@example\.com/).waitFor();
      await kasper.getByText(/^Ilmoittaja: Mikko Rantanen/).waitFor();
      await row(page, "Järvinen Leevi").getByText("Lisenssi tarkistamatta").waitFor();

      // The flag filter and the search by name, which stays in the browser.
      const asked = [];
      page.on("request", (request) => asked.push(request.url()));
      await page.getByLabel("Huomiot").selectOption("age");
      await row(page, "Ojala Kasper").waitFor();
      await row(page, "Järvinen Leevi").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Tyhjennä suodattimet" }).click();
      await page.getByLabel("Hae nimellä").last().fill("järvinen leevi");
      await shown(page, "/ 231 kilpailijaa");
      assert.deepEqual(
        asked.filter((url) => /rvinen|leevi/i.test(url)),
        [],
      );
    });
  });

  it("AC-REG-101: someone without a role in the competition sees no list", async () => {
    await onTab("Kaisa Nieminen", TAMPERE, async (page) => {
      await shown(page, "kilpailijaa");
    });
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Mikko Rantanen" }).click();
      await page.waitForURL(origin + "/omat");
      await page.goto(`${origin}/hallinta/kilpailut/${TAMPERE}/kilpailijat`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("heading", { name: "Et hallinnoi tätä kilpailua." }).waitFor();
      assert.equal(await page.getByRole("table").count(), 0);
    } finally {
      await context.close();
    }
  });

  it("AC-REG-102: the manager moves Eetu Lehtinen from P11 -30 to P11 -34", async () => {
    await addEetu();
    try {
      await onTab("Leena Virtanen", TAMPERE, async (page) => {
        // The category tells apart two entries of one person (BR-REG-010).
        const named = "Lehtinen Eetu, P11 · U11 pojat −30 kg";
        const edit = page.getByRole("button", { name: /^Muokkaa: Lehtinen Eetu/ });
        const dialog = page.getByRole("dialog", { name: /^Lehtinen Eetu, P11 · U11 pojat/ });

        // Leaving the dialog gives the focus back to what opened it.
        await edit.press("Enter");
        await dialog.waitFor();
        await page.keyboard.press("Escape");
        await focused(page, `Muokkaa: ${named}`);

        // Someone else saved first: nothing is saved until the entry is read again.
        await edit.press("Enter");
        await query("UPDATE entries SET updated_at = updated_at + interval '1 s' WHERE id = $1", [
          EETU_ENTRY,
        ]);
        await dialog.getByLabel("Paino").selectOption("-34");
        await dialog.getByRole("button", { name: "Tallenna" }).click();
        await dialog.getByText(/Joku muu muutti ilmoittautumista/).waitFor();
        await dialog.getByRole("button", { name: "Lataa tallennetut tiedot" }).click();
        await dialog.getByText(/Joku muu muutti/).waitFor({ state: "detached" });
        assert.equal(await dialog.getByLabel("Paino").inputValue(), "-30");

        await dialog.getByLabel("Paino").selectOption("-34");
        await dialog.getByRole("button", { name: "Tallenna" }).click();
        await shown(page, "Muutokset tallennettu: Lehtinen Eetu");
        await row(page, "Lehtinen Eetu").getByText("P11 −34 kg").waitFor();
        await focused(page, "Muokkaa: Lehtinen Eetu, P11 · U11 pojat −34 kg");
      });
    } finally {
      await removeEetu();
    }
  });

  it("AC-REG-117: a move puts the downloaded JudoShiai file out of date until it is downloaded again", async () => {
    await addEetu();
    const earlier = await query("SELECT id FROM judoshiai_exports WHERE competition_id = $1", [
      TAMPERE,
    ]);
    const keep = earlier.rows.map((each) => each.id);
    try {
      await onTab("Leena Virtanen", TAMPERE, async (page) => {
        const warning = page.getByText(/ladattu tiedosto on vanhentunut$/);
        const download = async () => {
          const [file] = await Promise.all([
            page.waitForEvent("download"),
            page.getByRole("button", { name: "Lataa tiedosto" }).click(),
          ]);
          assert.match(file.suggestedFilename(), /^judoshiai-.+\.csv$/);
        };
        await page.getByText("Tiedosto sisältää kilpailijoiden henkilötietoja.").waitFor();
        await page.getByRole("button", { name: "Tuontiohjeet JudoShiaihin" }).click();
        await page.getByText("Tyttöteksti on F.").waitFor();

        await download();
        // The API's clock can't be set here, so the record gets the time the criterion names.
        await query(
          `UPDATE judoshiai_exports SET exported_at = '2026-12-11T18:15:00Z'
            WHERE competition_id = $1 AND NOT (id = ANY($2::uuid[]))`,
          [TAMPERE, keep],
        );
        await page.reload({ waitUntil: "networkidle" });
        await page.getByText(/^Ladattu viimeksi 11\.12\.2026 klo 20\.15, lataaja Leena/).waitFor();
        assert.equal(await warning.count(), 0);

        await page
          .getByRole("checkbox", { name: /^Valitse: Lehtinen Eetu,/ })
          .locator("xpath=ancestor::label")
          .click();
        await page.getByRole("button", { name: "Siirrä luokkaan…" }).click();
        const dialog = page.getByRole("dialog", { name: "Siirrä luokkaan" });
        await dialog.getByLabel("Siirrä sarjaan").selectOption(EETU.p11);
        await dialog.getByLabel("Painoluokka").selectOption("-34");
        await dialog.getByRole("button", { name: "Siirrä 1 kilpailija" }).click();
        await page.getByText("11.12.2026 klo 20.15 ladattu tiedosto on vanhentunut").waitFor();

        // The API's clock is before the time given above: the next download must be the newer one.
        await query(
          `UPDATE judoshiai_exports SET exported_at = '2026-11-01T10:00:00Z'
            WHERE competition_id = $1 AND NOT (id = ANY($2::uuid[]))`,
          [TAMPERE, keep],
        );
        await download();
        await warning.waitFor({ state: "detached" });

        // The file has no contact details.
        await query("UPDATE entries SET contact_email = 'uusi@example.com' WHERE id = $1", [
          EETU_ENTRY,
        ]);
        await page.reload({ waitUntil: "networkidle" });
        await page.getByText(/^Ladattu viimeksi /).waitFor();
        assert.equal(await warning.count(), 0);
      });
    } finally {
      await query(
        "DELETE FROM judoshiai_exports WHERE competition_id = $1 AND NOT (id = ANY($2::uuid[]))",
        [TAMPERE, keep],
      );
      // What the move left behind.
      await query("DELETE FROM audit_entries WHERE entity_id = $1 AND action = 'entry_moved'", [
        EETU_ENTRY,
      ]);
      await query("DELETE FROM outbound_messages WHERE records LIKE '%' || $1::text || '%'", [
        EETU_ENTRY,
      ]);
      await removeEetu();
    }
  });

  it("AC-REG-117: a failed read of the download details and a failed download say so", async () => {
    await openTab(
      "Leena Virtanen",
      TAMPERE,
      async (page) => {
        const failure = page
          .getByRole("alert")
          .filter({ hasText: "Latauksen tietojen haku ei onnistunut" });
        await failure.waitFor();
        await page.getByRole("button", { name: "Lataa tiedosto" }).click();
        await page.getByText("Tiedoston lataaminen ei onnistunut").waitFor();
        await page.unroute("**/judoshiai-export-state");
        await failure.getByRole("button", { name: "Yritä uudelleen" }).click();
        await failure.waitFor({ state: "detached" });
      },
      {
        arrange: async (page) => {
          await page.route("**/judoshiai-export-state", (route) => route.abort());
          await page.route("**/judoshiai-exports", (route) => route.abort());
        },
      },
    );
  });

  // At high zoom the three actions leave no room between them and the heading (WCAG 1.4.10, #459).
  for (const { width, height, text } of [
    { width: 640, height: 360, text: 100 },
    { width: 320, height: 640, text: 200 },
  ]) {
    it(`BR-UI-008: the whole dialog scrolls at ${String(width)} × ${String(height)}, text at ${String(text)} %`, async () => {
      await addEetu();
      try {
        await onTab(
          "Leena Virtanen",
          TAMPERE,
          async (page) => {
            await page.getByRole("button", { name: "Muokkaa: Lehtinen Eetu" }).press("Enter");
            const dialog = page.getByRole("dialog", { name: "Lehtinen Eetu" });
            await dialog.waitFor();
            // Which parts scroll on their own, and whether a button's text is wider than it.
            const found = await dialog.evaluate((element) => ({
              scrolling: [element.parentElement, ...element.querySelectorAll("div")]
                .filter(
                  (box) =>
                    getComputedStyle(box).overflowY === "auto" &&
                    box.scrollHeight > box.clientHeight,
                )
                .map((box) => (box === element.parentElement ? "dialog" : "content")),
              overflowing: [...element.querySelectorAll("button")]
                .filter((button) => button.scrollWidth > button.clientWidth + 1)
                .map((button) => button.textContent),
              sideways: element.parentElement.scrollWidth > element.parentElement.clientWidth,
            }));
            assert.deepEqual(found, { scrolling: ["dialog"], overflowing: [], sideways: false });
            // The last action is reached by scrolling.
            const save = dialog.getByRole("button", { name: "Tallenna" });
            await save.scrollIntoViewIfNeeded();
            const box = await save.boundingBox();
            assert.ok(box.y >= 0 && box.y + box.height <= height, "Tallenna comes into view");
          },
          { context: { viewport: { width, height } }, text },
        );
      } finally {
        await removeEetu();
      }
    });
  }

  it("AC-REG-102: a Competition Responsible changes an entry and withdraws it", async () => {
    await addEetu();
    try {
      await onTab("Heidi Laine", TAMPERE, async (page) => {
        await row(page, "Lehtinen Eetu")
          .getByText(/@example\.com/)
          .waitFor();
        const edit = page.getByRole("button", { name: /^Muokkaa: Lehtinen Eetu/ });
        const dialog = page.getByRole("dialog", { name: /^Lehtinen Eetu, P11 · U11 pojat/ });
        await edit.press("Enter");
        await dialog.getByLabel("Paino").selectOption("-34");
        await dialog.getByRole("button", { name: "Tallenna" }).click();
        await shown(page, "Muutokset tallennettu: Lehtinen Eetu");
        await row(page, "Lehtinen Eetu").getByText("P11 −34 kg").waitFor();

        await edit.click();
        await page.getByRole("button", { name: "Peru ilmoittautuminen" }).click();
        await page.getByRole("button", { name: "Kyllä, peru" }).click();
        await shown(page, /^Ilmoittautuminen peruttu: /);
      });
    } finally {
      await removeEetu();
    }
  });

  it("AC-REG-103: the manager promotes Iida Lehtinen, third on the waiting list", async () => {
    await query("UPDATE competitions SET waitlist_promotion = 'manual' WHERE id = $1", [POHJOINEN]);
    await onTab("Leena Virtanen", POHJOINEN, async (page) => {
      await chooseStatus(page, "Jonossa (6)");
      await page.getByText("Kilpailu on täynnä. Jonosta voi nostaa").waitFor();
      const promote = page.getByRole("button", {
        name: /^Nosta kilpailuun: Lehtinen Iida, \S+ · /,
      });
      assert.equal(await promote.isDisabled(), true);
      const queue = await names(page);
      assert.equal(queue[2], "Lehtinen Iida");

      // Withdrawing frees a place: it is asked first, and the focus moves to the next row.
      await chooseStatus(page, "Ilmoittautuneet (180)");
      const buttons = table(page).getByRole("button", { name: /^Muokkaa: / });
      const next = await buttons.nth(1).getAttribute("aria-label");
      await buttons.first().click();
      await page.getByRole("button", { name: "Peru ilmoittautuminen" }).click();
      const confirm = page.getByRole("alertdialog", {
        name: /^Perutaanko ilmoittautuminen: .+, \S+ · .+\?$/,
      });
      await confirm.getByRole("button", { name: "Kyllä, peru" }).click();
      await shown(page, /^Ilmoittautuminen peruttu: /);
      await focused(page, next);
      await page.getByText("179 / 180 paikkaa käytössä").waitFor();
      await page.getByRole("option", { name: /^Perutut \(\d+\)$/ }).waitFor({ state: "attached" });

      await chooseStatus(page, "Jonossa (6)");
      await page.getByText("1 paikka vapaana.").waitFor();
      await promote.click();
      await shown(page, "Nostettu jonosta kilpailuun: Lehtinen Iida");
      await page.getByText("180 / 180 paikkaa käytössä").waitFor();
      assert.deepEqual(await names(page), queue.toSpliced(2, 1));
      await chooseStatus(page, "Ilmoittautuneet (180)");
      await row(page, "Lehtinen Iida").waitFor();
    });
  });

  // The sample data's own case for promoting by hand (sample-data.md §8.2): nothing to arrange.
  it("BR-REG-104: the manager of the sample KV competition can promote from its waiting list", async () => {
    await onTab("Antti Salo", AURAJOKI, async (page) => {
      await page.getByText("11 / 12 paikkaa käytössä").waitFor();
      await row(page, "Ekvall Oskar").getByText("SWE", { exact: true }).waitFor();
      await chooseStatus(page, "Jonossa (2)");
      await page.getByText("1 paikka vapaana.").waitFor();
      assert.deepEqual(await names(page), ["Petrauskas Mantas", "Rinne Petra"]);
      for (const name of await names(page)) {
        const promote = page.getByRole("button", { name: `Nosta kilpailuun: ${name}` });
        assert.equal(await promote.isEnabled(), true);
      }
    });
  });

  it("BR-REG-101: a Video Operator has no Competitors tab, and its address shows no list", async () => {
    // Sanna Lehtinen is Video Operator of Lahden Marraskuun Judo.
    await openTab("Sanna Lehtinen", LAHTI, async (page) => {
      await page.getByText("Et hallinnoi tämän kilpailun ilmoittautumisia.").waitFor();
      const tabs = page.getByRole("navigation", { name: "Kilpailun hallinta" });
      await tabs.getByRole("link", { name: "Video" }).waitFor();
      assert.equal(await tabs.getByRole("link", { name: "Kilpailijat" }).count(), 0);
      assert.equal(await page.getByRole("table").count(), 0);
    });
  });

  it("BR-REG-101: the tab works without the staff list, and a failed read of the entries has a retry", async () => {
    const entries = `**/competitions/${TAMPERE}/entries?*`;
    await openTab(
      "Leena Virtanen",
      TAMPERE,
      async (page) => {
        const failure = page
          .getByRole("alert")
          .filter({ hasText: "Kilpailijoiden lataaminen ei onnistunut" });
        await failure.waitFor();
        const tab = page
          .getByRole("navigation", { name: "Kilpailun hallinta" })
          .getByRole("link", { name: "Kilpailijat" });
        assert.equal(await tab.getAttribute("aria-current"), "page");
        assert.equal(await page.getByRole("table").count(), 0);

        await page.unroute(entries);
        await failure.getByRole("button", { name: "Yritä uudelleen" }).click();
        await shown(page, "231 kilpailijaa");
      },
      {
        arrange: async (page) => {
          await page.route(entries, (route) => route.abort());
          // The frame reads it for "Tehtävät"; the tab doesn't depend on it.
          await page.route(`**/competitions/${TAMPERE}/staff`, (route) => route.abort());
        },
      },
    );
  });

  const bar = (page) => page.getByRole("region", { name: "Valitut kilpailijat" });
  const box = (page, name) =>
    page.getByRole("checkbox", { name: new RegExp(`^Valitse: ${name},`) });
  const selectAll = (page) => page.getByRole("checkbox", { name: /^Valitse kaikki näkyvät/ });

  // The input is hidden inside its label, which is what a pointer presses.
  const tick = (checkbox) => checkbox.locator("xpath=ancestor::label").click();

  it("AC-REG-119: the manager selects entries, which stay selected while filtered", async () => {
    await onTab("Leena Virtanen", TAMPERE, async (page) => {
      await shown(page, "231 kilpailijaa");
      assert.equal(await bar(page).count(), 0);
      await box(page, "Ojala Kasper").press("Space");
      await tick(box(page, "Järvinen Leevi"));
      await bar(page).getByText("2 valittu").waitFor();
      assert.equal(await selectAll(page).evaluate((element) => element.indeterminate), true);

      await page.getByLabel("Hae nimellä").last().fill("ojala kasper");
      await bar(page).getByText("1 ei näy nykyisillä suodattimilla").waitFor();
      await tick(selectAll(page));
      // Only the row shown left the selection.
      await bar(page).getByText("1 valittu").first().waitFor();
      assert.ok(!page.url().includes("Ojala"), "nothing about the selection in the address");
      await page.getByLabel("Hae nimellä").last().fill("");
      assert.equal(await box(page, "Järvinen Leevi").isChecked(), true);

      // Clearing keeps the focus on the page, on the count.
      await bar(page).getByRole("button", { name: "Tyhjennä valinta" }).press("Enter");
      await bar(page).waitFor({ state: "detached" });
      await page.waitForFunction(() => document.activeElement?.textContent === "231 kilpailijaa");

      await tick(selectAll(page));
      await bar(page).getByText("231 valittua").waitFor();
      await chooseStatus(page, "Jonossa (0)");
      await bar(page).waitFor({ state: "detached" });
    });
  });

  it("AC-REG-119: on the phone the bar takes the bottom bar's place and covers no row", async () => {
    await onTab(
      "Leena Virtanen",
      TAMPERE,
      async (page) => {
        const bottomBar = page.getByRole("navigation", { name: "Päävalikko" });
        await shown(page, "231 kilpailijaa");
        await bottomBar.waitFor();
        await tick(selectAll(page));
        await bar(page).waitFor();
        await bottomBar.waitFor({ state: "hidden" });
        // The last row scrolls clear of the bar, and so does a control that takes focus.
        const last = page.getByRole("list", { name: "Kilpailijat" }).locator("li").last();
        for (const control of [last.getByRole("checkbox"), last.getByRole("button")]) {
          await control.focus();
          const [of, over] = [await control.boundingBox(), await bar(page).boundingBox()];
          assert.ok(of.y + of.height <= over.y + 1, "not under the bar");
        }
        await bar(page).getByRole("button", { name: "Tyhjennä valinta" }).click();
        await bottomBar.waitFor();
      },
      { context: { viewport: { width: 390, height: 844 } } },
    );
  });

  it("AC-REG-119: an entry that leaves the list leaves the selection", async () => {
    await addEetu();
    try {
      await onTab("Leena Virtanen", TAMPERE, async (page) => {
        await tick(box(page, "Lehtinen Eetu"));
        await tick(box(page, "Ojala Kasper"));
        await page.getByRole("button", { name: /^Muokkaa: Lehtinen Eetu/ }).click();
        await page.getByRole("button", { name: "Peru ilmoittautuminen" }).click();
        await page.getByRole("button", { name: "Kyllä, peru" }).click();
        await shown(page, /^Ilmoittautuminen peruttu: /);
        await bar(page).getByText("1 valittu").waitFor();
      });
    } finally {
      await removeEetu();
    }
  });

  it("BR-REG-115: nobody is selected to be moved in a completed competition", async () => {
    await onTab("Leena Virtanen", SAVON, async (page) => {
      await table(page).locator("tbody tr").first().waitFor();
      assert.equal(await page.getByRole("checkbox").count(), 0);
    });
  });

  it("AC-REG-118: the address opens the tab filtered to a category and weight class", async () => {
    await onTab("Leena Virtanen", TAMPERE, async (page) => {
      const address = `${origin}/hallinta/kilpailut/${TAMPERE}/kilpailijat`;
      await page.goto(`${address}?sarja=${EETU.p11}`, { waitUntil: "networkidle" });
      await shown(page, "/ 231 kilpailijaa");
      // A weight class of P11 that the sample data has competitors in.
      const weights = page.getByLabel("Paino");
      const weight = await weights.locator("option").nth(1).getAttribute("value");

      await page.goto(`${address}?${new URLSearchParams({ sarja: EETU.p11, paino: weight })}`, {
        waitUntil: "networkidle",
      });
      await shown(page, "/ 231 kilpailijaa");
      assert.equal(await page.getByLabel("Sarja", { exact: true }).inputValue(), EETU.p11);
      assert.equal(await weights.inputValue(), weight);
      const rows = await table(page).locator("tbody tr").allInnerTexts();
      for (const text of rows) {
        assert.ok(text.includes(`P11 ${weight.replace("-", "−")} kg`), text);
      }

      await page.goto(`${address}?sarja=tuntematon&paino=-999`, { waitUntil: "networkidle" });
      await shown(page, "231 kilpailijaa");
      assert.equal(await page.getByLabel("Sarja", { exact: true }).inputValue(), "");
    });
  });

  it("AC-REG-118: the filters follow the address on an open tab, and keep what was picked", async () => {
    await onTab("Leena Virtanen", TAMPERE, async (page) => {
      const address = `${origin}/hallinta/kilpailut/${TAMPERE}/kilpailijat`;
      await page.goto(`${address}?sarja=${EETU.p11}`, { waitUntil: "networkidle" });
      await shown(page, "/ 231 kilpailijaa");
      const category = page.getByLabel("Sarja", { exact: true });
      const tabs = page.getByRole("navigation", { name: "Kilpailun hallinta" });
      const tabLink = tabs.getByRole("link", { name: "Kilpailijat" });
      await tick(selectAll(page));
      await bar(page).waitFor();

      // The tab's own link has a bare address: the filter goes, the selection stays.
      await tabLink.click();
      await page.waitForURL(address);
      await shown(page, /^231 kilpailijaa$/);
      assert.equal(await category.inputValue(), "");
      await bar(page).waitFor();
      await page.goBack();
      await shown(page, "/ 231 kilpailijaa");
      assert.equal(await category.inputValue(), EETU.p11);
      await page.goForward();
      await shown(page, /^231 kilpailijaa$/);
      assert.equal(await category.inputValue(), "");
      await bar(page).waitFor();

      // What the user picks stays while the address does.
      await category.selectOption(EETU.p11);
      await tabLink.click();
      await page.waitForLoadState("networkidle");
      assert.equal(await category.inputValue(), EETU.p11);
    });
  });

  it("AC-UI-006: the selection fits at 320 px, text at 200 %", async () => {
    await onTab(
      "Leena Virtanen",
      TAMPERE,
      async (page) => {
        await shown(page, "231 kilpailijaa");
        await tick(selectAll(page));
        await bar(page).waitFor();
        await page.addStyleTag({ content: "* { hyphens: manual !important }" });
        assert.deepEqual(
          (await layoutProblems(page)).filter(
            (problem) =>
              /reaches outside|scrolls sideways/.test(problem) &&
              !/^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video|Tulokset)"/.test(
                problem,
              ),
          ),
          [],
        );
      },
      { context: { viewport: { width: 320, height: 844 } }, text: 200 },
    );
  });

  it("AC-UI-006: the list and the dialog fit at 320 px, text at 200 %", async () => {
    const context = { viewport: { width: 320, height: 844 } };
    await onTab(
      "Kaisa Nieminen",
      LAHTI,
      async (page) => {
        await shown(page, "164 kilpailijaa");
        // CI's browser has no Finnish hyphenation, so words must also fit without it.
        await page.addStyleTag({ content: "* { hyphens: manual !important }" });
        const outside = async () =>
          (await layoutProblems(page)).filter(
            (problem) =>
              /reaches outside|scrolls sideways/.test(problem) &&
              // The tabs are one row that scrolls sideways (design-system.md §5).
              !/^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video|Tulokset)"/.test(
                problem,
              ),
          );
        assert.deepEqual(await outside(), []);
        await page
          .getByRole("button", { name: /^Muokkaa: / })
          .first()
          .click();
        await page.getByRole("dialog").waitFor();
        assert.deepEqual(await outside(), []);
      },
      { context, text: 200 },
    );
  });
});

// Moving the selected entries to a class (BR-REG-115 to 118, 122). Each test enters who it needs
// and `withClasses` puts the classes back and removes what the move left behind.
describe("moving entries to another class", () => {
  const P13 = id(40205);
  const P15 = id(40204);
  const P18 = id(40203);
  /** Seeded already, in P13 -46; born 2013. */
  const LEEVI_ENTRY = id(4715);
  const PERSON = {
    eetu: EETU.person,
    onni: id(4017),
    veeti: id(4018),
    elias: id(4020),
    niilo: id(4021),
    // Born 2013 and not entered in the seed (packages/db/seed, sample-data.md).
    jesse: id(100505),
    akseli: id(100672),
  };

  async function enter(number, person, categoryId, weight) {
    const entry = id(990010 + number);
    const at = "2026-11-10T12:00:00Z";
    await query(
      `INSERT INTO entries (id, competition_id, category_id, weight_class, status, club_id,
                            contact_email, registered_by_account_id, registered_via, created_at,
                            updated_at)
       VALUES ($1, $2, $3, $4, 'registered', $5, 'koti@example.com', $6, 'staff', $7, $7)`,
      [entry, TAMPERE, categoryId, weight, EETU.club, LEENA, at],
    );
    await query(
      `INSERT INTO entry_participants (id, entry_id, person_id, position, club_id_snapshot,
                                       created_at, updated_at)
       VALUES ($1, $1, $2, 1, $3, $4, $4)`,
      [entry, person, EETU.club, at],
    );
    await count("competitions", TAMPERE, 1);
    await count("categories", categoryId, 1);
    return entry;
  }

  const read = async (text, values) => (await query(text, values)).rows;
  const classOf = async (entry) =>
    (
      await read("SELECT category_id, weight_class, over_capacity FROM entries WHERE id = $1", [
        entry,
      ])
    )[0];

  /** Runs `run` and leaves Tampere's classes, counts and history as they were. */
  async function withClasses(run) {
    const categories = await read(
      "SELECT id, max_entries, registered_count FROM categories WHERE competition_id = $1",
      [TAMPERE],
    );
    const [competition] = await read(
      "SELECT registered_count, updated_at FROM competitions WHERE id = $1",
      [TAMPERE],
    );
    const [leevi] = await read("SELECT * FROM entries WHERE id = $1", [LEEVI_ENTRY]);
    try {
      await run();
    } finally {
      const added = (
        await read("SELECT id FROM entries WHERE competition_id = $1 AND id >= $2", [
          TAMPERE,
          id(990000),
        ])
      ).map((entry) => entry.id);
      for (const entry of [...added, LEEVI_ENTRY]) {
        await query("DELETE FROM audit_entries WHERE entity_id = $1 AND action = 'entry_moved'", [
          entry,
        ]);
        await query("DELETE FROM outbound_messages WHERE records LIKE '%' || $1::text || '%'", [
          entry,
        ]);
      }
      await query("DELETE FROM entry_participants WHERE entry_id = ANY($1::uuid[])", [added]);
      await query("DELETE FROM entries WHERE id = ANY($1::uuid[])", [added]);
      await query(
        `UPDATE entries SET category_id = $2, weight_class = $3, over_capacity = $4,
                updated_at = $5 WHERE id = $1`,
        [LEEVI_ENTRY, leevi.category_id, leevi.weight_class, leevi.over_capacity, leevi.updated_at],
      );
      // A category the test added.
      const kept = categories.map((category) => category.id);
      const extra = await read(
        "SELECT id FROM categories WHERE competition_id = $1 AND NOT id = ANY($2::uuid[])",
        [TAMPERE, kept],
      );
      for (const category of extra) {
        await query("DELETE FROM category_weight_classes WHERE category_id = $1", [category.id]);
        await query("DELETE FROM audit_entries WHERE entity_id = $1", [category.id]);
        await query("DELETE FROM categories WHERE id = $1", [category.id]);
      }
      for (const category of categories) {
        await query("UPDATE categories SET max_entries = $2, registered_count = $3 WHERE id = $1", [
          category.id,
          category.max_entries,
          category.registered_count,
        ]);
      }
      await query("UPDATE competitions SET registered_count = $2, updated_at = $3 WHERE id = $1", [
        TAMPERE,
        competition.registered_count,
        competition.updated_at,
      ]);
    }
  }

  const bar = (page) => page.getByRole("region", { name: "Valitut kilpailijat" });
  const tick = (checkbox) => checkbox.locator("xpath=ancestor::label").click();
  const choose = (page, name) =>
    tick(page.getByRole("checkbox", { name: new RegExp(`^Valitse: ${name},`) }).first());
  /** By the entry's category too: one person can have two. */
  const chooseIn = (page, name, category) =>
    tick(page.getByRole("checkbox", { name: new RegExp(`^Valitse: ${name}, ${category} `) }));
  const dialog = (page) => page.getByRole("dialog", { name: "Siirrä luokkaan" });
  const moveButton = (page) => dialog(page).getByRole("button", { name: /^Siirrä( \d|$)/ });
  const after = (page, target) =>
    dialog(page).getByRole("region", { name: new RegExp(`${target} siirron jälkeen$`) });
  const open = async (page) => {
    await bar(page).getByRole("button", { name: "Siirrä luokkaan…" }).press("Enter");
    await dialog(page).waitFor();
  };
  const target = async (page, category, weight) => {
    await dialog(page).getByLabel("Siirrä sarjaan").selectOption(category);
    await dialog(page).getByLabel("Painoluokka").selectOption(weight);
  };
  const done = (page, text) => page.getByRole("status").getByText(text).waitFor();
  const onList = (run, { persona = "Leena Virtanen", ...options } = {}) =>
    onTab(
      persona,
      TAMPERE,
      async (page) => {
        await shown(page, "kilpailijaa");
        await run(page);
      },
      options,
    );

  it("AC-REG-112: two weight classes are merged, and who is there already stays", async () => {
    await withClasses(async () => {
      const eetu = await enter(1, PERSON.eetu, EETU.p11, "-30");
      const onni = await enter(2, PERSON.onni, EETU.p11, "-34");
      const veeti = await enter(3, PERSON.veeti, EETU.p11, "-42");
      await onList(async (page) => {
        await choose(page, "Lehtinen Eetu");
        await choose(page, "Heikkinen Onni");
        await open(page);
        // It starts at the last chosen one's class.
        await dialog(page)
          .getByText("2 kilpailijaa valittu, joista 1 on jo tässä luokassa.")
          .waitFor();
        await target(page, EETU.p11, "-38");
        await dialog(page).getByText("2 kilpailijaa valittu.").waitFor();
        const preview = after(page, "P11 · U11 pojat −38 kg");
        await preview.getByText("Siirtyy, nyt P11 −30 kg").waitFor();
        await preview.getByText("Siirtyy, nyt P11 −34 kg").waitFor();
        // Registration is still open (the edge case of merging).
        await dialog(page).getByText("Ilmoittautuminen on vielä auki").waitFor();

        const sent = [];
        page.on("request", (request) => {
          if (/entry-moves$/.test(request.url())) sent.push(request.method());
        });
        await moveButton(page).dblclick();
        await dialog(page).waitFor({ state: "detached" });
        await done(page, "2 kilpailijaa siirretty luokkaan P11 · U11 pojat −38 kg.");
        assert.deepEqual(sent, ["POST"], "a double press sends once");
        await page.waitForFunction(() => /siirretty/.test(document.activeElement?.textContent));
        await bar(page).waitFor({ state: "detached" });
        await row(page, "Heikkinen Onni").getByText("P11 −38 kg").waitFor();
        for (const entry of [eetu, onni]) {
          assert.equal((await classOf(entry)).weight_class, "-38");
        }

        await choose(page, "Lehtinen Eetu");
        await choose(page, "Laine Veeti");
        await open(page);
        await target(page, EETU.p11, "-38");
        await dialog(page)
          .getByText("2 kilpailijaa valittu, joista 1 on jo tässä luokassa.")
          .waitFor();
        await dialog(page).getByRole("button", { name: "Siirrä 1 kilpailija" }).click();
        await done(page, "1 kilpailija siirretty luokkaan P11 · U11 pojat −38 kg.");
        assert.equal((await classOf(veeti)).weight_class, "-38");
      });
      await onList(
        async (page) => {
          await choose(page, "Laine Veeti");
          await open(page);
          await target(page, EETU.p11, "-42");
          await moveButton(page).click();
          await done(page, "1 kilpailija siirretty luokkaan P11 · U11 pojat −42 kg.");
          assert.equal((await classOf(veeti)).weight_class, "-42");
        },
        { persona: "Heidi Laine" },
      );
    });
  });

  it("AC-REG-113: moving across categories asks to accept the age warning", async () => {
    await withClasses(async () => {
      const elias = await enter(1, PERSON.elias, P15, "-50");
      const niilo = await enter(2, PERSON.niilo, P18, "-66");
      await onList(async (page) => {
        await choose(page, "Salonen Elias");
        await choose(page, "Hakala Niilo");
        await open(page);
        await target(page, P18, "-60");
        const warning = dialog(page).getByText("1 kilpailija ei vastaa sarjan rajoja");
        await warning.waitFor();
        await dialog(page)
          .getByText(/Sarjan ikäraja on 15–18 vuotta/)
          .waitFor();
        await dialog(page).getByText("Salonen Elias, s. 2012, nyt P15 −50 kg").waitFor();
        const accept = dialog(page).getByRole("checkbox", { name: "Siirrä silti" });

        await moveButton(page).click();
        await dialog(page).getByText("Hyväksy ensin varoitus tai vaihda sarja.").waitFor();
        await page.waitForFunction(() => document.activeElement?.type === "checkbox");
        assert.equal((await classOf(elias)).category_id, P15);

        // Another target asks again.
        await tick(accept);
        await target(page, P18, "-66");
        await warning.waitFor();
        assert.equal(await accept.isChecked(), false);
        await target(page, P18, "-60");
        await warning.waitFor();
        await tick(accept);
        await moveButton(page).click();
        await done(page, "2 kilpailijaa siirretty luokkaan P18 · U18 pojat −60 kg.");
        assert.equal((await classOf(elias)).category_id, P18);
        assert.equal((await classOf(niilo)).weight_class, "-60");
        await row(page, "Salonen Elias").getByText("Ikä", { exact: true }).waitFor();
      });
    });
  });

  it("AC-REG-114: someone already in the target category is left out", async () => {
    await withClasses(async () => {
      await enter(1, PERSON.elias, P15, "-50");
      const second = await enter(2, PERSON.elias, P18, "-50");
      await onList(async (page) => {
        await choose(page, "Järvinen Leevi");
        await chooseIn(page, "Salonen Elias", "P18 · U18 pojat");
        await open(page);
        await target(page, P15, "-50");
        await dialog(page).getByText("Yksi on jo ilmoittautunut sarjaan P15").waitFor();
        await moveButton(page).click();
        await dialog(page).getByText("Jätä pois siirrosta tai valitse toinen sarja.").waitFor();
        assert.equal((await classOf(LEEVI_ENTRY)).category_id, P13);

        await tick(
          dialog(page).getByRole("checkbox", {
            name: "Jätä pois siirrosta: Salonen Elias, nyt P18 −50 kg",
          }),
        );
        await dialog(page).getByRole("button", { name: "Siirrä 1 kilpailija" }).click();
        await done(page, /1 kilpailija siirretty .+ Siirtämättä jäi: Salonen Elias\./);
        assert.equal((await classOf(LEEVI_ENTRY)).category_id, P15);
        assert.equal((await classOf(second)).category_id, P18);
      });
    });
  });

  it("AC-REG-115: a full category is moved into only over capacity", async () => {
    await withClasses(async () => {
      const others = [
        await enter(1, PERSON.jesse, P13, "-46"),
        await enter(2, PERSON.akseli, P13, "-46"),
      ];
      await query("UPDATE categories SET max_entries = registered_count + 1 WHERE id = $1", [P15]);
      await onList(async (page) => {
        for (const name of ["Järvinen Leevi", "Petäjäsalo Jesse", "Mäntyharju Akseli"]) {
          await choose(page, name);
        }
        await open(page);
        await target(page, P15, "-50");
        await dialog(page)
          .getByText(/Sarjassa on 1 vapaa paikka, ja siihen siirtyy 3\. .+ 2 kilpailijalla\./)
          .waitFor();
        await moveButton(page).click();
        await dialog(page).getByText("Hyväksy ylitys tai vaihda sarja.").waitFor();
        for (const entry of others) assert.equal((await classOf(entry)).category_id, P13);

        await tick(dialog(page).getByRole("checkbox", { name: "Siirrä yli enimmäismäärän" }));
        await moveButton(page).click();
        await done(page, "3 kilpailijaa siirretty luokkaan P15 · U15 pojat −50 kg.");
        const moved = await Promise.all([LEEVI_ENTRY, ...others].map(classOf));
        assert.deepEqual(
          moved.map(({ category_id }) => category_id),
          [P15, P15, P15],
        );
        assert.equal(moved.filter(({ over_capacity }) => over_capacity).length, 2);
      });
    });
  });

  it("BR-REG-107: a Competition Responsible can't move over capacity, and is told who can", async () => {
    await withClasses(async () => {
      await query("UPDATE categories SET max_entries = registered_count WHERE id = $1", [P15]);
      const sent = [];
      await onList(
        async (page) => {
          page.on("request", (request) => {
            if (/entry-moves$/.test(request.url())) sent.push(request.postDataJSON());
          });
          await choose(page, "Järvinen Leevi");
          await open(page);
          await target(page, P15, "-50");
          await dialog(page)
            .getByText("Vain kilpailunjohtaja tai pääkäyttäjä voi siirtää yli enimmäismäärän.")
            .waitFor();
          assert.equal(await moveButton(page).isDisabled(), true);
          assert.equal(
            await dialog(page).getByRole("checkbox", { name: "Siirrä yli enimmäismäärän" }).count(),
            0,
          );
          assert.ok(sent.every((body) => body.dryRun !== false && !body.overCapacity));
          assert.equal((await classOf(LEEVI_ENTRY)).category_id, P13);
          // What fits is moved.
          await target(page, P13, "-50");
          await moveButton(page).click();
          await done(page, "1 kilpailija siirretty luokkaan P13");
        },
        { persona: "Heidi Laine" },
      );
      assert.equal((await classOf(LEEVI_ENTRY)).weight_class, "-50");
    });
  });

  it("AC-REG-116: a change by someone else moves nobody and keeps the choices", async () => {
    await withClasses(async () => {
      const eetu = await enter(1, PERSON.eetu, EETU.p11, "-30");
      const onni = await enter(2, PERSON.onni, EETU.p11, "-34");
      await onList(async (page) => {
        await choose(page, "Lehtinen Eetu");
        await choose(page, "Heikkinen Onni");
        await open(page);
        await target(page, EETU.p11, "-38");
        await after(page, "P11 · U11 pojat −38 kg").waitFor();
        await query("UPDATE entries SET updated_at = updated_at + interval '1 s' WHERE id = $1", [
          onni,
        ]);
        await moveButton(page).click();
        await dialog(page)
          .getByRole("alert")
          .getByText("Ilmoittautumiset ovat muuttuneet. Tarkista valinta ja yritä uudelleen.")
          .waitFor();
        assert.equal((await classOf(eetu)).weight_class, "-30");
        assert.equal((await classOf(onni)).weight_class, "-34");
        assert.equal(await dialog(page).getByLabel("Painoluokka").inputValue(), "-38");

        // With the list read again the same choices go through.
        await after(page, "P11 · U11 pojat −38 kg").waitFor();
        await moveButton(page).click();
        await done(page, "2 kilpailijaa siirretty luokkaan P11 · U11 pojat −38 kg.");
      });
    });
  });

  it("AC-REG-119: a missing category is added and the move continued", async () => {
    await withClasses(async () => {
      const entries = [
        await enter(1, PERSON.eetu, EETU.p11, "-30"),
        await enter(2, PERSON.onni, EETU.p11, "-34"),
        await enter(3, PERSON.veeti, EETU.p11, "-42"),
      ];
      await onList(async (page) => {
        for (const name of ["Lehtinen Eetu", "Heikkinen Onni", "Laine Veeti"]) {
          await choose(page, name);
        }
        await open(page);
        await dialog(page).getByRole("button", { name: "Uusi sarja" }).press("Enter");

        const unfinished = page.getByRole("region", { name: "Kesken oleva siirto" });
        await unfinished.getByText("Siirto on kesken: 3 kilpailijaa valittu").waitFor();
        await page.waitForFunction(
          () => document.activeElement?.getAttribute("aria-label") === "Kesken oleva siirto",
        );
        await unfinished.getByText("Lisää sarja tai painoluokka").waitFor();
        await unfinished.getByRole("button", { name: "Palaa siirtoon" }).waitFor();
        // Nothing about the move is in the address or stored.
        assert.ok(page.url().endsWith("/sarjat"), page.url());
        const kept = await page.evaluate(() =>
          JSON.stringify([history.state, { ...sessionStorage }, { ...localStorage }]),
        );
        for (const entry of entries) assert.ok(!kept.includes(entry), "the selection isn't stored");

        await page.getByRole("button", { name: "Lisää sarja" }).click();
        const form = page.getByRole("form", { name: "Uusi sarja" });
        await form.getByRole("textbox", { name: "Koodi" }).fill("P13-15");
        await form.getByRole("textbox", { name: "Nimi suomeksi" }).fill("Pojat 13–15");
        await form.getByRole("radio", { name: "Miehet" }).press("Space");
        await form.getByRole("textbox", { name: /^Lisää painoluokka/ }).fill("-50");
        await form.getByRole("button", { name: "Lisää sarja" }).click();

        await unfinished.getByText("Voit nyt siirtää heidät sarjaan P13-15.").waitFor();
        await unfinished.getByRole("button", { name: "Jatka siirtoa" }).press("Enter");
        await dialog(page).getByText("3 kilpailijaa valittu.").waitFor();
        const category = dialog(page).getByLabel("Siirrä sarjaan");
        assert.match(await category.locator("option:checked").innerText(), /^P13-15 · /);
        await after(page, "P13-15 · Pojat 13–15 −50 kg").waitFor();
        await page.keyboard.press("Escape");
        await dialog(page).waitFor({ state: "detached" });
        await bar(page).getByText("3 valittu").waitFor();
        await page.waitForFunction(
          () => document.activeElement?.textContent === "Siirrä luokkaan…",
        );

        await page.reload({ waitUntil: "networkidle" });
        await shown(page, "kilpailijaa");
        assert.equal(await bar(page).count(), 0);
        for (const entry of entries) assert.equal((await classOf(entry)).category_id, EETU.p11);
      });
    });
  });

  it("AC-REG-119: clearing the selection ends the unfinished move", async () => {
    await onList(async (page) => {
      await choose(page, "Ojala Kasper");
      await open(page);
      await dialog(page).getByRole("button", { name: "Uusi sarja" }).click();
      const unfinished = page.getByRole("region", { name: "Kesken oleva siirto" });
      await unfinished.getByRole("button", { name: "Palaa siirtoon" }).click();
      await dialog(page).getByText("1 kilpailija valittu.").waitFor();
      await dialog(page).getByRole("button", { name: "Kumoa" }).click();
      await bar(page).getByRole("button", { name: "Tyhjennä valinta" }).click();
      await page
        .getByRole("navigation", { name: "Kilpailun hallinta" })
        .getByRole("link", { name: "Sarjat" })
        .click();
      await page.getByRole("heading", { level: 2, name: "Sarjat" }).waitFor();
      assert.equal(await unfinished.count(), 0);
    });
  });

  it("AC-REG-119: leaving the competition's management ends the selection", async () => {
    await onList(async (page) => {
      await choose(page, "Ojala Kasper");
      await bar(page).waitFor();
      await page
        .getByRole("navigation", { name: "Murupolku" })
        .getByRole("link", { name: "Tehtävät" })
        .click();
      await page.waitForURL(/\/hallinta\/kilpailut$/);
      await page.goBack();
      await shown(page, "kilpailijaa");
      assert.equal(await bar(page).count(), 0);
    });
  });

  it("BR-REG-115: more than 100 selected are not moved", async () => {
    await onList(async (page) => {
      await tick(page.getByRole("checkbox", { name: /^Valitse kaikki näkyvät/ }));
      const sent = [];
      page.on("request", (request) => sent.push(request.url()));
      await open(page);
      await dialog(page).getByText("Kerralla voi siirtää enintään 100 kilpailijaa").waitFor();
      await dialog(page)
        .getByText(/Nyt on valittu \d+\. Valitse vähemmän/)
        .waitFor();
      assert.equal(await moveButton(page).count(), 0);
      assert.deepEqual(
        sent.filter((url) => url.includes("entry-moves")),
        [],
      );
    });
  });

  it("AC-UI-006: the move dialog fits at 320 px, text at 200 %", async () => {
    await onList(
      async (page) => {
        await choose(page, "Järvinen Leevi");
        await open(page);
        await after(page, "P13 · U13 pojat −46 kg").waitFor();
        await page.addStyleTag({ content: "* { hyphens: manual !important }" });
        assert.deepEqual(
          (await layoutProblems(page)).filter(
            (problem) =>
              /reaches outside|scrolls sideways/.test(problem) &&
              !/^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video|Tulokset)"/.test(
                problem,
              ),
          ),
          [],
        );
      },
      { context: { viewport: { width: 320, height: 844 } }, text: 200 },
    );
  });
});
