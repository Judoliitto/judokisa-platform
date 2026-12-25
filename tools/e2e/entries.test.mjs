// The organizers' Competitors tab (features/registration-organizers.md, AC-REG-101 to 103) in a
// real browser against the running local stack started with the sample data's "today"
// (README.md). The acceptance criteria name Tampereen Talvijudo and Pohjoisen Judokisat, which the
// sample data gives no manager and no promotion by hand, so the tests arrange that in the database
// and put everything back.
/* global fetch, AbortSignal, document, getComputedStyle, URLSearchParams -- Node.js 24 globals; the last two in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const TAMPERE = id(202);
const POHJOINEN = id(204);
const LAHTI = id(201);
const AURAJOKI = id(209);
const LEENA = id(4106);
const EETU = { person: id(4001), account: id(4100), club: id(1134), p11: id(40206) };
// Made here and removed afterwards.
const EETU_ENTRY = id(990001);
const STAFF_ROWS = [
  [id(990101), TAMPERE],
  [id(990102), POHJOINEN],
];

let browser;
let db;
let before204;

const query = (text, values) => db.query(text, values);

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

  for (const [staffId, competitionId] of STAFF_ROWS) {
    await query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role)
       VALUES ($1, $2, $3, 'competition_manager') ON CONFLICT (id) DO NOTHING`,
      [staffId, LEENA, competitionId],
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
    await page.getByRole("button", { name: persona }).click();
    await page.getByText("Kirjautuneena " + persona).waitFor();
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
      await page.getByText("Kirjautuneena Mikko Rantanen").waitFor();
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

  it("AC-REG-102: a Competition Responsible only reads", async () => {
    // Heidi Laine is Competition Responsible of Lahden Marraskuun Judo.
    await onTab("Heidi Laine", LAHTI, async (page) => {
      await shown(page, "164 kilpailijaa");
      await table(page)
        .getByText(/@example\.com/)
        .first()
        .waitFor();
      assert.equal(await page.getByRole("button", { name: /^(Muokkaa|Nosta)/ }).count(), 0);
    });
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

  it("AC-REG-119: a Competition Responsible has no checkboxes", async () => {
    await onTab("Heidi Laine", LAHTI, async (page) => {
      await shown(page, "164 kilpailijaa");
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
              !/^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video)"/.test(problem),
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
              !/^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video)"/.test(problem),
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
