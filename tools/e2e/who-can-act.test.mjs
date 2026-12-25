// "Who can act for me" (features/delegations.md §5) in a real browser against the running local
// stack started with the sample data's "today" (README.md). The sample data has Tiina Koskinen's
// pending request and no coach: the coach is added here, and both are put back afterwards.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const IIDA = id(4002);
const MIKKO = id(4003);
const SANNA_GUARDS_IIDA = id(4601);
const TIINAS_REQUEST = id(4602);
const EETU = id(4001);
const AINO = id(4004);
const TIINA = id(4013);
// Made here and removed afterwards.
const COACH_LINK = id(990201);

let browser;
let db;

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
  await db.query(
    `INSERT INTO delegations (id, subject_person_id, delegate_person_id, type, status,
                              requested_by_account_id, requested_at, approved_at,
                              verification_method, created_at, updated_at)
     SELECT $1, $2, $3, 'coach', 'active', requested_by_account_id, requested_at, approved_at,
            verification_method, created_at, updated_at
     FROM delegations WHERE id = $4
     ON CONFLICT (id) DO NOTHING`,
    [COACH_LINK, IIDA, MIKKO, SANNA_GUARDS_IIDA],
  );
});

after(async () => {
  await browser?.close();
  if (!db) return;
  await db.query("DELETE FROM delegations WHERE id = $1", [COACH_LINK]);
  await db.query(
    `UPDATE delegations
     SET status = 'requested', approved_at = NULL, approved_by_account_id = NULL,
         valid_until = NULL, verification_method = NULL,
         requested_first_name = 'Aino', requested_last_name = 'Koskinen'
     WHERE id = $1 AND status = 'active'`,
    [TIINAS_REQUEST],
  );
  await db.end();
});

/** The user's own page or a child's, signed in as the persona, at the text size given. */
async function onPage(persona, run, { text, child } = {}) {
  const context = await browser.newContext({ viewport: { width: text ? 320 : 390, height: 844 } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.getByText("Kirjautuneena " + persona).waitFor();
    const path = child ? `/omat/henkilot/${child}/kuka-voi-toimia` : "/omat/kuka-voi-toimia";
    await page.goto(origin + path, { waitUntil: "networkidle" });
    // The line under the heading comes with the lists.
    await page.getByRole("main").getByText("Ihmiset ja seurat, jotka voivat").waitFor();
    await run(page);
  } finally {
    await context.close();
  }
}

const section = (page, name) => page.getByRole("region", { name });
const headings = (page) =>
  page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();

describe("Who can act for me", () => {
  it("AC-ID-030: the teen sees her guardian, coach and club by name, and no contacts", async () => {
    await onPage(
      "Iida Lehtinen",
      async (page) => {
        await section(page, "Huoltajat").getByText("Sanna Lehtinen").waitFor();
        await section(page, "Valmentajat").getByText("Mikko Rantanen").waitFor();
        await section(page, "Seuran edustajat").getByText("Vantaan Jukara").waitFor();
        const content = await page.getByRole("main").innerText();
        assert.doesNotMatch(content, /@|\d{3} \d{3}/);
        assert.deepEqual(await headings(page), ["Huoltajat", "Valmentajat", "Seuran edustajat"]);
        await page.getByText("Sinulla ei ole estettyjä seuroja eikä odottavia pyyntöjä.").waitFor();
        assert.equal(await section(page, "Valmentajat").getByRole("button").count(), 0);
        assert.deepEqual(await layoutProblems(page), []);
      },
      { text: 200 },
    );
  });

  it("BR-ID-047: a heading only where there is something, and one line for the rest", async () => {
    await onPage(
      "Leena Virtanen",
      async (page) => {
        // A club without representatives is content, not an empty section.
        assert.deepEqual(await headings(page), ["Seuran edustajat"]);
        await section(page, "Seuran edustajat")
          .getByText("Seuralla ei ole nyt edustajaa.")
          .waitFor();
        await page
          .getByText(
            "Sinulla ei ole huoltajia, valmentajia, estettyjä seuroja eikä odottavia pyyntöjä.",
          )
          .waitFor();
        assert.deepEqual(await layoutProblems(page), []);
      },
      { text: 200 },
    );
  });

  it("BR-ID-047: a child's page says it about the child", async () => {
    await onPage(
      "Sanna Lehtinen",
      async (page) => {
        assert.deepEqual(await headings(page), ["Huoltajat", "Seuran edustajat"]);
        await page
          .getByText("Hänellä ei ole valmentajia, estettyjä seuroja eikä odottavia pyyntöjä.")
          .waitFor();
        assert.deepEqual(await layoutProblems(page), []);
      },
      { child: EETU },
    );
  });

  it("AC-ID-019: the teen approves her guardian after being told what that means", async () => {
    await onPage("Aino Koskinen", async (page) => {
      await page.getByRole("button", { name: "Hyväksy: Tiina Koskinen" }).click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("Et voi poistaa huoltajaa ennen kuin täytät 18 vuotta.").waitFor();
      // layoutProblems would see the page behind the dialog as overlapping it.
      assert.ok(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
      await dialog.getByRole("button", { name: "Hyväksy huoltajaksi" }).click();
      await page.getByText("Huoltajalinkki hyväksytty.").waitFor();
      await section(page, "Huoltajat").getByText("Tiina Koskinen").waitFor();
      assert.equal(await page.getByRole("heading", { name: "Päätettävät pyynnöt" }).count(), 0);
    });
    const { rows } = await db.query(
      "SELECT status, verification_method FROM delegations WHERE id = $1",
      [TIINAS_REQUEST],
    );
    assert.deepEqual(rows[0], { status: "active", verification_method: "athlete_approval" });
  });
});

describe("AC-ID-032 — Only an adult adds a child", () => {
  for (const [persona, mayAdd] of [
    ["Iida Lehtinen", false],
    ["Sanna Lehtinen", true],
  ]) {
    it(`AC-ID-032: My people ${mayAdd ? "offers the link to" : "says why there is none for"} ${persona}`, async () => {
      await onPage(persona, async (page) => {
        await page.goto(origin + "/omat/henkilot", { waitUntil: "networkidle" });
        const main = page.getByRole("main");
        await page.getByRole("article", { name: persona }).waitFor();
        const note = main.getByText("Vain täysi-ikäinen voi lisätä lapsen.");
        assert.equal(await note.count(), mayAdd ? 0 : 1);
        assert.equal(await main.getByRole("link", { name: "Lisää lapsi" }).count(), mayAdd ? 1 : 0);
        assert.deepEqual(await layoutProblems(page), []);
      });
    });
  }
});

// The whole way from asking to seeing (features/delegations.md §5). The seed's request by Tiina is
// set aside, so that she makes it herself, and put back as the seed has it.
describe("AC-ID-018 — Asking to be the guardian of an existing child", () => {
  let seeded;

  /** Tiina as seeded: the request pending, and no date of birth (sample-data.md). */
  async function putBack() {
    await db.query(
      "DELETE FROM delegations WHERE delegate_person_id = $1 AND subject_person_id = $2",
      [TIINA, AINO],
    );
    const columns = Object.keys(seeded);
    await db.query(
      `INSERT INTO delegations (${columns.join(", ")})
       VALUES (${columns.map((_, at) => `$${String(at + 1)}`).join(", ")})`,
      Object.values(seeded),
    );
    await db.query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [TIINA]);
  }

  before(async () => {
    const file = new URL("../../packages/db/seed/0011-delegations.json", import.meta.url);
    const { rows } = JSON.parse(await readFile(file, "utf8"));
    seeded = rows.find((row) => row.id === TIINAS_REQUEST);
    await putBack();
    await db.query("DELETE FROM delegations WHERE id = $1", [TIINAS_REQUEST]);
  });
  after(putBack);

  it("AC-ID-018: Tiina asks and sees nothing of Aino until Aino approves", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    context.setDefaultTimeout(30_000);
    try {
      const page = await context.newPage();
      const open = (path) => page.goto(origin + path, { waitUntil: "networkidle" });
      const main = page.getByRole("main");
      const ainosCard = page.getByRole("article", { name: "Aino Koskinen" });

      await open("/kirjaudu");
      await page.getByLabel("Sähköpostiosoite").fill("tiina.koskinen@example.com");
      await page.getByRole("button", { name: "Jatka", exact: true }).click();
      // The seed has no date of birth for her, and the service asks for it first.
      await page.getByRole("heading", { name: "Syntymäaika puuttuu" }).waitFor();
      await page.getByLabel("Syntymäaika (p.k.vvvv)").fill("1.3.1985");
      await page.getByRole("button", { name: "Tallenna" }).click();
      await page.getByText("Kirjautuneena Tiina Koskinen").waitFor();

      await open("/omat/henkilot/lisaa");
      await page.getByLabel("Etunimi").fill("Aino");
      await page.getByLabel("Sukunimi").fill("Koskinen");
      await page.getByLabel("Syntymäaika (p.k.vvvv)").fill("21.5.2011");
      await page.getByRole("radio", { name: "Tyttö" }).check({ force: true });
      await page.getByRole("button", { name: "Tallenna lapsi" }).click();
      await page.getByText("Aino Koskinen saattaa jo olla Judokisassa").waitFor();
      await ainosCard.getByText("Odottaa vahvistusta.").waitFor();
      // Nothing of the person who was found, and no way to it (BR-ID-031).
      assert.doesNotMatch(await main.innerText(), /2011|kyu|Seinäjoen/);
      assert.equal(await ainosCard.getByRole("link").count(), 0);
      await open(`/omat/henkilot/${AINO}`);
      await page.getByText("Henkilöä ei löytynyt").waitFor();
      assert.doesNotMatch(await main.innerText(), /Aino|2011/);
      await open("/omat/ilmoittautumiset");
      await page.getByRole("heading", { level: 1 }).waitFor();
      assert.doesNotMatch(await main.innerText(), /Aino/);

      await onPage("Aino Koskinen", async (aino) => {
        await aino.getByRole("button", { name: "Hyväksy: Tiina Koskinen" }).click();
        const dialog = aino.getByRole("alertdialog");
        await dialog.getByRole("button", { name: "Hyväksy huoltajaksi" }).click();
        await aino.getByText("Huoltajalinkki hyväksytty.").waitFor();
      });

      await open("/omat/henkilot");
      await ainosCard.getByText("Huoltaja", { exact: true }).waitFor();
      await ainosCard.getByText("s. 21.5.2011", { exact: false }).waitFor();
      await ainosCard.getByRole("link", { name: "Tiedot: Aino Koskinen" }).waitFor();
    } finally {
      await context.close();
    }
  });
});
