// A person's page in the administration (features/admin.md §7: AC-ADM-003, AC-ADM-004, AC-ADM-006,
// AC-ADM-007, AC-ADM-014 and AC-ADM-017) against the running local stack started with the sample
// data's "today" (README.md). Changes Jari Mäkelä's and Iida Lehtinen's details and puts them back;
// the audit entries stay.
/* global window, document, fetch, AbortSignal, Event */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const axePath = createRequire(import.meta.url).resolve("axe-core");
const phone = { width: 390, height: 844 };
const web = { width: 1440, height: 900 };
const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const EETU = id(4001);
const IIDA = id(4002);
const JARI = id(4005);
const KAISA = id(4008);
const LAHTI = id(201);
const POHJOINEN = id(204);
const KEPT = "first_name, last_name, date_of_birth::text, phone, updated_at::text";

let browser;
let db;
let kept;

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
  db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
  const { rows } = await db.query(`SELECT id, ${KEPT} FROM persons WHERE id = ANY($1)`, [
    [IIDA, JARI],
  ]);
  kept = rows;
  browser = await chromium.launch();
  // The development server bundles dependencies on first use and may then reload the page.
  const page = await browser.newPage();
  for (const path of ["/kirjaudu", "/omat", `/yllapito/henkilot/${EETU}`]) {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  }
  await page.close();
});

after(async () => {
  await browser?.close();
  if (!db) return;
  await restore();
  await db.end();
});

async function restore() {
  for (const row of kept ?? []) {
    await db.query(
      `UPDATE persons SET first_name = $2, last_name = $3, date_of_birth = $4, phone = $5,
                          updated_at = $6 WHERE id = $1`,
      [row.id, row.first_name, row.last_name, row.date_of_birth, row.phone, row.updated_at],
    );
  }
}

const openings = async (personId) => {
  const { rows } = await db.query(
    `SELECT count(*)::int AS count FROM audit_entries
     WHERE action = 'person_viewed' AND entity_id = $1`,
    [personId],
  );
  return rows[0].count;
};

/**
 * A page signed in as the persona. `reads` collects the requests to /users/…, and `api` sends a
 * request of the persona's own past the page.
 */
async function signedInAs(persona, viewport, run) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    const reads = [];
    let authorization;
    let base;
    page.on("request", (request) => {
      const [before, path] = request.url().split("/api/v1/");
      if (path === undefined) return;
      const token = request.headers().authorization;
      if (token) [authorization, base] = [token, `${before}/api/v1/`];
      if (path.startsWith("users/") && request.method() === "GET") reads.push(path);
    });
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.waitForURL(origin + "/omat");
    await page.waitForLoadState("networkidle");
    const api = async (path, { method = "GET", body, version } = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          authorization,
          ...(body && { "content-type": "application/json" }),
          ...(version && { "if-match": version }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json().catch(() => null) };
    };
    await run(page, { reads, api });
  } finally {
    await context.close();
  }
}

async function openPerson(page, personId, name) {
  await page.goto(`${origin}/yllapito/henkilot/${personId}`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { level: 1, name }).waitFor();
  await history(page).getByText("Uusin ensin.").waitFor();
}

const section = (page, name) => page.getByRole("region", { name });
const history = (page) => section(page, "Muutoshistoria");
const historyTexts = async (page) => {
  const rows = await history(page).getByRole("table").getByRole("row").all();
  return Promise.all(rows.slice(1).map((row) => row.locator("th, td").allInnerTexts()));
};
const edit = (page) => page.getByRole("button", { name: "Muokkaa" }).click();
const save = (page) => page.getByRole("button", { name: "Tallenna", exact: true }).click();
const saved = (page) => page.getByRole("status").getByText("Tiedot tallennettiin").waitFor();
const birthDate = (page) => page.getByRole("textbox", { name: /^Syntymäaika/ });

async function assertAccessible(page) {
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    // React Aria's announcer holds its message for a moment after the message's text is gone.
    const result = await window.axe.run(
      { include: [document], exclude: [["[data-live-announcer]"]] },
      { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    );
    return result.violations.map(({ id: rule, nodes }) => `${rule}: ${nodes[0]?.target.join(" ")}`);
  });
  assert.deepEqual(violations, []);
}

async function assertFineAt(page) {
  await assertAccessible(page);
  assert.deepEqual(await layoutProblems(page), []);
}

describe("AC-ADM-003 — Only Administrators", () => {
  it("AC-ADM-003: Petri finds no page, and no request is sent for the person", async () => {
    await signedInAs("Petri Honkanen", web, async (page, { reads }) => {
      await page.goto(`${origin}/yllapito/henkilot/${EETU}`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Sivua ei löytynyt" }).waitFor();
      await page.getByRole("banner").getByRole("button", { name: "Petri Honkanen" }).waitFor();
      assert.deepEqual(reads, []);
    });
  });

  it("AC-ADM-003: an address of nobody is the same page to an Administrator", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      for (const address of [id(999_999), "eetu"]) {
        await page.goto(`${origin}/yllapito/henkilot/${address}`, { waitUntil: "networkidle" });
        await page.getByRole("heading", { level: 1, name: "Sivua ei löytynyt" }).waitFor();
      }
    });
  });
});

describe("AC-ADM-004 — Opening a person's details is recorded", () => {
  for (const [size, viewport] of Object.entries({ phone, web })) {
    it(`AC-ADM-004: the page says so, and one visit makes one entry (${size})`, async () => {
      await signedInAs("Kaisa Nieminen", viewport, async (page, { reads }) => {
        const count = await openings(EETU);
        await openPerson(page, EETU, "Eetu Lehtinen");
        await page.getByText("Sivun avaaminen kirjataan.").waitFor();
        // Eetu has no login.
        await page.getByRole("main").getByText("Ei omaa tunnusta").waitFor();
        await section(page, "Perhe ja edustajat")
          .getByRole("link", { name: "Sanna Lehtinen" })
          .waitFor();
        // Coming back to the window reads nothing again.
        await page.evaluate(() => {
          document.dispatchEvent(new Event("visibilitychange"));
          window.dispatchEvent(new Event("focus"));
        });
        await page.waitForLoadState("networkidle");
        assert.deepEqual(reads, [`users/${EETU}`, `users/${EETU}/history`]);
        assert.equal(await openings(EETU), count + 1);
        // The name is in no title, so it stays out of the browser's history.
        assert.doesNotMatch(await page.title(), /Lehtinen/);
        await assertFineAt(page);
        await edit(page);
        await assertFineAt(page);
      });
    });
  }

  it("AC-ADM-004: one's own page has no such notice and records nothing", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      const count = await openings(KAISA);
      await openPerson(page, KAISA, "Kaisa Nieminen");
      await page.getByText("Oma sivusi").waitFor();
      assert.equal(await page.getByText("Sivun avaaminen kirjataan.").count(), 0);
      assert.equal(await openings(KAISA), count);
      // An Administrator's own date of birth across 18 is another's to change (Q191).
      await edit(page);
      await birthDate(page).fill("8.8.2010");
      await save(page);
      await page.getByText("Pyydä toista pääkäyttäjää tekemään se.").first().waitFor();
      assert.equal(await birthDate(page).inputValue(), "8.8.2010");
      await assertFineAt(page);
    });
  });

  it("AC-ADM-004: an erased person has a name and a history, and nothing to change", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await page.route(`**/api/v1/users/${EETU}`, async (route) => {
        const response = await route.fetch();
        const json = { ...(await response.json()), erasedAt: "2026-11-01T10:00:00.000Z" };
        await route.fulfill({ response, json });
      });
      await openPerson(page, EETU, "Eetu Lehtinen");
      await page.getByText("Henkilön tiedot on poistettu 1.11.2026").waitFor();
      assert.equal(await page.getByRole("button", { name: "Muokkaa" }).count(), 0);
      assert.equal(await section(page, "Perhe ja edustajat").count(), 0);
      await assertFineAt(page);
    });
  });
});

describe("AC-ADM-006 — Correcting contact details", () => {
  it("AC-ADM-006: Jari sees his new phone number; the history names only the field", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await openPerson(page, JARI, "Jari Mäkelä");
      await edit(page);
      // The sign-in address is a value, not a field.
      await page.getByText("Kirjautumissähköposti").waitFor();
      assert.equal(await page.getByRole("textbox", { name: /sähköposti/i }).count(), 0);
      await page.getByRole("textbox", { name: "Puhelin" }).fill("040 000 0055");
      await save(page);
      await saved(page);
      await page.waitForFunction(() => document.activeElement?.textContent === "Muokkaa");
      await history(page).getByText("Puhelin", { exact: true }).first().waitFor();
      const [newest] = await historyTexts(page);
      assert.match(newest.join("|"), /Kaisa Nieminen\|Puhelin\|Ei tallenneta\|Ei tallenneta/);
      assert.doesNotMatch(await history(page).innerText(), /0055/);
      await assertFineAt(page);
    });
    await signedInAs("Jari Mäkelä", phone, async (page) => {
      await page.goto(origin + "/omat/tiedot", { waitUntil: "networkidle" });
      const field = page.getByRole("textbox", { name: "Puhelin" });
      await field.waitFor();
      assert.match((await field.inputValue()).replaceAll(" ", ""), /0?400000055$/);
    });
  });

  it("AC-ADM-006: a change made meanwhile is told, and the typed text stays", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page, { api }) => {
      await openPerson(page, JARI, "Jari Mäkelä");
      await edit(page);
      const phoneField = page.getByRole("textbox", { name: "Puhelin" });
      await phoneField.fill("040 000 0066");
      const { data } = await api(`persons/${JARI}`);
      const other = await api(`persons/${JARI}`, {
        method: "PATCH",
        body: { phone: "+358400000077" },
        version: data.version,
      });
      assert.equal(other.status, 200);
      await save(page);
      const reload = page.getByRole("button", { name: "Lataa tallennetut tiedot" });
      await reload.waitFor();
      assert.equal(await phoneField.inputValue(), "040 000 0066");
      await assertFineAt(page);
      await reload.click();
      await page.waitForFunction(() =>
        /0077|00 77/.test(document.querySelector('input[type="tel"]')?.value ?? ""),
      );
    });
  });
});

describe("AC-ADM-007 — A date of birth that ends guardian rights", () => {
  it("AC-ADM-007: asks first, then Sanna gets 404 and Iida's entries are flagged", async () => {
    await signedInAs("Sanna Lehtinen", web, async (_, sanna) => {
      assert.equal((await sanna.api(`persons/${IIDA}`)).status, 200);
      await signedInAs("Kaisa Nieminen", phone, async (page, { api }) => {
        const entries = async () => {
          const found = [];
          for (const competition of [LAHTI, POHJOINEN]) {
            const { data } = await api(`competitions/${competition}/entries?limit=200`);
            found.push(
              ...data.items.filter((entry) =>
                entry.participants.some(({ personId }) => personId === IIDA),
              ),
            );
          }
          return found;
        };
        const fixed = (list) =>
          list.map(({ id: entry, version, category, weightClass, status, queuePosition }) => ({
            entry,
            version,
            category,
            weightClass,
            status,
            queuePosition,
          }));
        const before = await entries();
        assert.equal(before.length, 2);

        await openPerson(page, IIDA, "Iida Lehtinen");
        await edit(page);
        // Makes her 18 today.
        await birthDate(page).fill("22.11.2008");
        await save(page);
        const dialog = page.getByRole("alertdialog", { name: "Henkilöstä tulee täysi-ikäinen" });
        await dialog.getByText("Huoltajuus päättyy heti: Sanna Lehtinen").waitFor();
        await dialog.getByText("Tulevat ilmoittautumiset pysyvät ennallaan.").waitFor();
        await assertAccessible(page);
        // Nothing is saved before the answer, and going back keeps the date.
        await dialog.getByRole("button", { name: "Palaa muokkaamaan" }).click();
        await dialog.waitFor({ state: "hidden" });
        assert.equal(await birthDate(page).inputValue(), "22.11.2008");
        assert.equal((await sanna.api(`persons/${IIDA}`)).status, 200);

        await save(page);
        await dialog.getByRole("button", { name: "Tallenna syntymäaika" }).click();
        await saved(page);
        await page.getByText("s. 22.11.2008 (18 v.)").waitFor();
        // The guardian is gone from the page as well.
        assert.equal(
          await section(page, "Perhe ja edustajat")
            .getByRole("link", { name: "Sanna Lehtinen" })
            .count(),
          0,
        );

        assert.equal((await sanna.api(`persons/${IIDA}`)).status, 404);
        const after = await entries();
        assert.deepEqual(fixed(after), fixed(before));
        for (const entry of after) assert.ok(entry.flags.includes("age"), entry.flags.join());
      });
    });
    await restore();
  });
});

describe("AC-ADM-014 — A person's change history", () => {
  it("AC-ADM-014: Sanna's change and Kaisa's opening, the newest first", async () => {
    await signedInAs("Sanna Lehtinen", web, async (_, { api }) => {
      const { data } = await api(`persons/${IIDA}`);
      const change = { method: "PATCH", body: { firstName: "Iita" }, version: data.version };
      assert.equal((await api(`persons/${IIDA}`, change)).status, 200);
    });
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await openPerson(page, IIDA, "Iita Lehtinen");
      const [first, second] = await historyTexts(page);
      assert.match(first.join("|"), /klo \d+\.\d\d\|Kaisa Nieminen\|Avasi henkilön tiedot/);
      assert.match(second.join("|"), /klo \d+\.\d\d\|Sanna Lehtinen\|Etunimi\|Iida\|Iita/);

      await page.getByText("Näytä myös tietojen avaamiset").click();
      assert.equal(await history(page).getByText("Avasi henkilön tiedot").count(), 0);
      await history(page).getByText("Etunimi").first().waitFor();

      // Another person from the family list starts from an empty page of their own.
      await section(page, "Perhe ja edustajat")
        .getByRole("link", { name: "Sanna Lehtinen" })
        .click();
      await page.getByRole("heading", { level: 1, name: "Sanna Lehtinen" }).waitFor();
      await history(page).getByText("Uusin ensin.").waitFor();
      await page.waitForLoadState("networkidle");
      // What Sanna did to Iida's record isn't in Sanna's own history.
      assert.equal(await history(page).getByText("Iita").count(), 0);
    });
    await restore();
  });
});

describe("AC-ADM-017 — The administration has its own tab", () => {
  it("AC-ADM-017: a person's page is in Ylläpito and leads back to the users", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await openPerson(page, EETU, "Eetu Lehtinen");
      const tab = page.getByRole("banner").getByRole("link", { name: "Ylläpito" });
      assert.ok(await tab.getAttribute("aria-current"));
      await page.getByRole("link", { name: "Käyttäjät" }).click();
      await page.getByRole("heading", { level: 1, name: "Käyttäjät" }).waitFor();
    });
  });
});
