// "Who can act for me" (features/delegations.md §5) in a real browser against the running local
// stack started with the sample data's "today" (README.md). The sample data has Tiina Koskinen's
// pending request and no coach: the coach is added here, and both are put back afterwards.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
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

/** The user's own page, signed in as the persona, at the text size given. */
async function onPage(persona, run, { text } = {}) {
  const context = await browser.newContext({ viewport: { width: text ? 320 : 390, height: 844 } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.getByText("Kirjautuneena " + persona).waitFor();
    await page.goto(origin + "/omat/kuka-voi-toimia", { waitUntil: "networkidle" });
    await page.getByRole("heading", { level: 2, name: "Huoltajat" }).waitFor();
    await run(page);
  } finally {
    await context.close();
  }
}

const section = (page, name) => page.getByRole("region", { name });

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
        assert.equal(await section(page, "Valmentajat").getByRole("button").count(), 0);
        assert.deepEqual(await layoutProblems(page), []);
      },
      { text: 200 },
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
